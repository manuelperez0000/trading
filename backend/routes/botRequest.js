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
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { findBotById, listBots } from "../models/Bot.js";
import {
  findActiveBotAccessSubscriptionByEmail,
  findExpiredBotAccessSubscriptionByEmail,
} from "../models/Subscription.js";
import { findUserByEmail } from "../models/User.js";
import {
  isDatabaseId,
  isValidEmail,
  readFirstString,
} from "../utils/utils.js";
import responser from "../utils/responser.js";

const router = Router();

const BOT_PARAMETER_DEFAULTS = {
  EntriesPerDirection: 1,
  IsExitOnSessionCloseStrategy: true,
  IsFillLimitOnTouch: false,
  TraceOrders: false,
  IsInstantiatedOnEachOptimizationIteration: true,
  BarsRequiredToTrade: 20,
  ExitOnSessionCloseSeconds: 30,
  FibLevel1: 0.777,
  FibLevel2: 0.886,
  StopOffsetPoints: 2.0,
  RatioRB: 1.4,
  ProfitTargetUSD: 200,
  MaxRiskUSD: 100,
  MaxContracts: 50,
  MaxTotalContracts: 50,
  MaxAddsPerGroup: 1,
  MaxGroupsPerDay: 2,
  StructLookback1H: 10,
  SwingLookback15m: 20,
  MinSwingTicks: 16,
  EmaFast1mPeriod: 9,
  EmaSlow1mPeriod: 21,
  StartTimeCT: 830,
  NoNewGroupsTimeCT: 1408,
  CancelPendingTimeCT: 1503,
  FlattenTimeCT: 1505,
  NoTradeStartCT: 1300,
  NoTradeEndCT: 1600,
  DrawSwingLines: true,
  DrawTradeLines: true,
  DrawTrendLabel: true,
  StopGroupsAfterLoss: true,
};

const MAX_PASSWORD_BYTES = 72;
const MAX_TOKEN_LIFETIME_SECONDS = 10 * 24 * 60 * 60;

router.get("/availableBots", async (req, res, next) => {
  try {
    const bots = await listBots();
    return responser.success({
      res,
      message: "Bots disponibles listados correctamente.",
      body: {
        bots: bots.map((bot) => ({
          id: String(bot.id),
          Name: bot.nombre,
          Description: bot.descripcion,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/botLogin", async (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return responser.error({
      res,
      message: "El cuerpo de la solicitud debe ser un objeto JSON. err:1",
      status: 400,
      body: { login: false },
    });
  }

  const email = readFirstString(body, ["email", "correoElectronico"]);
  const password = body.password;
  const botId = readFirstString(body, ["botId", "bot_id"]);
  if (
    !isValidEmail(email) ||
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES ||
    !isDatabaseId(botId)
  ) {
    return responser.error({
      res,
      message: "Debes enviar un correo, contraseña e ID de bot válidos.",
      status: 400,
      body: { login: false },
    });
  }

  try {
    const user = await findUserByEmail(email.toLowerCase());
    const passwordMatches =
      user && (await bcrypt.compare(password, user.password_hash));
    if (!passwordMatches) {
      return responser.error({
        res,
        message: "Correo o contraseña incorrectos.",
        status: 401,
        body: { login: false },
      });
    }

    const membership = await findActiveBotAccessSubscriptionByEmail(
      user.email,
      botId,
    );
    if (!membership) {
      const expiredMembership =
        await findExpiredBotAccessSubscriptionByEmail(user.email, botId);
      return responser.error({
        res,
        message: expiredMembership
          ? "Tu membresía está vencida. Comunícate con un administrador para renovarla."
          : "No se pudo validar el acceso a este bot. Debes comunicarte con un administrador.",
        status: 403,
        body: { login: false },
      });
    }

    const bot = await findBotById(botId);
    if (!bot) {
      return responser.error({
        res,
        message:
          "No se pudo validar el bot solicitado. Debes comunicarte con un administrador.",
        status: 404,
        body: { login: false },
      });
    }

    if (
      !bot.bot_config ||
      typeof bot.bot_config !== "object" ||
      Array.isArray(bot.bot_config)
    ) {
      throw new Error(`Bot ${bot.id} has an invalid bot_config`);
    }

    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error("JWT_SECRET must contain at least 32 characters");
    }

    const expiresAt =
      membership.expires_at instanceof Date
        ? membership.expires_at
        : new Date(membership.expires_at);
    const remainingSeconds = Math.floor(
      (expiresAt.getTime() - Date.now()) / 1000,
    );
    if (!Number.isFinite(expiresAt.getTime())) {
      throw new Error(`Subscription ${membership.id} has an invalid expires_at`);
    }
    if (remainingSeconds < 1) {
      return responser.error({
        res,
        message:
          "Tu membresía está vencida. Comunícate con un administrador para renovarla.",
        status: 403,
        body: { login: false },
      });
    }

    const token = jwt.sign(
      {
        sub: String(user.id),
        email: user.email,
        purpose: "ninjatrader-bot",
        botId: String(bot.id),
        subscriptionId: String(membership.id),
      },
      secret,
      {
        expiresIn: Math.min(MAX_TOKEN_LIFETIME_SECONDS, remainingSeconds),
      },
    );
    const botParameters = {
      ...BOT_PARAMETER_DEFAULTS,
      ...bot.bot_config,
      Name: bot.nombre,
      Description: bot.descripcion,
    };

    return responser.success({
      res,
      message: "Inicio de sesión de NinjaTrader exitoso.",
      body: {
        login: true,
        token,
        bot: {
          id: String(bot.id),
          ...botParameters,
        },
        membership: {
          id: String(membership.id),
          expiresAt: expiresAt.toISOString(),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
