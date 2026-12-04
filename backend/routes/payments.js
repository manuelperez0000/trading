import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import {
  createPaymentRecord,
  findStripePaymentBySessionId,
  findPaymentsByUserId,
  recordStripeCheckoutCompletion,
} from "../models/Payment.js";
import { findSubscriptionPlanByIdOrCode } from "../models/SubscriptionPlan.js";
import { findUserById } from "../models/User.js";
import {
  getStripeClient,
  getStripePublishableKey,
} from "../config/stripe.js";
import { isStoredImageId } from "./images.js";
import responser from "../utils/responser.js";

const router = Router();
const supportedMethods = new Set(["BINANCE", "ZELLE"]);
const manualMethods = new Set(["BINANCE", "ZELLE"]);

function getFrontendOrigin() {
  const configuredUrl =
    process.env.FRONTEND_URL || "https://tradingfornted2.vercel.app";
  const frontendUrl = new URL(configuredUrl);
  if (!["http:", "https:"].includes(frontendUrl.protocol)) {
    throw new Error("FRONTEND_URL must use HTTP or HTTPS");
  }
  return frontendUrl.origin;
}

function getStripeAmountInCents(priceUsd) {
  const amountInCents = Math.round(priceUsd * 100);
  if (
    !Number.isSafeInteger(amountInCents) ||
    amountInCents <= 0 ||
    amountInCents > 99999999 ||
    Math.abs(priceUsd - amountInCents / 100) > 0.0000001
  ) {
    return null;
  }
  return amountInCents;
}

function getIntegrationSuffix() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return Array.from(randomBytes(8), (byte) => alphabet[byte % alphabet.length])
    .join("");
}

function readPaidCheckoutMetadata(session) {
  const metadata = session.metadata ?? {};
  const userId = metadata.user_id;
  const planId = metadata.plan_id;
  const durationDays = Number(metadata.duration_days);
  const amountCents = Number(metadata.amount_cents);
  const planName = metadata.plan_name;
  const planCode = metadata.plan_code;
  const billingCycle = metadata.billing_cycle;

  if (
    session.mode !== "payment" ||
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    !/^[1-9]\d{0,18}$/.test(userId || "") ||
    !/^[1-9]\d{0,18}$/.test(planId || "") ||
    !Number.isSafeInteger(durationDays) ||
    durationDays <= 0 ||
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    !planName ||
    !planCode ||
    !billingCycle ||
    metadata.currency !== "usd" ||
    session.currency !== "usd" ||
    session.amount_total !== amountCents ||
    session.client_reference_id !== userId
  ) {
    throw new Error("Stripe Checkout session metadata or amount is invalid");
  }

  return {
    userId,
    planId,
    durationDays,
    amountCents,
    planName,
    planCode,
    billingCycle,
    botAccessEnabled: metadata.bot_access_enabled === "true",
  };
}

async function fulfillPaidCheckout(session) {
  const metadata = readPaidCheckoutMetadata(session);
  const user = await findUserById(metadata.userId);
  if (!user) {
    throw new Error("The Stripe Checkout session refers to a missing user");
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;
  if (!paymentIntentId) {
    throw new Error("Paid Stripe Checkout session has no PaymentIntent");
  }
  const paymentIntent = await getStripeClient().paymentIntents.retrieve(
    paymentIntentId,
    { expand: ["latest_charge"] },
  );
  const latestCharge =
    typeof paymentIntent.latest_charge === "object"
      ? paymentIntent.latest_charge
      : null;
  const cardDetails = latestCharge?.payment_method_details?.card;
  const paymentFor = {
    type: "SUBSCRIPTION_PLAN",
    id: metadata.planId,
    code: metadata.planCode,
    name: metadata.planName,
    description: `Membresía ${metadata.planName} (${metadata.billingCycle}, ${metadata.durationDays} días)`,
    billingCycle: metadata.billingCycle,
    durationDays: metadata.durationDays,
    botAccessEnabled: metadata.botAccessEnabled,
  };

  await recordStripeCheckoutCompletion({
    userId: metadata.userId,
    subscriptionPlanId: metadata.planId,
    amount: metadata.amountCents / 100,
    currency: "USD",
    paymentFor,
    description: paymentFor.description,
    checkoutSessionId: session.id,
    paymentIntentId,
    cardBrand: cardDetails?.brand ?? null,
    cardLast4: cardDetails?.last4 ?? null,
    subscription: {
      traderName: user.name,
      email: user.email,
      licenseKey: `NT8-TLA-${randomBytes(8).toString("hex").toUpperCase()}`,
      planTier: metadata.planCode,
      subscriptionCycle: metadata.billingCycle,
      expiresAt: new Date(
        Date.now() + metadata.durationDays * 86400000,
      ).toISOString(),
      statusNote: `Membresía pagada por Stripe: ${metadata.planName}`,
    },
  });
}

function validatePaymentPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { errors: ["El cuerpo de la solicitud debe ser un objeto JSON."] };
  }

  const allowedFields = new Set([
    "planId",
    "method",
    "reference",
    "proofImageId",
  ]);
  const errors = Object.keys(body)
    .filter((field) => !allowedFields.has(field))
    .map((field) => `El campo "${field}" no está permitido.`);

  const planId =
    typeof body.planId === "string" ? body.planId.trim() : "";
  if (!planId || planId.length > 100) {
    errors.push("Selecciona un plan de membresía válido.");
  }

  const method =
    typeof body.method === "string" ? body.method.trim().toUpperCase() : "";
  if (!supportedMethods.has(method)) {
    errors.push("El método de pago debe ser BINANCE o ZELLE.");
  }

  let reference = null;
  if (body.reference !== undefined && body.reference !== null) {
    if (typeof body.reference !== "string") {
      errors.push("La referencia de pago debe ser texto.");
    } else {
      reference = body.reference.trim();
      if (
        reference.length > 120 ||
        /[\u0000-\u001f\u007f]/.test(reference) ||
        (manualMethods.has(method) && reference.length < 3)
      ) {
        errors.push("La referencia de pago debe tener entre 3 y 120 caracteres válidos.");
      }
    }
  }
  if (manualMethods.has(method) && !reference) {
    errors.push("La referencia de la transferencia es obligatoria.");
  }

  let proofImageId = null;
  if (body.proofImageId !== undefined && body.proofImageId !== null) {
    if (
      typeof body.proofImageId !== "string" ||
      !/^[a-f0-9]{64}$/.test(body.proofImageId)
    ) {
      errors.push("El identificador del comprobante no es válido.");
    } else {
      proofImageId = body.proofImageId;
    }
  }
  if (manualMethods.has(method) && !proofImageId) {
    errors.push("Debes adjuntar la imagen del comprobante de pago.");
  }
  return {
    errors,
    planId,
    method,
    reference,
    proofImageId,
  };
}

