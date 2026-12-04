import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin);
};
// Envío por Gmail (la integración Core.SendEmail de la plataforma falla con error 5xx).
async function sendGmail(svc, { to, subject, html }) {
  const { accessToken } = await svc.connectors.getConnection('gmail');
  const body = b64(html).replace(/(.{76})/g, '$1\r\n');
  const mime = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
  const raw = b64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  if (!r.ok) throw new Error(`Gmail ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

// Botón de la app: va en todos los correos de la radio.
const APP_URL = 'https://sonoriafm.com/app';
const appButton = () =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:22px auto 8px">` +
  `<tr><td bgcolor="#8b33ff" style="background:#8b33ff;border-radius:999px;text-align:center">` +
  `<a href="${APP_URL}" style="display:inline-block;padding:14px 30px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Descargar la app</a>` +
  `</td></tr></table>` +
  `<p style="margin:0 0 22px;text-align:center;font-size:13px;color:#6b7280">La app de SONORIA FM es gratis.</p>`;

// Tarjetas de canción: solo en correos a artistas y solo con SUS canciones.
const CARD_URL = 'https://sonoriafm.com/tarjeta/';
// Artistas publicados sin envío desde la web, identificados por su correo de contacto.
const EXTRA_ARTISTS = { 'dreamchip@hotmail.com': 'carbono vr', 'juanmalv97@gmail.com': 'los lohim', 'marketglow7@gmail.com': 'inert.ia' };
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const asList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));
const sameSong = (s, t) => norm(s.artist_name) === norm(t.artist) && norm(s.song_title) === norm(t.title);
const songsFor = (email, subs, tracks) => {
  const mail = norm(email);
  if (!mail) return [];
  if (Object.hasOwn(EXTRA_ARTISTS, mail)) return tracks.filter((t) => norm(t.artist) === EXTRA_ARTISTS[mail]);
  const mine = subs.filter((s) => s.status === 'approved' && norm(s.email) === mail);
  return tracks.filter((t) => mine.some((s) => sameSong(s, t) ||
    (!!s.cover_url && s.cover_url === t.cover_url && norm(s.artist_name) === norm(t.artist))));
};
// Si falla la lectura, el correo sale igualmente, sin tarjetas.
async function loadCatalog(db) {
  try {
    const [subs, tracks] = await Promise.all([
      db.entities.Submission.filter({ status: 'approved' }, '-created_date', 1000),
      db.entities.Track.list('-created_date', 1000),
    ]);
    return { subs: asList(subs), tracks: asList(tracks) };
  } catch (e) {
    console.error('loadCatalog:', e?.message);
    return { subs: [], tracks: [] };
  }
}
const cover = (t, size) => /^https:\/\//.test(t.cover_url || '')
  ? `<img src="${esc(t.cover_url)}" width="${size}" alt="Carátula de ${esc(t.title)}" style="display:block;width:100%;max-width:${size}px;height:auto;margin:auto;border:0;border-radius:14px">`
  : '';
const shareLink = (t) => t.id
  ? `<a href="${CARD_URL}${encodeURIComponent(t.id)}" style="display:inline-block;margin-top:10px;padding:10px 20px;background:#ff4d8d;border-radius:999px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none">Compartir mi tarjeta</a>`
  : '';
const songCard = (t) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" width="100%" bgcolor="#1a1040" ` +
  `style="max-width:360px;margin:22px auto;background:#1a1040;border-radius:24px;text-align:center">` +
  `<tr><td style="padding:18px 20px 14px;color:#b9a4ff;font-size:13px;font-weight:bold;letter-spacing:1px">VOTA MI CANCIÓN</td></tr>` +
  `<tr><td style="padding:0 20px">${cover(t, 320)}</td></tr>` +
  `<tr><td style="padding:16px 20px 0;color:#ffffff;font-size:22px;font-weight:bold;line-height:1.3">${esc(t.title)}</td></tr>` +
  `<tr><td style="padding:4px 20px 0;color:#d8d8e8;font-size:16px">${esc(t.artist)}</td></tr>` +
  `<tr><td style="padding:4px 20px 0">${shareLink(t)}</td></tr>` +
  `<tr><td style="padding:16px 20px 20px;color:#b9a4ff;font-size:13px;font-weight:bold">SONORIA FM · sonoriafm.com</td></tr></table>`;
const songRow = (t) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" width="100%" bgcolor="#1a1040" ` +
  `style="max-width:480px;margin:10px auto;background:#1a1040;border-radius:18px"><tr>` +
  `<td width="96" valign="middle" style="width:96px;padding:12px 0 12px 12px">${cover(t, 96)}</td>` +
  `<td valign="middle" style="padding:12px 14px;text-align:left">` +
  `<div style="color:#ffffff;font-size:17px;font-weight:bold;line-height:1.3">${esc(t.title)}</div>` +
  `<div style="color:#d8d8e8;font-size:14px">${esc(t.artist)}</div>${shareLink(t)}</td></tr></table>`;
const songCards = (songs) => {
  const list = songs.slice(0, 30);
  if (!list.length) return '';
  const one = list.length === 1;
  return `<p style="margin:26px 0 0;text-align:center;font-size:17px;font-weight:bold;color:#8b33ff">${one ? 'Tu tarjeta de canción' : 'Tus tarjetas de canciones'}</p>` +
    `<p style="margin:4px 0 0;text-align:center;font-size:14px;color:#6b7280">${one ? 'Compártela y pide votos.' : 'Compártelas y pide votos.'}</p>` +
    (one ? songCard(list[0]) : list.map(songRow).join(''));
};

