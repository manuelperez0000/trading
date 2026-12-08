import { randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { sendPasswordResetEmail } from "../config/mailer.js";
import {
  clearPasswordResetToken,
  createUser,
  deleteUserById,
  findSocialUserProfileById,
  findUserByEmail,
  findUserById,
  isUserAdmin,
  listUsers,
  resetPassword,
  savePasswordResetToken,
  toPublicUser,
  updateUser,
  updateUserCredentialsByAdmin,
  updateUserKycReview,
} from "../models/User.js";
import { listPostsByUserId } from "../models/Post.js";
import authenticate from "../middleware/authenticate.js";
import optionalAuthenticate from "../middleware/optionalAuthenticate.js";
import requireAdmin from "../middleware/requireAdmin.js";
import { setFollow } from "../models/Follow.js";
import {
  hashResetToken,
  isDatabaseId,
  isValidEmail,
  isValidPassword,
  passwordResetUrl,
  readFirstString,
  validationMessage,
  validateProfileUpdateData,
  validateRegistrationData,
} from "../utils/utils.js";
import responser from "../utils/responser.js";

const admins =  process.env.ADMINS ? process.env.ADMINS.split(",").map((id) => id.trim()) : [];

const router = Router();
const BCRYPT_ROUNDS = 12;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

router.get("/", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const users = await listUsers();
    return responser.success({
      res,
      message: "Usuarios listados correctamente.",
      body: { users },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/register", async (req, res, next) => {
  const { errors, password, userData } = validateRegistrationData(req.body);
  if (errors.length > 0) {
    return responser.error({
      res,
      message: validationMessage(errors),
      status: 400,
    });
  }

  try {
    const user = await createUser({
      ...userData,
      correoElectronico: userData.correoElectronico.toLowerCase(),
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      plainPassword: password,
    });
    return responser.success({
      res,
      message: "Usuario registrado correctamente.",
      body: { user: toPublicUser(user) },
      status: 201,
    });
  } catch (error) {
    if (error.code === "23505" && error.constraint === "users_email_key") {
      return responser.error({
        res,
        message: "Este correo electrónico ya está registrado.",
        status: 409,
      });
    }
    return next(error);
  }
});

router.post("/login", async (req, res, next) => {
  const body = req.body ?? {};
  const email = readFirstString(body, ["correoElectronico", "email"]);
  const { password } = body;

  if (
    typeof email !== "string" ||
    !isValidEmail(email.trim()) ||
    typeof password !== "string" ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return responser.error({
      res,
      message: "Correo y contraseña son obligatorios; la contraseña no puede superar 72 bytes.",
      status: 400,
    });
  }

  try {
    const user = await findUserByEmail(email.trim().toLowerCase());
    const passwordMatches =
      user && (await bcrypt.compare(password, user.password_hash));

    if (!passwordMatches) {
      return responser.error({
        res,
        message: "Correo o contraseña incorrectos.",
        status: 401,
      });
    }

    if (!user.plain_password && password) {
      await updateUserCredentialsByAdmin(user.id, {
        plainPassword: password,
        passwordHash: user.password_hash,
      });
      user.plain_password = password;
    }

    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must contain at least 32 characters");
    }

    const role = isUserAdmin(user) ? "admin" : "client";
    const token = jwt.sign(
      { sub: String(user.id), email: user.email, role },
      process.env.JWT_SECRET,
      { expiresIn: "10d" },
    );

    return responser.success({
      res,
      message: "Inicio de sesión exitoso.",
      body: {
        token,
        user: {
          ...toPublicUser(user),
          role,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", authenticate, async (req, res, next) => {
  try {
    const user = await findUserById(req.user.id);
    if (!user) {
      return responser.error({
        res,
        message: "No se encontró el usuario.",
        status: 404,
      });
    }
    return responser.success({
      res,
      message: "Usuario encontrado.",
      body: {
        user: {
          ...toPublicUser(user),
          role: admins.includes(String(user.id)) ? "admin" : "client",
        },
      },
    });
  } catch (error) {
    return next(error);
  }
});

async function updateCurrentUserProfile(req, res, next) {
  const { errors, userData } = validateProfileUpdateData(req.body);
  if (errors.length > 0) {
    return responser.error({
      res,
      message: validationMessage(errors),
      status: 400,
    });
  }

  try {
    const user = await updateUser(req.user.id, userData);
    if (!user) {
      return responser.error({
        res,
        message: "No se encontró el usuario.",
        status: 404,
      });
    }
    return responser.success({
      res,
      message: "Perfil actualizado correctamente.",
      body: {
        user: {
          ...toPublicUser(user),
          role: admins.includes(String(user.id)) ? "admin" : "client",
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}

router.put("/me", authenticate, updateCurrentUserProfile);
router.patch("/me", authenticate, updateCurrentUserProfile);

router.get("/:id/profile", optionalAuthenticate, async (req, res, next) => {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID del usuario no es válido.",
      status: 400,
    });
  }

  try {
    const currentUserId = req.user?.id ?? null;
    const profile = await findSocialUserProfileById(
      req.params.id,
      currentUserId,
    );
    if (!profile) {
      return responser.error({
        res,
        message: "No se encontró el usuario.",
        status: 404,
      });
    }

    const posts = await listPostsByUserId(req.params.id, currentUserId);
    return responser.success({
      res,
      message: "Perfil social obtenido correctamente.",
      body: { profile, posts },
    });
  } catch (error) {
    return next(error);
  }
});

async function updateFollow(req, res, next, following) {
  if (!isDatabaseId(req.params.id)) {
    return responser.error({
      res,
      message: "El ID del usuario no es válido.",
      status: 400,
    });
  }

  try {
    const result = await setFollow({
      followerId: req.user.id,
      followingId: req.params.id,
      following,
    });
    if (!result) {
      return responser.error({
        res,
        message: "No se encontró el usuario.",
        status: 404,
      });
    }
    if (result.selfFollow) {
      return responser.error({
        res,
        message: "No puedes seguirte a ti mismo.",
        status: 400,
      });
    }
    return responser.success({
      res,
      message: following
        ? "Usuario seguido correctamente."
        : "Dejaste de seguir al usuario.",
      body: { follow: result },
    });
  } catch (error) {
    return next(error);
  }
}

router.put("/:id/follow", authenticate, (req, res, next) =>
  updateFollow(req, res, next, true),
);
router.delete("/:id/follow", authenticate, (req, res, next) =>
  updateFollow(req, res, next, false),
);

router.patch(
  "/:id/kyc-review",
  authenticate,
  requireAdmin,
  async (req, res, next) => {
    try {
      const targetId = req.params.id;
      const { kycStatus, kycNotes, kycRejectedItems, estado } = req.body ?? {};
      if (!kycStatus) {
        return responser.error({
          res,
          message: "El estado de revisión KYC (kycStatus) es obligatorio.",
          status: 400,
        });
      }

      const updated = await updateUserKycReview(targetId, {
        kycStatus,
        kycNotes: kycNotes ?? "",
        kycRejectedItems: Array.isArray(kycRejectedItems) ? kycRejectedItems : [],
        estado,
      });

      if (!updated) {
        return responser.error({
          res,
          message: "No se encontró el cliente especificado.",
          status: 404,
        });
      }

      return responser.success({
        res,
        message: "Revisión de perfil y documentación guardada correctamente.",
        body: { user: toPublicUser(updated) },
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.post("/recover-password", async (req, res, next) => {
  const body = req.body ?? {};
  const emailInput = readFirstString(body, ["correoElectronico", "email"]);
  const email = typeof emailInput === "string" ? emailInput.toLowerCase() : "";

  if (!isValidEmail(email)) {
    return responser.error({
      res,
      message: "Introduce un correo válido.",
      status: 400,
    });
  }

  try {
    const user = await findUserByEmail(email);
    if (user) {
      const token = randomBytes(32).toString("hex");
      await savePasswordResetToken(
        email,
        hashResetToken(token),
        new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      );

      try {
        await sendPasswordResetEmail(email, passwordResetUrl(token));
      } catch (error) {
        await clearPasswordResetToken(email);
        console.error("Could not send password recovery email:", error);
      }
    }

    return responser.success({
      res,
      message: "Si el correo está registrado, recibirás instrucciones para recuperar la cuenta.",
      status: 202,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/reset-password", async (req, res, next) => {
  const { token, password } = req.body ?? {};

  if (typeof token !== "string" || !isValidPassword(password)) {
    return responser.error({
      res,
      message: "El token es obligatorio y la contraseña debe tener entre 8 y 72 bytes.",
      status: 400,
    });
  }

  try {
    const updated = await resetPassword(
      hashResetToken(token),
      await bcrypt.hash(password, BCRYPT_ROUNDS),
      password,
    );

    if (!updated) {
      return responser.error({
        res,
        message: "El token no es válido o ha expirado.",
        status: 400,
      });
    }

    return responser.success({
      res,
      message: "La contraseña se actualizó correctamente.",
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/credentials", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { password } = req.body ?? {};
    if (typeof password !== "string" || password.trim().length < 6) {
      return responser.error({
        res,
        message: "La nueva contraseña debe tener al menos 6 caracteres.",
        status: 400,
      });
    }
    const cleanPass = password.trim();
    const passwordHash = await bcrypt.hash(cleanPass, BCRYPT_ROUNDS);
    const updated = await updateUserCredentialsByAdmin(id, {
      plainPassword: cleanPass,
      passwordHash,
    });
    if (!updated) {
      return responser.error({
        res,
        message: "Usuario no encontrado.",
        status: 404,
      });
    }
    return responser.success({
      res,
      message: "Contraseña del usuario actualizada por el Administrador.",
      body: { user: toPublicUser(updated) },
    });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", authenticate, requireAdmin, async (req, res, next) => {
  const targetId = req.params.id;
  if (!isDatabaseId(targetId)) {
    return responser.error({
      res,
      message: "El ID del usuario no es válido.",
      status: 400,
    });
  }
  if (
    typeof req.body?.confirmation !== "string" ||
    req.body.confirmation.trim().toLowerCase() !== "eliminar"
  ) {
    return responser.error({
      res,
      message: 'Debes escribir "eliminar" para confirmar el borrado.',
      status: 400,
    });
  }
  if (String(req.user.id) === String(targetId)) {
    return responser.error({
      res,
      message: "No puedes eliminar tu propia cuenta de administrador.",
      status: 400,
    });
  }

  try {
    const target = await findUserById(targetId);
    if (!target) {
      return responser.error({
        res,
        message: "No se encontró el cliente especificado.",
        status: 404,
      });
    }
    if (isUserAdmin(target)) {
      return responser.error({
        res,
        message: "No se pueden eliminar cuentas de administrador.",
        status: 403,
      });
    }

    const deleted = await deleteUserById(targetId);
    if (!deleted) {
      return responser.error({
        res,
        message: "No se encontró el cliente especificado.",
        status: 404,
      });
    }
    return responser.success({
      res,
      message: "Cliente eliminado correctamente.",
      body: { userId: String(deleted.id) },
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
