import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Guarda el correo que un oyente deja voluntariamente después de votar (casilla de consentimiento marcada).
// Doble opt-in: el alta queda «pendiente» y solo se activa cuando la persona confirma desde su propio
// buzón (función confirmarSuscripcion). Así nadie puede apuntar a un tercero a la lista.
const MAX_NET_DAY = 5; // altas por conexión y día
const MAX_DAY = 200; // altas totales por día

// La misma frase que ve el oyente (src/lib/consent.js).
const CONSENT_TEXT =
  'Tengo 14 años o más y quiero recibir correos de SONORIA FM con novedades y el TOP semanal. Puedo darme de baja cuando quiera.';

const SITE = 'https://sonoriafm.com';
const LOGO = 'https://media.base44.com/images/public/6ace0c27732bbb0f4d7504e1/7e1bab8c2_logo.jpg';

const DID = /^[a-z0-9]{16,40}$/;
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/;

const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));

const madridDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin);
};

/** Resumen de la conexión para un día concreto; '' si no se puede calcular. Nunca se guarda la IP. */
async function networkKey(req, day) {
  const salt = Deno.env.get('VOTE_SALT');
  const header = ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'].find((h) => req.headers.get(h));
  const ip = header ? req.headers.get(header).split(',')[0].trim() : '';
  if (!salt || !ip) return '';
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`correo|${day}|${ip}`));
  return [...new Uint8Array(sig)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Correo de confirmación del alta (doble opt-in). Envío por Gmail, como el resto de correos de la radio.
async function sendConfirmation(base44, email, token) {
  const link = `${SITE}/functions/confirmarSuscripcion?token=${encodeURIComponent(token)}`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#ffffff;font-family:'Plus Jakarta Sans',Arial,sans-serif">
<div style="background:#8b33ff;padding:18px 24px">
  <img src="${LOGO}" alt="SONORIA FM" height="40" style="border:0;border-radius:8px;vertical-align:middle">
  <span style="color:#ffffff;font-size:20px;font-weight:800;vertical-align:middle;margin-left:10px">SONORIA FM</span>
</div>
<div style="max-width:560px;padding:32px 24px">
  <h1 style="margin:0 0 12px;font-size:26px;color:#14141f">Confirma tu correo</h1>
  <p style="margin:0 0 20px;color:#4b5563;font-size:15px;line-height:1.6">Has dejado tu correo en SONORIA FM para recibir las novedades y el TOP semanal. Pulsa el botón para confirmar que es tu dirección.</p>
  <a href="${link}" style="display:inline-block;background:#8b33ff;color:#ffffff;padding:14px 28px;border-radius:24px;font-weight:700;text-decoration:none">Confirmar mi correo</a>
  <p style="margin:24px 0 0;color:#6b7280;font-size:13px;line-height:1.6">Si no has sido tú, ignora este correo: sin confirmación no recibirás ningún mensaje y borraremos el alta.</p>
</div>
</body></html>`;

  const { accessToken } = await base44.asServiceRole.connectors.getConnection('gmail');
  const mime = [
    `To: ${email}`,
    `Subject: =?UTF-8?B?${b64('Confirma tu correo de SONORIA FM')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(html).replace(/(.{76})/g, '$1\r\n'),
  ].join('\r\n');
  const raw = b64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  if (!r.ok) throw new Error(`Gmail ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

export default async function(req) {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Método no permitido' }, { status: 405 });
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !EMAIL.test(email)) return Response.json({ error: 'email' }, { status: 400 });
    if (body.consent !== true) return Response.json({ error: 'consent' }, { status: 400 });
    const did = typeof body.did === 'string' && DID.test(body.did) ? body.did : '';
    if (!did) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const base44 = createClientFromRequest(req);
    const db = base44.asServiceRole.entities;
    const find = async (entity, query, limit) => toList(await db[entity].filter(query, { limit }));

    if ((await find('TrackLike', { did }, 1)).length === 0) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Si el correo ya está (pendiente, activo o de baja) no se toca: nadie puede reactivar una baja desde fuera.
    // La respuesta es la misma en todos los casos, para no revelar qué correos están apuntados.
    const existing = (await find('Subscriber', { email }, 1))[0];
    if (existing) {
      // Sin confirmar: se reenvía el enlace (mismo token) por si el primer correo no llegó.
      if (existing.status === 'pendiente' && existing.token) {
        await sendConfirmation(base44, email, existing.token).catch((e) => console.log('subscribeListener correo', e.message));
      }
      return Response.json({ ok: true });
    }

    const day = madridDay.format(new Date());
    const net = await networkKey(req, day);
    if (!net) return Response.json({ error: 'limit' }, { status: 429 }); // sin tope por conexión no se aceptan altas
    const [sameNet, today] = await Promise.all([
      find('Subscriber', { net }, MAX_NET_DAY),
      find('Subscriber', { day }, MAX_DAY),
    ]);
    if (sameNet.length >= MAX_NET_DAY || today.length >= MAX_DAY) {
      return Response.json({ error: 'limit' }, { status: 429 });
    }

    // El token lo genera el servidor: es el único secreto que confirma el alta.
    const token = crypto.randomUUID();
    await db.Subscriber.create({
      email,
      status: 'pendiente',
      token,
      track_id: typeof body.trackId === 'string' ? body.trackId.slice(0, 40) : '',
      day,
      net,
    });
    await sendConfirmation(base44, email, token).catch((e) => console.log('subscribeListener correo', e.message));
    return Response.json({ ok: true });
  } catch (error) {
    console.log('subscribeListener', error.message);
    return Response.json({ error: 'No se ha podido guardar' }, { status: 500 });
  }
}