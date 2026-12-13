import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// PÚBLICA. Enlace del correo de confirmación (doble opt-in): activa el alta del oyente.
// Uso: GET .../functions/confirmarSuscripcion?token=TOKEN
// El token lo genera el servidor al guardar el alta; sin él no se activa nada.

// La misma frase que aceptó el oyente (src/lib/consent.js).
const CONSENT_TEXT =
  'Tengo 14 años o más y quiero recibir correos de SONORIA FM con novedades y el TOP semanal. Puedo darme de baja cuando quiera.';

const SITE = 'https://sonoriafm.com';
const TOKEN = /^[0-9a-f-]{36}$/i;

const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));

const page = (title, message, status) =>
  new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title} · SONORIA FM</title>
</head><body style="margin:0;background:#ffffff;font-family:'Plus Jakarta Sans',Arial,sans-serif">
<div style="background:#8b33ff;padding:18px 24px">
  <a href="${SITE}" style="color:#ffffff;font-size:20px;font-weight:800;text-decoration:none">SONORIA FM</a>
</div>
<div style="max-width:560px;padding:32px 24px">
  <h1 style="margin:0 0 12px;font-size:26px;color:#14141f">${title}</h1>
  <p style="margin:0 0 20px;color:#4b5563;font-size:15px;line-height:1.6">${message}</p>
  <a href="${SITE}" style="display:inline-block;background:#8b33ff;color:#ffffff;padding:14px 28px;border-radius:24px;font-weight:700;text-decoration:none">Ir a SONORIA FM</a>
</div></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
  );

export default async function(req) {
  try {
    const token = new URL(req.url).searchParams.get('token') || '';
    if (!TOKEN.test(token)) {
      return page('Enlace no válido', 'Este enlace no sirve. Vuelve a dejar tu correo en la radio.', 400);
    }

    const db = createClientFromRequest(req).asServiceRole.entities;
    const found = toList(await db.Subscriber.filter({ token }, { limit: 1 }));
    if (found.length === 0) {
      return page('Enlace no válido', 'Este enlace ya se ha usado o ha caducado.', 404);
    }

    const sub = found[0];
    // Una baja nunca se reactiva desde un enlace.
    if (sub.status === 'baja') {
      return page('Este correo está de baja', 'Si quieres volver a recibir nuestras novedades, deja tu correo otra vez en la radio.', 200);
    }

    await db.Subscriber.update(sub.id, {
      status: 'activo',
      consent_text: CONSENT_TEXT,
      consent_at: new Date().toISOString(),
      token: '',
    });

    return page('Correo confirmado', 'Ya estás apuntado: recibirás las novedades y el TOP semanal de SONORIA FM. Puedes darte de baja cuando quieras.', 200);
  } catch (error) {
    console.log('confirmarSuscripcion', error.message);
    return page('No se ha podido confirmar', 'Prueba otra vez en unos minutos.', 500);
  }
}