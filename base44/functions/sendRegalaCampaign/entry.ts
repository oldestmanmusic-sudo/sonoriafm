import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const EXCLUDE = new Set(['victormovil77@gmail.com', 'oldestmanmusic@gmail.com']); // segunda cuenta del propietario
const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin);
};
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


const RECIPIENTS = [["davidlopezluna94@gmail.com", "Bushido MX"], ["inca3estanc@gmail.com", ""], ["fermin.gp@gmail.com", "MindGP"], ["lambeacabanasvanesa@gmail.com", "Vanesa"], ["ciberkaco@gmail.com", "charlymar"], ["menogonza023@gmail.com", "Marsanrocka"], ["rcrd.oliveros91@gmail.com", ""], ["caparosbautistaj@gmail.com", "Jose"], ["compositorisidroperez@gmail.com", "Isidro Díaz"], ["ryanmurdoch07@gmail.com", "Ryan Murdoch"], ["antonio.fabracosta@gmail.com", ""], ["lewwis.diaz.diaz@gmail.com", ""], ["realknightprincess@gmail.com", "Knight Princess"], ["dancruz2808cd@gmail.com", "P.D.D.A"], ["latundraofficial@gmail.com", "La Tundra"], ["luthiendevalinor@gmail.com", "Yolanda"], ["bokeron2024@gmail.com", "Malagueño"], ["clashcyberkie@gmail.com", "Soul Nomad"], ["saumurville@gmail.com", ""], ["cijuelanet@gmail.com", ""], ["neuralmusic.pro@gmail.com", "neuralmusicpro"], ["gonzalof@gmail.com", "Gonzalo"], ["aviloar1970@gmail.com", ""], ["carlosmoreyraquincho@gmail.com", "Alucard"], ["asesoriazynest@gmail.com", ""], ["jmblowell@gmail.com", "Han Jaeyul"], ["juanmalv97@gmail.com", "Los Lohim"], ["conchaolid@gmail.com", "Concha Olid"], ["marketglow7@gmail.com", "INERT.IA"], ["jairolozano990@gmail.com", "Jairo"], ["oscarkorg@gmail.com", "Oscar"], ["alejandromoya105@gmail.com", "Alejandro Moya"], ["charcasfondo@gmail.com", "Martin"], ["gocesound@gmail.com", "Goce Sound"], ["lucioarmadillo@gmail.com", "synapse sounds"], ["cosorte@gmail.com", "Luis Manuel"], ["jadezsuno@gmail.com", "Jav Van Dez"], ["ohugorey1993@gmail.com", "Hugo"], ["ginmaz@yahoo.es", "Eri"], ["ricalderon8497@gmail.com", "Viejo Calde"], ["marselrovalia@gmail.com", "Marsel Roval"], ["diegoedifp@gmail.com", "Diego"], ["carmanuel0812@gmail.com", "Qbansoul"], ["luhercalrey@gmail.com", "LUICARE"], ["diegoymarina@outlook.es", "Marina DO"], ["dreamchip@hotmail.com", ""], ["jose_numerodos@hotmail.com", "Jae Kapros"], ["rominacarrasco9@gmail.com", "Romina"], ["contacto@acaciaconsultora.com", ""], ["criscarmona@gmail.com", ""], ["negroangel74@gmail.com", ""], ["nparadinas@gmail.com", ""], ["ryanjobs26@gmail.com", ""], ["yolandagomez69@gmail.com", ""], ["marianlanga23@gmail.com", ""], ["nieves.sanjose@gmail.com", ""]];

