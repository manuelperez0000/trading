import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import express, { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireAdmin from "../middleware/requireAdmin.js";
import {
  createBot,
  deleteBot,
  findBotById,
  listBots,
  restoreBot,
  setBotDownloadUrl,
  updateBot,
} from "../models/Bot.js";
import {
  findActiveBotAccessSubscriptionByEmail,
} from "../models/Subscription.js";
import { findUserById, isUserAdmin } from "../models/User.js";
import responser from "../utils/responser.js";
import { isDatabaseId, validateBotData, validationMessage } from "../utils/utils.js";

const router = Router();
const botDownloadsDirectory = fileURLToPath(
  new URL("../botsDownload/", import.meta.url),
);
const maxBotCodeSize = 5 * 1024 * 1024;
const parseBotCodeRequest = express.raw({
  type: "multipart/form-data",
  limit: maxBotCodeSize + 64 * 1024,
});

function findBotCodeFile(body, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSeparator = Buffer.from("\r\n\r\n");
  const boundaryMarker = Buffer.from(`\r\n--${boundary}`);
  if (!body.subarray(0, delimiter.length).equals(delimiter)) return null;

  let position = delimiter.length;
  if (body.subarray(position, position + 2).toString() !== "\r\n") return null;
  position += 2;

  const headersEnd = body.indexOf(headerSeparator, position);
  if (headersEnd === -1 || headersEnd - position > 16 * 1024) return null;

  const headers = body.subarray(position, headersEnd).toString("latin1");
  const disposition = headers
    .split("\r\n")
    .find((header) => /^content-disposition:/i.test(header));
  if (!disposition || !/^content-disposition:\s*form-data(?:;|$)/i.test(disposition)) {
    return null;
  }

  const fieldName = /(?:^|;)\s*name="([^"]*)"/i.exec(disposition)?.[1];
  const filename = /(?:^|;)\s*filename="([^"]*)"/i.exec(disposition)?.[1];
  if (fieldName !== "file" || !filename) return null;

  const fileStart = headersEnd + headerSeparator.length;
  const boundaryStart = body.indexOf(boundaryMarker, fileStart);
  if (boundaryStart === -1) return null;

  const suffixStart = boundaryStart + boundaryMarker.length;
  if (body.subarray(suffixStart, suffixStart + 2).toString() !== "--") {
    return null;
  }
  const trailingData = body.subarray(suffixStart + 2);
  if (trailingData.length > 0 && trailingData.toString() !== "\r\n") {
    return null;
  }

  return {
    filename,
    data: body.subarray(fileStart, boundaryStart),
  };
}

function receiveBotCode(req, res, next) {
  const contentType = req.get("content-type") ?? "";
  const boundaryMatch =
    /^multipart\/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary || boundary.length > 70 || /[\r\n]/.test(boundary)) {
    return responser.error({
      res,
      message: 'Envía el archivo de código .cs en el campo "file".',
      status: 400,
    });
  }

  const uploadedFile = Buffer.isBuffer(req.body)
    ? findBotCodeFile(req.body, boundary)
    : null;
  if (!uploadedFile || uploadedFile.data.length === 0) {
    return responser.error({
      res,
      message: 'No se recibió un archivo válido en el campo "file".',
      status: 400,
    });
  }
  if (!uploadedFile.filename.toLowerCase().endsWith(".cs")) {
    return responser.error({
      res,
      message: "El archivo de código debe tener extensión .cs.",
      status: 400,
    });
  }
  if (uploadedFile.data.length > maxBotCodeSize) {
    return responser.error({
      res,
      message: "El archivo de código no puede superar los 5 MB.",
      status: 413,
    });
  }

  req.botCodeFile = uploadedFile;
  return next();
}

function validateBotId(req, res, next) {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID de la herramienta no es válido.",
      status: 400,
    });
  }
  return next();
}

const unavailableBotCodeMessage =
  "El archivo de este bot no está disponible. Por favor, contacta con el administrador.";

