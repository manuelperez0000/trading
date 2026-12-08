import "dotenv/config";
import { Resend } from "resend";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export async function sendPasswordResetEmail(email, resetUrl) {
  const apiKey =
    process.env.RESEND_API_KEY || process.env.resend_api_key;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  const from =
    process.env.RESEND_FROM ||
    process.env.resend_from_email ||
    "Trading Life Academy <onboarding@resend.dev>";
  const safeResetUrl = escapeHtml(resetUrl);
  const resend = new Resend(apiKey);

  const { error } = await resend.emails.send({
    from,
    to: email,
    subject: "Recuperación de contraseña",
    text: `Usa este enlace para cambiar tu contraseña (válido durante 1 hora): ${resetUrl}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;color:#1e293b">
        <h2 style="color:#0f172a">Recuperación de contraseña</h2>
        <p>Solicitaste restablecer tu contraseña en Trading Life Academy.</p>
        <p>Usa el siguiente enlace dentro de la próxima hora:</p>
        <p style="margin:24px 0">
          <a href="${safeResetUrl}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#d97706;color:#ffffff;text-decoration:none;font-weight:bold">
            Cambiar contraseña
          </a>
        </p>
        <p style="font-size:13px;color:#64748b">Si no solicitaste este cambio, puedes ignorar este correo.</p>
      </div>
    `,
  });

  if (error) {
    throw new Error(error.message || "Resend rejected the email");
  }
}
