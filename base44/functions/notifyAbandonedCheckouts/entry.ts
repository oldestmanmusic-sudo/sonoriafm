// Envía un correo de aviso a los compradores que iniciaron un pago (donación o
// servicio) y se quedaron en estado "pending" — la pasarela falló y ya está
// arreglada, les avisamos para que puedan reintentar.
// Admin-only: solo el equipo de SONORIA puede disparar el reenvío masivo.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";
import { sendGmail } from "../../shared/gmail.ts";

// El correo se manda por Gmail (conector de la app): no gasta créditos de integración.
const APP_URL = "https://sonoria.base44.app";
const SUBJECT = "Ya puedes completar tu pago en SONORIA FM";
const btn = (href, text, solid) =>
  `<p style="margin:0 0 10px"><a href="${href}" style="display:inline-block;padding:13px 26px;border-radius:999px;font-weight:700;text-decoration:none;` +
  (solid ? "background:#8b33ff;color:#ffffff" : "background:#ffffff;color:#8b33ff;border:1px solid #8b33ff") +
  `">${text}</a></p>`;
const RECOVERY_HTML =
  `<div style="font-family:'Plus Jakarta Sans',Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;color:#14141f">` +
  `<div style="background:#8b33ff;border-radius:24px 24px 0 0;padding:26px 32px;text-align:center">` +
  `<p style="margin:0;color:#ffffff;font-size:12px;letter-spacing:4px;font-weight:700">SONORIA</p></div>` +
  `<div style="background:#8b33ff;padding:36px 32px 34px">` +
  `<p style="margin:0 0 12px;color:#ffffff;font-size:11px;letter-spacing:3px;font-weight:700">AVISO DE SERVICIO</p>` +
  `<h1 style="margin:0 0 22px;color:#ffffff;font-size:30px;line-height:1.15">Ya puedes completar tu pago en SONORIA FM</h1>` +
  `<p style="margin:0"><a href="${APP_URL}" style="display:inline-block;padding:15px 32px;border-radius:999px;font-weight:700;text-decoration:none;background:#ffffff;color:#8b33ff">Volver a SONORIA FM</a></p>` +
  `</div>` +
  `<div style="padding:30px 32px">` +
  `<p style="margin:0 0 14px;font-size:16px;line-height:1.6">Hola,</p>` +
  `<p style="margin:0 0 14px;font-size:16px;line-height:1.6">Hemos resuelto los fallos técnicos que afectaban a nuestra pasarela de pago durante las últimas semanas. Si intentaste hacer una donación o contratar un servicio y el pago no terminó de cargarse, <strong>ahora funciona con normalidad</strong>. No se te ha cobrado nada por los intentos anteriores que no finalizaron.</p>` +
  `<p style="margin:0 0 8px;font-size:15px;line-height:1.6">Puedes volver a intentarlo cuando quieras:</p>` +
  btn(`${APP_URL}/donar`, "Donar a SONORIA FM", true) +
  btn(`${APP_URL}/promociona-tu-musica`, "Promociona tu música", false) +
  `</div>` +
  `<div style="background:#8b33ff;border-radius:0 0 24px 24px;padding:26px 32px;text-align:center">` +
  `<p style="margin:0 0 6px;color:#ffffff;font-weight:700;font-size:16px">SONORIA FM</p>` +
  `<p style="margin:0;color:#ffffff;font-size:12px">Radio libre e independiente, 24/7.</p></div>` +
  `</div>`;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = Boolean(body?.dryRun);

    // Solo compradores con email conocido (los anónimos sin completar no dejan email).
    const { items } = await base44.asServiceRole.entities.Base44Purchase.filter(
      { status: "pending" },
      { sort: "-created_date", limit: 500 }
    );
    const emails = Array.from(
      new Set(items.map((p: any) => (p.buyerEmail || "").trim().toLowerCase()).filter(Boolean))
    );

    if (emails.length === 0) {
      return Response.json({ sent: 0, total: 0, message: "No hay checkouts abandonados con email conocido." });
    }

    if (dryRun) {
      return Response.json({ sent: 0, total: emails.length, recipients: emails });
    }

    let sent = 0;
    const errors: Array<{ email: string; error: string }> = [];
    for (const email of emails) {
      try {
        await sendGmail(base44, { to: email, subject: SUBJECT, html: RECOVERY_HTML });
        sent++;
      } catch (e: any) {
        errors.push({ email, error: e?.message || String(e) });
        console.error("notifyAbandonedCheckouts: send failed", email, e?.message);
      }
    }
    return Response.json({ sent, total: emails.length, recipients: emails, errors });
  } catch (error: any) {
    console.error("notifyAbandonedCheckouts error", error);
    return Response.json({ error: error?.message || "Internal error" }, { status: 500 });
  }
}