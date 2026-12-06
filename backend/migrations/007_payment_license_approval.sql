ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS subscription_id BIGINT
  REFERENCES subscriptions(id) ON DELETE SET NULL;