router.post("/checkout", authenticate, async (req, res, next) => {
  const planId =
    typeof req.body?.planId === "string" ? req.body.planId.trim() : "";
  if (!planId || planId.length > 100) {
    return responser.error({
      res,
      message: "Selecciona un plan de membresía válido.",
      status: 400,
    });
  }
  if (!/^[1-9]\d{0,18}$/.test(String(req.user.id))) {
    return responser.error({
      res,
      message: "El usuario autenticado no tiene un identificador válido.",
      status: 401,
    });
  }
  const requestIdempotencyKey = req.get("idempotency-key");
  if (
    requestIdempotencyKey &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      requestIdempotencyKey,
    )
  ) {
    return responser.error({
      res,
      message: "La clave de idempotencia no es válida.",
      status: 400,
    });
  }
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    return responser.error({
      res,
      message:
        "Stripe no está configurado: falta STRIPE_WEBHOOK_SECRET para confirmar y registrar pagos.",
      status: 503,
    });
  }

  try {
    const plan = await findSubscriptionPlanByIdOrCode(planId);
    if (!plan) {
      return responser.error({
        res,
        message: "El plan de membresía seleccionado no existe.",
        status: 404,
      });
    }
    if (!plan.isActive) {
      return responser.error({
        res,
        message: "El plan de membresía seleccionado no está disponible.",
        status: 409,
      });
    }
    if (String(plan.currency).toUpperCase() !== "USD") {
      return responser.error({
        res,
        message: "Stripe Checkout actualmente admite planes en USD.",
        status: 400,
      });
    }
    const amountInCents = getStripeAmountInCents(plan.priceUsd);
    if (amountInCents === null) {
      return responser.error({
        res,
        message: "El precio del plan no es válido para un pago con Stripe.",
        status: 400,
      });
    }

    const metadata = {
      user_id: String(req.user.id),
      plan_id: String(plan.id),
      plan_code: plan.code,
      plan_name: plan.name,
      billing_cycle: plan.billingCycle,
      duration_days: String(plan.durationDays),
      amount_cents: String(amountInCents),
      currency: "usd",
      bot_access_enabled: String(plan.botAccessEnabled),
    };
    const frontendOrigin = getFrontendOrigin();
    const publishableKey = getStripePublishableKey();
    const checkoutSession = await getStripeClient().checkout.sessions.create(
      {
        ui_mode: "elements",
        allowed_payment_method_types: ["card"],
        mode: "payment",
        client_reference_id: String(req.user.id),
        ...(req.user.email ? { customer_email: req.user.email } : {}),
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: plan.name,
                ...(plan.description
                  ? { description: plan.description.slice(0, 500) }
                  : {}),
              },
              unit_amount: amountInCents,
            },
            quantity: 1,
          },
        ],
        metadata,
        payment_intent_data: { metadata },
        return_url: `${frontendOrigin}/my-subscriptions?payment=processing&session_id={CHECKOUT_SESSION_ID}`,
        integration_identifier: `tla_my_subscriptions_${getIntegrationSuffix()}`,
      },
      {
        idempotencyKey: `tla_checkout_${req.user.id}_${
          requestIdempotencyKey || randomUUID()
        }`,
      },
    );

    if (!checkoutSession.client_secret) {
      throw new Error("Stripe did not return a Checkout client secret");
    }
    return responser.success({
      res,
      message: "Formulario de pago Stripe preparado correctamente.",
      body: {
        clientSecret: checkoutSession.client_secret,
        publishableKey,
        checkoutSessionId: checkoutSession.id,
      },
      status: 201,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/stripe/webhook", async (req, res, next) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.get("stripe-signature");
  if (!webhookSecret) {
    return next(new Error("STRIPE_WEBHOOK_SECRET is not configured"));
  }

  let event;
  const stripe = getStripeClient();
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch {
    return res.status(400).send("Invalid Stripe webhook signature");
  }

  try {
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object;
      if (session.payment_status === "paid") {
        await fulfillPaidCheckout(session);
      }
    } else if (event.type === "checkout.session.async_payment_failed") {
      return res.status(200).json({ received: true });
    }
    return res.status(200).json({ received: true });
  } catch (error) {
    return next(error);
  }
});

