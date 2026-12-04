import Stripe from "stripe";

let stripeClient;

export function getStripeClient() {
  const secretKey =
    process.env.STRIPE_SECRET_KEY || process.env.stripe_secret_key;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey, {
      apiVersion: "2026-11-18.endive",
    });
  }
  return stripeClient;
}

export function getStripePublishableKey() {
  const publishableKey =
    process.env.STRIPE_PUBLISHABLE_KEY || process.env.stripe_public_key;
  if (!publishableKey) {
    throw new Error("STRIPE_PUBLISHABLE_KEY is not configured");
  }
  return publishableKey;
}
