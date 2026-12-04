ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS stripe_checkout_session_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT,
  ADD COLUMN IF NOT EXISTS card_brand VARCHAR(40),
  ADD COLUMN IF NOT EXISTS card_last4 VARCHAR(4);

CREATE UNIQUE INDEX IF NOT EXISTS payments_stripe_checkout_session_id_uidx
  ON payments (stripe_checkout_session_id);