router.post("/checkout/confirm", authenticate, async (req, res, next) => {
  const checkoutSessionId =
    typeof req.body?.checkoutSessionId === "string"
      ? req.body.checkoutSessionId.trim()
      : "";
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(checkoutSessionId)) {
    return responser.error({
      res,
      message: "La sesión de Checkout no es válida.",
      status: 400,
    });
  }

  try {
    const session = await getStripeClient().checkout.sessions.retrieve(
      checkoutSessionId,
    );
    if (
      session.client_reference_id !== String(req.user.id) ||
      session.metadata?.user_id !== String(req.user.id)
    ) {
      return responser.error({
        res,
        message: "No se encontró la sesión de pago.",
        status: 404,
      });
    }

    if (session.status !== "complete" || session.payment_status !== "paid") {
      return responser.success({
        res,
        message: "Stripe aún no confirma el pago.",
        body: { confirmed: false },
      });
    }

    await fulfillPaidCheckout(session);
    const payment = await findStripePaymentBySessionId(
      req.user.id,
      checkoutSessionId,
    );
    if (!payment) {
      throw new Error("Confirmed Stripe payment was not persisted");
    }

    return responser.success({
      res,
      message: "Pago Stripe confirmado y registrado.",
      body: { confirmed: true, payment },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/", authenticate, async (req, res, next) => {
  try {
    const payments = await findPaymentsByUserId(req.user.id);
    return responser.success({
      res,
      message: "Pagos listados correctamente.",
      body: { payments },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/", authenticate, async (req, res, next) => {
  const payload = validatePaymentPayload(req.body);
  if (payload.errors.length > 0) {
    return responser.error({
      res,
      message: payload.errors.join(" "),
      status: 400,
    });
  }

  if (!/^[1-9]\d{0,18}$/.test(String(req.user.id))) {
    return responser.error({
      res,
      message: "El usuario autenticado no tiene un identificador válido.",
      status: 401,
    });
  }

  try {
    const plan = await findSubscriptionPlanByIdOrCode(payload.planId);
    if (!plan) {
      return responser.error({
        res,
        message: "El plan de membresía seleccionado no existe.",
        status: 404,
      });
    }
    if (!plan.isActive) {
      return responser.error({
        res,
        message: "El plan de membresía seleccionado no está disponible.",
        status: 409,
      });
    }
    if (!Number.isFinite(plan.priceUsd) || plan.priceUsd <= 0) {
      return responser.error({
        res,
        message: "El plan debe tener un precio mayor a cero para registrar el pago.",
        status: 400,
      });
    }
    if (plan.priceUsd > 9999999999.99) {
      return responser.error({
        res,
        message: "El precio del plan supera el monto máximo permitido para un pago.",
        status: 400,
      });
    }
    if (
      payload.proofImageId &&
      !(await isStoredImageId(payload.proofImageId))
    ) {
      return responser.error({
        res,
        message: "No se encontró la imagen del comprobante cargado.",
        status: 400,
      });
    }

    const paymentFor = {
      type: "SUBSCRIPTION_PLAN",
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      billingCycle: plan.billingCycle,
      durationDays: plan.durationDays,
      botAccessEnabled: plan.botAccessEnabled,
    };
    const payment = await createPaymentRecord({
      userId: req.user.id,
      subscriptionPlanId: plan.id,
      method: payload.method,
      amount: plan.priceUsd,
      currency: "USD",
      paymentFor,
      description: `Membresía ${plan.name} (${plan.billingCycle}, ${plan.durationDays} días)`,
      reference: payload.reference,
      proofImageId: payload.proofImageId,
    });

    return responser.success({
      res,
      message: "La solicitud de pago quedó pendiente de verificación.",
      body: { payment },
      status: 201,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