router.get("/", async (req, res, next) => {
  try {
    const bots = await listBots();
    return responser.success({
      res,
      message: "Herramientas listadas correctamente.",
      body: { bots },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/admin", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const bots = await listBots({ includeDeleted: true });
    return responser.success({
      res,
      message: "Todos los bots listados correctamente.",
      body: { bots },
    });
  } catch (error) {
    return next(error);
  }
});

router.get(
  "/:id/download",
  authenticate,
  validateBotId,
  async (req, res, next) => {
    try {
      const bot = await findBotById(req.params.id);
      if (!bot) {
        return responser.error({
          res,
          message: "No se encontró la herramienta.",
          status: 404,
        });
      }

      if (!bot.download_url) {
        return responser.error({
          res,
          message: unavailableBotCodeMessage,
          status: 404,
        });
      }

      const user = await findUserById(req.user.id);
      if (!user) {
        return responser.error({
          res,
          message: "No se encontró el usuario autenticado.",
          status: 401,
        });
      }
      if (
        !isUserAdmin(user) &&
        !(await findActiveBotAccessSubscriptionByEmail(user.email, bot.id))
      ) {
        return responser.error({
          res,
          message: "Necesitas una membresía activa con acceso a este bot.",
          status: 403,
        });
      }

      const filePath = join(botDownloadsDirectory, `${bot.id}.cs`);
      try {
        await access(filePath);
      } catch (error) {
        if (error.code === "ENOENT") {
          return responser.error({
            res,
            message: unavailableBotCodeMessage,
            status: 404,
          });
        }
        return next(error);
      }

      const downloadName =
        `${bot.nombre.replace(/[^a-zA-Z0-9._-]+/g, "_") || `bot-${bot.id}`}.cs`;
      return res.download(filePath, downloadName, (error) => {
        if (error && !res.headersSent) return next(error);
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.post(
  "/:id/download",
  authenticate,
  requireAdmin,
  validateBotId,
  parseBotCodeRequest,
  receiveBotCode,
  async (req, res, next) => {
    try {
      const existingBot = await findBotById(req.params.id);
      if (!existingBot) {
        return responser.error({
          res,
          message: "No se encontró la herramienta.",
          status: 404,
        });
      }

      await mkdir(botDownloadsDirectory, { recursive: true });
      await writeFile(
        join(botDownloadsDirectory, `${existingBot.id}.cs`),
        req.botCodeFile.data,
      );
      const bot = await setBotDownloadUrl(
        existingBot.id,
        `/bots/${existingBot.id}/download`,
      );
      if (!bot) {
        return responser.error({
          res,
          message: "No se pudo asociar el archivo de código al bot.",
          status: 409,
        });
      }

      return responser.success({
        res,
        message: "Archivo de código del bot guardado correctamente.",
        body: { bot },
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.get("/:id", async (req, res, next) => {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID de la herramienta no es válido.",
      status: 400,
    });
  }

  try {
    const bot = await findBotById(req.params.id);
    if (!bot) {
      return responser.error({
        res,
        message: "No se encontró la herramienta.",
        status: 404,
      });
    }

    return responser.success({
      res,
      message: "Herramienta encontrada.",
      body: { bot },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/", authenticate, requireAdmin, async (req, res, next) => {
  const { errors, botData } = validateBotData(req.body, { requireBotConfig: true });
  if (errors.length > 0) {
    return responser.error({
      res,
      message: validationMessage(errors),
      status: 400,
    });
  }

  try {
    const bot = await createBot(botData);
    return responser.success({
      res,
      message: "Herramienta creada correctamente.",
      body: { bot },
      status: 201,
    });
  } catch (error) {
    return next(error);
  }
});

router.patch(
  "/:id/restore",
  authenticate,
  requireAdmin,
  async (req, res, next) => {
    if (!isDatabaseId(req.params.id)) {
      return responser.error({
        res,
        message: "El ID de la herramienta no es válido.",
        status: 400,
      });
    }

    try {
      const bot = await restoreBot(req.params.id);
      if (!bot) {
        return responser.error({
          res,
          message: "No se encontró el bot solicitado.",
          status: 404,
        });
      }

      return responser.success({
        res,
        message: "Bot restaurado correctamente.",
        body: { bot },
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.put("/:id", authenticate, requireAdmin, async (req, res, next) => {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID de la herramienta no es válido.",
      status: 400,
    });
  }

  const { errors, botData } = validateBotData(req.body);
  if (errors.length > 0) {
    return responser.error({
      res,
      message: validationMessage(errors),
      status: 400,
    });
  }

  try {
    const bot = await updateBot(req.params.id, botData);
    if (!bot) {
      return responser.error({
        res,
        message: "No se encontró la herramienta.",
        status: 404,
      });
    }

    return responser.success({
      res,
      message: "Herramienta actualizada correctamente.",
      body: { bot },
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", authenticate, requireAdmin, async (req, res, next) => {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID de la herramienta no es válido.",
      status: 400,
    });
  }

  try {
    const bot = await deleteBot(req.params.id);
    if (!bot) {
      return responser.error({
        res,
        message: "No se encontró la herramienta.",
        status: 404,
      });
    }

    return responser.success({
      res,
      message: "Bot movido a eliminados correctamente.",
      body: { bot },
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
