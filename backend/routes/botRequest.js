/*
Description = "Fibonacci 0.758/0.886 multitemporal con reglas de fondeo.";
Name                         = "FibMTFBotV2";
EntriesPerDirection          = 1;
IsExitOnSessionCloseStrategy = true;
IsFillLimitOnTouch           = false;
TraceOrders                  = false;
IsInstantiatedOnEachOptimizationIteration = true;
BarsRequiredToTrade          = 20;
ExitOnSessionCloseSeconds    = 30;
FibLevel1         = 0.758;
FibLevel2         = 0.886;
StopOffsetPoints  = 2.0;
RatioRB           = 1.40;
ProfitTargetUSD   = 200;
MaxRiskUSD        = 100;
MaxContracts      = 50;
MaxTotalContracts = 50;
MaxAddsPerGroup   = 1;
MaxGroupsPerDay   = 2;
StructLookback1H  = 10;
SwingLookback15m  = 20;
MinSwingTicks     = 16;
EmaFast1mPeriod   = 9;
EmaSlow1mPeriod   = 21;
StartTimeCT       = 830;
NoNewGroupsTimeCT = 1408;
CancelPendingTimeCT = 1503;
FlattenTimeCT     = 1505;
NoTradeStartCT    = 1300;
NoTradeEndCT      = 1600;   
DrawSwingLines    = true;
DrawTradeLines    = true;
DrawTrendLabel    = true;
StopGroupsAfterLoss = true;
*/

import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireAdmin from "../middleware/requireAdmin.js";