function buildHtml(name) {
  const hello = name ? `¡Hola, ${esc(name)}!` : '¡Hola!';
  const li = (t) => `<li style="margin-bottom:6px">${t}</li>`;
  return (
    `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#14141f;line-height:1.6">` +
    `<p style="text-align:center;font-size:26px;margin:0">🎄🎁📻</p>` +
    `<h2 style="color:#8b33ff">${hello}</h2>` +
    `<p>En <strong>SONORIA FM</strong> hacemos canciones con inteligencia artificial todos los días. Esta Navidad te ofrecemos algo que no encontrarás en ninguna tienda: <strong>tu propia canción, y además sonando en una radio</strong>.</p>` +
    `<h3 style="color:#c8102e;margin-bottom:4px">🎁 Regala una canción a quien más quieres</h3>` +
    `<p style="margin-top:0">Cuéntanos quién es (tu pareja, tu madre, tu hijo, tu mejor amigo), su nombre y alguna historia vuestra. Te hacemos <strong>una canción personalizada solo para esa persona</strong> y la emitimos en SONORIA FM <strong>el día y a la hora que elijas</strong>, con tu dedicatoria. Imagina su cara al oír su nombre en la radio.</p>` +
    `<ul>${li('Canción personalizada: <strong>19,99 €</strong>')}${li('Canción + emisión en la radio con dedicatoria + tarjeta para compartir: <strong>29,99 €</strong>')}${li('Pídela antes del <strong>20 de diciembre</strong> para Navidad o antes del <strong>3 de enero</strong> para Reyes. La entregamos en <strong>3 días</strong>.')}</ul>` +
    `<h3 style="color:#c8102e;margin-bottom:4px">🔥 Himnos para hogueras, peñas y clubes</h3>` +
    `<p style="margin-top:0">¿Tu hoguera, tu peña o tu club no tiene canción propia? Te hacemos <strong>vuestro himno</strong> a medida, con vuestro nombre, vuestros colores y vuestra historia, y lo estrenamos en la radio. Ideal para preparar las Hogueras 2027. <strong>Desde 60 €</strong>, listo en 7 días.</p>` +
    `<h3 style="color:#c8102e;margin-bottom:4px">🏪 Jingles para tu negocio</h3>` +
    `<p style="margin-top:0">Una canción de 30 segundos con el nombre de tu negocio, pegadiza y hecha para ti. <strong>Te enviamos el archivo para que lo uses donde quieras</strong> (Instagram, TikTok, en tu local…) <strong>y además lo emitimos en SONORIA FM.</strong> <strong>49 €</strong>, listo en 3 días.</p>` +
    `<h3 style="color:#c8102e;margin-bottom:4px">🎤 Para artistas</h3>` +
    `<ul style="margin-top:0">${li('<strong>Revisión exprés:</strong> tu canción revisada en menos de 24 horas, con nuestra opinión sobre lo que funciona y lo que puedes mejorar. <strong>4,99 €.</strong>')}${li('<strong>Informe de escuchas:</strong> cuántas veces ha sonado tu canción, cuánta gente la ha escuchado, cuánto tiempo y cuántos votos ha recibido. <strong>9,99 €.</strong>')}</ul>` +
    `<h3 style="color:#c8102e;margin-bottom:4px">🎄 Concurso "Villancico IA 2026"</h3>` +
    `<p style="margin-top:0">¿Te atreves a crear el mejor villancico hecho con IA? Envíanos el tuyo: lo emitiremos en la radio, los oyentes votarán y <strong>el ganador será Artista destacado de la semana</strong> en la portada de SONORIA FM y protagonista de nuestras noticias. Inscripción: <strong>3 €</strong>, hasta el 18 de diciembre. Votación del 19 al 24 y ganador el día de Navidad.</p>` +
    `<p style="text-align:center">▶️ <a href="https://www.youtube.com/shorts/3iSwSp4-Hck" style="color:#8b33ff;font-weight:bold">Mira el vídeo de 20 segundos</a> y compártelo con quien esté buscando un regalo original.</p>` +
    `<p style="margin:26px 0;text-align:center"><a href="https://sonoriafm.com/regala-una-cancion" style="background:#c8102e;color:#fff;padding:14px 28px;border-radius:24px;text-decoration:none;font-weight:bold">Ver todo y pedir mi canción</a></p>` +
    `<p><strong>¿Prefieres hablarlo?</strong> Escríbenos a <a href="mailto:sonoriafm@gmail.com" style="color:#8b33ff">sonoriafm@gmail.com</a> o por WhatsApp al <strong>629 175 497</strong> contándonos qué quieres, y te respondemos enseguida.</p>` +
    appButton() +
    `<p>¡Felices fiestas!<br><strong>Víctor, SONORIA FM</strong><br>La radio de la música hecha con IA · <a href="https://sonoriafm.com" style="color:#8b33ff">sonoriafm.com</a></p>` +
    `<p style="font-size:12px;color:#6b7280">Recibes este correo porque tienes cuenta o estás suscrito en SONORIA FM. Si prefieres no recibir más avisos como este, responde con la palabra BAJA.</p></div>`
  );
}

// Admin: envío de la campaña "Regala una canción" (un correo personalizado a cada destinatario).
// { dry_run } devuelve la lista. { test_to } envía una muestra. { skip: [correos] } evita repetir.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const svc = base44.asServiceRole;
    const body = await req.json().catch(() => ({}));
    if (body.dry_run) return Response.json({ recipients: RECIPIENTS.map(([email, name]) => ({ email, name })) });
    const subject = '🎄 Esta Navidad, regala una canción que suene en la radio';
    if (body.test_to) {
      await sendGmail(svc, { to: String(body.test_to), subject, html: buildHtml(body.test_name || 'Víctor') });
      return Response.json({ test_sent: true });
    }
    const skip = new Set((body.skip || []).map((e) => String(e).toLowerCase()));
    const sentTo = []; const failed = []; const started = Date.now();
    for (const [email, name] of RECIPIENTS) {
      if (skip.has(email)) continue;
      if (Date.now() - started > 45000) { failed.push(`${email}: sin tiempo`); continue; }
      try { await sendGmail(svc, { to: email, subject, html: buildHtml(name) }); sentTo.push(email); }
      catch (e) { failed.push(`${email}: ${String(e.message).slice(0, 120)}`); }
      await new Promise((r) => setTimeout(r, 700));
    }
    return Response.json({ total: RECIPIENTS.length, sent: sentTo.length, sentTo, failed });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