// Recordatorio a quien dejó un envío a medias (subió la canción pero no terminó el registro).
// Uno solo por correo. El formulario es anónimo, así que hay límites contra abusos.
const SITE = 'https://sonoriafm.com';
const TEST_TO = 'oldestmanmusic@gmail.com';
const MIN_AGE_MS = 24 * 3600 * 1000;
const MAX_AGE_MS = 14 * 24 * 3600 * 1000;
const MAX_PER_RUN = 5;
const FILES_PREFIX = 'https://base44.app/api/apps/6ace0c27732bbb0f4d7504e1/files/';
const MAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;

const mailOf = (s) => String(s ?? '').trim().toLowerCase();
const dateMs = (s) => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s || '') ? s : `${s}Z`);
// El título lo escribe un anónimo: sin enlaces y recortado.
const safeTitle = (s) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return !t || /(https?:|www\.|\.[a-z]{2,}(\/|\b))/i.test(t) ? '' : t.slice(0, 60);
};

function buildEmail(item, hasAccount, songs) {
  const title = safeTitle(item.song_title);
  const song = title ? `<b>"${esc(title)}"</b>` : 'tu canción';
  const path = hasAccount ? 'login' : 'register';
  const step = hasAccount
    ? 'Solo falta iniciar sesión (si tu cuenta está sin confirmar, hazlo con el código que se envía por correo).'
    : 'Es muy rápido: crea tu cuenta gratis con este mismo correo y confírmala con el código que recibirás.';
  return {
    subject: title ? `Tu canción "${title}" está a un paso de llegar a SONORIA FM` : 'Tu canción está a un paso de llegar a SONORIA FM',
    html:
      `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#14141f;line-height:1.7">` +
      `<h2 style="color:#8b33ff">Hola.</h2>` +
      `<p>Vimos que rellenaste el envío de ${song} en SONORIA FM, pero se quedó a falta del último paso y todavía no nos ha llegado para escucharla.</p>` +
      `<p>${step} Tu canción está guardada y nos llegará automáticamente, sin volver a rellenar nada.</p>` +
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:22px auto"><tr><td bgcolor="#ff4d8d" style="background:#ff4d8d;border-radius:999px;text-align:center"><a href="${SITE}/${path}?returnTo=/envia-tu-cancion" style="display:inline-block;padding:14px 30px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Completar mi envío</a></td></tr></table>` +
      `<p>Si no te llega el código, mira en la carpeta de spam o respóndenos y lo vemos.</p>` +
      songCards(songs) +
      appButton() +
      `<p style="font-size:12px;color:#6b7280">SONORIA FM · Recibes este correo una sola vez porque se rellenó un envío de canción con tu dirección. Si no fuiste tú, ignóralo.</p></div>`,
  };
}

// Admin (lo ejecuta el workflow diario). Opciones: { dryRun: true } o { test: true } (solo al correo de pruebas).
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const svc = base44.asServiceRole;

    if (body.test) {
      await sendGmail(svc, { to: TEST_TO, ...buildEmail({ song_title: 'Canción de prueba' }, false, []) });
      return Response.json({ ok: true, test: true });
    }

    const pending = asList(await svc.entities.PendingSubmission.filter({}, '-created_date', 500));
    const reminded = new Set(pending.filter((p) => p.reminder_sent_at).map((p) => mailOf(p.email)));
    const catalog = await loadCatalog(svc);
    const now = Date.now();
    const result = { candidates: 0, sent: 0, errors: 0 };

    for (const p of pending) {
      if (result.candidates >= MAX_PER_RUN) break;
      const email = mailOf(p.email);
      const age = now - dateMs(p.created_date);
      if (p.reminder_sent_at || reminded.has(email)) continue;
      if (!MAIL_RE.test(email) || email.endsWith('@example.com')) continue;
      if (!(age >= MIN_AGE_MS && age <= MAX_AGE_MS)) continue;
      if (!p.confirmed || !p.terms_accepted || !String(p.audio_link || '').startsWith(FILES_PREFIX)) continue;
      const subs = asList(await svc.entities.Submission.filter({ email: { $in: [email, String(p.email).trim()] } }, '-created_date', 200));
      if (subs.some((s) => norm(s.song_title) === norm(p.song_title))) continue;
      reminded.add(email);
      result.candidates++;
      if (body.dryRun) continue;
      const accounts = asList(await svc.entities.User.filter({ email }, '-created_date', 1));
      // Se marca antes de enviar para que nunca salga dos veces.
      await svc.entities.PendingSubmission.update(p.id, { reminder_sent_at: new Date().toISOString() });
      try {
        await sendGmail(svc, { to: email, ...buildEmail(p, accounts.length > 0, songsFor(email, catalog.subs, catalog.tracks)) });
        result.sent++;
      } catch (e) {
        result.errors++;
        console.error('remindPendingSubmissions:', e?.message);
        await svc.entities.PendingSubmission.update(p.id, { reminder_sent_at: '' });
      }
    }
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
