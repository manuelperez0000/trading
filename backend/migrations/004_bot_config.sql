BEGIN;

ALTER TABLE bots
  ADD COLUMN IF NOT EXISTS bot_config JSONB NOT NULL DEFAULT '{
    "FibLevel1": 0.758,
    "FibLevel2": 0.886,
    "StopOffsetPoints": 2.0,
    "RatioRB": 1.4,
    "ProfitTargetUSD": 200,
    "MaxRiskUSD": 100,
    "MaxContracts": 50,
    "MaxTotalContracts": 50,
    "MaxAddsPerGroup": 1,
    "MaxGroupsPerDay": 2,
    "StructLookback1H": 10,
    "SwingLookback15m": 20,
    "MinSwingTicks": 16,
    "EmaFast1mPeriod": 9,
    "EmaSlow1mPeriod": 21,
    "StartTimeCT": 0,
    "NoNewGroupsTimeCT": 2359,
    "CancelPendingTimeCT": 2359,
    "FlattenTimeCT": 1300,
    "NoTradeStartCT": 1300,
    "NoTradeEndCT": 1600,
    "DrawSwingLines": true,
    "DrawTradeLines": true,
    "DrawTrendLabel": true,
    "StopGroupsAfterLoss": true
  }'::jsonb;

COMMIT;
