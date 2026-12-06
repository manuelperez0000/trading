ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS subscription_plan_id BIGINT
  REFERENCES subscription_plans(id) ON DELETE SET NULL;
