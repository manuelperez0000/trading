import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireAdmin from "../middleware/requireAdmin.js";
import {
  assignLicenseToPayment,
  createPaymentRecord,
  listPaymentsByUserId,
  listPendingPayments,
} from "../models/Payment.js";
import { findSubscriptionPlanByIdOrCode } from "../models/SubscriptionPlan.js";
import { isStoredImageId } from "./images.js";
import responser from "../utils/responser.js";

const router = Router();
const supportedMethods = new Set(["BINANCE", "ZELLE", "STRIPE"]);
const manualMethods = new Set(["BINANCE", "ZELLE"]);

router.get("/", authenticate, async (req, res, next) => {
  try {
    const payments = await listPaymentsByUserId(req.user.id);
    return responser.success({
      res,
      message: "Pagos listados correctamente.",
      body: { payments },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/pending", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const payments = await listPendingPayments();
    return responser.success({
      res,
      message: "Pagos pendientes listados correctamente.",
      body: { payments },
    });
  } catch (error) {
    return next(error);
  }
});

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
    errors.push("El método de pago debe ser BINANCE, ZELLE o STRIPE.");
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
  if (method === "STRIPE" && proofImageId) {
    errors.push("No se admite un comprobante manual para pagos con tarjeta.");
  }

  return {
    errors,
    planId,
    method,
    reference,
    proofImageId,
  };
}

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

router.post(
  "/:id/assign-license",
  authenticate,
  requireAdmin,
  async (req, res, next) => {
    if (!/^[1-9]\d{0,18}$/.test(req.params.id)) {
      return responser.error({
        res,
        message: "El identificador del pago no es válido.",
        status: 400,
      });
    }
    try {
      const result = await assignLicenseToPayment(req.params.id);
      if (result.status === "not_found") {
        return responser.error({
          res,
          message: "No se encontró el pago solicitado.",
          status: 404,
        });
      }
      if (result.status === "not_pending") {
        return responser.error({
          res,
          message: "El pago ya no está pendiente de revisión.",
          status: 409,
        });
      }
      if (result.status === "unverified_stripe") {
        return responser.error({
          res,
          message:
            "No se puede asignar una licencia: Stripe aún no confirma un cobro real para esta solicitud.",
          status: 409,
        });
      }
      if (result.status === "already_processed") {
        return responser.error({
          res,
          message:
            "El pago ya fue procesado, pero su licencia ya no existe. Revisa las suscripciones antes de reintentar.",
          status: 409,
        });
      }
      return responser.success({
        res,
        message:
          result.action === "extended"
            ? "Pago aprobado y tiempo sumado a la membresía activa."
            : result.action === "already_processed"
              ? "Este pago ya había sido procesado."
              : "Pago aprobado y licencia asignada correctamente.",
        body: {
          payment: result.payment,
          subscription: result.subscription,
          action: result.action,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

export default router;
