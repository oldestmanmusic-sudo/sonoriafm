import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Vigilante de votos. SOLO ADMINISTRADORES (la tarea programada corre como administrador).
// Lee los votos de la semana, busca patrones raros y manda un correo a Víctor. NO anula nada.
//   { mode: 'daily' }  -> solo envía si hay avisos de gravedad media o alta (por defecto)
//   { mode: 'weekly' } -> envía siempre el informe completo (antes del cierre del lunes)
//   { dryRun: true }   -> no envía; devuelve el análisis (para pruebas)
// Solo usa lo que ya se guarda: código de dispositivo, cuenta y resumen cifrado de la conexión
// (distinto cada día). No hay IPs ni se pueden enlazar conexiones de días distintos.

const ADMIN_EMAIL = 'oldestmanmusic@gmail.com';
const APP_URL = 'https://sonoriafm.com/app';

const T = {
  SAME_NET_TRACK_DEVICES: 3, // dispositivos distintos, misma conexión, misma canción, mismo día
  SAME_NET_DAY_VOTES: 10, // votos desde una conexión en un día
  ROTATION_WINDOW_MS: 5 * 60_000, // ventana para contar cambios de conexión de un dispositivo
  ROTATION_MEDIUM: 3, // conexiones distintas en la ventana
  ROTATION_HIGH: 5,
  BURST_WINDOW_MS: 120_000,
  BURST_VOTES: 8, // votos de la misma persona en 2 minutos
  ARTIST_TRACKS: 4, // canciones de un mismo artista votadas por la misma persona
  ARTIST_PEOPLE: 3, // personas distintas haciéndolo
  ANON_SHARE: 0.85, // proporción de votos sin cuenta
  ANON_MIN_VOTES: 8,
  NEW_ACCOUNT_MS: 48 * 3600_000,
  NEW_ACCOUNT_VOTES: 5,
  QUICK_VOTE_MS: 10 * 60_000, // primer voto a menos de 10 min de crear la cuenta
  SESSION_GAP_MS: 10 * 60_000, // pausa que separa dos tandas de votos de una persona
  RELAY_MIN_TRACKS: 3, // canciones por tanda para contar en un relevo
  RELAY_GAP_MS: 5 * 60_000, // máximo entre que acaba uno y empieza el siguiente
  RELAY_SIMILAR: 0.4, // parecido entre las canciones de dos tandas seguidas
  RELAY_MIN_PEOPLE: 3,
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toList = (r) => (Array.isArray(r) ? r : (r?.items ?? []));
const ms = (s) => {
  const t = String(s || '');
  if (!t) return 0;
  const v = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`);
  return Number.isFinite(v) ? v : 0;
};
const short = (id) => String(id || '').replace(/^anon:/, '').slice(0, 6);
const hhmm = (t) =>
  new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date(t));

const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  return btoa(bin);
};
async function sendGmail(base44, { to, subject, html }) {
  const { accessToken } = await base44.asServiceRole.connectors.getConnection('gmail');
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

const groupBy = (arr, keyFn) => {
  const m = new Map();
  for (const x of arr) {
    const k = keyFn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};

/** Análisis puro (se puede probar sin base de datos). */
function analyze({ votes, tracks, users, adminIds = [] }) {
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const tname = (id) => {
    const t = trackById.get(id);
    return t ? `«${t.title}» (${t.artist})` : `canción ${short(id)}`;
  };

  const V = votes
    .map((v) => ({ ...v, t: ms(v.created_date), isAnon: v.anon === true || String(v.user_id).startsWith('anon:') }))
    .sort((a, b) => a.t - b.t);

  // Un dispositivo que luego inicia sesión queda ligado a esa cuenta.
  const didToUser = new Map();
  for (const v of V) if (!v.isAnon && v.did) didToUser.set(v.did, v.user_id);
  const personOf = (v) => (v.isAnon ? (didToUser.get(v.did) || `dev:${v.did}`) : v.user_id);
  const label = (p) => {
    if (String(p).startsWith('dev:')) return `dispositivo anónimo ${short(p.slice(4))}…`;
    const u = userById.get(p);
    return u ? `cuenta ${u.full_name || u.email || short(p)}` : `cuenta ${short(p)}…`;
  };

  const alerts = []; // { sev: 3 alta | 2 media | 1 baja, title, detail }
  const add = (sev, title, detail) => alerts.push({ sev, title, detail });

  // 1) Un dispositivo que cambia de conexión muy rápido (VPN, proxy o intento de saltarse el tope)
  for (const [did, list] of groupBy(V.filter((v) => v.isAnon && v.net), (v) => v.did)) {
    let best = { n: 0, from: 0, to: 0, votes: 0 };
    for (let i = 0; i < list.length; i++) {
      const nets = new Set();
      let j = i;
      while (j < list.length && list[j].t - list[i].t <= T.ROTATION_WINDOW_MS) { nets.add(`${list[j].day}|${list[j].net}`); j++; }
      if (nets.size > best.n) best = { n: nets.size, from: list[i].t, to: list[j - 1].t, votes: j - i };
    }
    if (best.n >= T.ROTATION_MEDIUM) {
      add(best.n >= T.ROTATION_HIGH ? 3 : 2, 'Un dispositivo cambia de conexión a gran velocidad',
        `${label(personOf(list[0]))}: ${best.votes} votos en ${Math.max(1, Math.round((best.to - best.from) / 1000))} s desde ${best.n} conexiones distintas (${hhmm(best.from)}). ` +
        'Apunta a una VPN o proxy rotatorio, o a un intento de saltarse el tope por conexión.');
    }
  }

  // 2) Varios dispositivos desde la misma conexión votando la misma canción el mismo día
  for (const [, list] of groupBy(V.filter((v) => v.isAnon && v.net), (v) => `${v.day}|${v.net}|${v.track_id}`)) {
    const devs = new Set(list.map((v) => v.did));
    if (devs.size >= T.SAME_NET_TRACK_DEVICES) {
      add(2, 'Varios dispositivos de la misma conexión votan la misma canción',
        `${devs.size} dispositivos distintos, misma conexión, ${tname(list[0].track_id)}, día ${list[0].day} (de ${hhmm(list[0].t)} a ${hhmm(list[list.length - 1].t)}). ` +
        'Puede ser una casa u oficina, o alguien que borra los datos del navegador.');
    }
  }
  for (const [, list] of groupBy(V.filter((v) => v.isAnon && v.net), (v) => `${v.day}|${v.net}`)) {
    if (list.length >= T.SAME_NET_DAY_VOTES) {
      add(2, 'Muchos votos desde una misma conexión en un día',
        `${list.length} votos anónimos desde una conexión el ${list[0].day}, con ${new Set(list.map((v) => v.did)).size} dispositivos.`);
    }
  }

  // 3) Ráfagas: muchos votos de la misma persona en 2 minutos
  for (const [p, list] of groupBy(V, personOf)) {
    let best = { n: 0, from: 0 };
    for (let i = 0; i < list.length; i++) {
      let j = i;
      while (j < list.length && list[j].t - list[i].t <= T.BURST_WINDOW_MS) j++;
      if (j - i > best.n) best = { n: j - i, from: list[i].t };
    }
    if (best.n >= T.BURST_VOTES) {
      add(1, 'Ráfaga de votos', `${label(p)}: ${best.n} votos en 2 minutos (${hhmm(best.from)}). Un oyente real puede votar rápido; mira si coincide con otras alertas.`);
    }
  }

  // 4) Una persona vota casi todo el catálogo de un artista; varias personas lo hacen
  const tracksByArtist = groupBy(tracks, (t) => t.artist);
  for (const [artist, ts] of tracksByArtist) {
    if (ts.length < T.ARTIST_TRACKS) continue;
    const ids = new Set(ts.map((t) => t.id));
    const people = [];
    for (const [p, list] of groupBy(V.filter((v) => ids.has(v.track_id)), personOf)) {
      const n = new Set(list.map((v) => v.track_id)).size;
      if (n >= T.ARTIST_TRACKS) people.push({ p, n });
    }
    if (people.length >= T.ARTIST_PEOPLE) {
      add(2, `Varias personas votan casi todo el catálogo de ${artist}`,
        `${people.length} votantes (${people.map((x) => `${label(x.p)}: ${x.n} canciones`).join('; ')}). ` +
        'Puede ser el propio artista o su equipo votando con varios accesos.');
    }
  }

  // 5) Doble voto: la misma persona (cuenta + sus dispositivos) vota dos veces la misma canción
  for (const [, list] of groupBy(V, (v) => `${personOf(v)}|${v.track_id}`)) {
    if (list.length > 1) {
      add(3, 'Doble voto de la misma persona',
        `${label(personOf(list[0]))} votó ${list.length} veces ${tname(list[0].track_id)} (${list.map((v) => hhmm(v.t)).join(' y ')}).`);
    }
  }

  // 6) Canciones con casi todos los votos sin cuenta
  const byTrack = groupBy(V, (v) => v.track_id);
  for (const [tid, list] of byTrack) {
    const anon = list.filter((v) => v.isAnon).length;
    if (list.length >= T.ANON_MIN_VOTES && anon / list.length >= T.ANON_SHARE) {
      add(2, 'Casi todos los votos de la canción son anónimos',
        `${tname(tid)}: ${anon} de ${list.length} votos sin cuenta (${Math.round((100 * anon) / list.length)} %).`);
    }
  }

  // 7) Votos de administradores y de cuentas nuevas
  const adminSet = new Set(adminIds);
  const adminVotes = V.filter((v) => !v.isAnon && adminSet.has(v.user_id));
  if (adminVotes.length) add(1, 'Votos de cuentas de administración', `${adminVotes.length} voto(s) de cuentas de administración. Conviene excluirlos del TOP.`);
  const now = Date.now();
  for (const [p, list] of groupBy(V.filter((v) => !v.isAnon), (v) => v.user_id)) {
    const u = userById.get(p);
    if (u && now - ms(u.created_date) < T.NEW_ACCOUNT_MS && list.length >= T.NEW_ACCOUNT_VOTES) {
      add(2, 'Cuenta recién creada con muchos votos', `${label(p)}: ${list.length} votos y la cuenta tiene menos de 48 horas.`);
    }
  }

  // 8) Varias cuentas usadas desde el mismo dispositivo
  for (const [did, list] of groupBy(V.filter((v) => !v.isAnon && v.did), (v) => v.did)) {
    const accs = [...new Set(list.map((v) => v.user_id))];
    if (accs.length >= 2) {
      add(2, 'Varias cuentas votan desde el mismo dispositivo',
        `${accs.map((u) => label(u)).join(', ')} han votado desde el mismo dispositivo (${short(did)}…), ${list.length} votos en total. ` +
        'Puede ser un móvil compartido en casa, o una misma persona con varias cuentas.');
    }
  }

  // 9) Cuentas que votan en cuanto se crean
  const quick = [];
  for (const [p, list] of groupBy(V.filter((v) => !v.isAnon), (v) => v.user_id)) {
    const u = userById.get(p);
    const created = u ? ms(u.created_date) : 0;
    if (created && list[0].t - created >= 0 && list[0].t - created <= T.QUICK_VOTE_MS) quick.push({ p, n: list.length, mins: Math.max(1, Math.round((list[0].t - created) / 60_000)) });
  }
  if (quick.length) {
    add(quick.length >= 2 ? 2 : 1, 'Cuentas que votan nada más crearse',
      `${quick.map((x) => `${label(x.p)} (${x.n} votos, el primero a los ${x.mins} min de registrarse)`).join('; ')}. ` +
      'Normal si alguien se registra para votar; raro si se repite muchas veces.');
  }

  // 10) Relevos: varias personas votan casi las mismas canciones una detrás de otra, sin solaparse
  const sessions = [];
  for (const [p, list] of groupBy(V, personOf)) {
    let cur = null;
    for (const v of list) {
      if (cur && v.t - cur.to <= T.SESSION_GAP_MS) { cur.to = v.t; cur.tracks.add(v.track_id); }
      else { cur = { p, from: v.t, to: v.t, tracks: new Set([v.track_id]) }; sessions.push(cur); }
    }
  }
  const big = sessions.filter((s) => s.tracks.size >= T.RELAY_MIN_TRACKS).sort((a, b) => a.from - b.from);
  const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); };
  let chain = [];
  const flush = () => {
    if (chain.length >= T.RELAY_MIN_PEOPLE) {
      const common = [...chain[0].tracks].filter((t) => chain.filter((s) => s.tracks.has(t)).length >= Math.ceil(chain.length / 2));
      add(2, 'Votos en relevo: varias personas, mismas canciones, una detrás de otra',
        `${chain.length} votantes entre ${hhmm(chain[0].from)} y ${hhmm(chain[chain.length - 1].to)}: ${chain.map((s) => `${label(s.p)} (${s.tracks.size})`).join(' → ')}. ` +
        `Canciones repetidas: ${common.map(tname).join(', ')}. ` +
        'Cuando nadie vota a la vez y cada uno empieza justo al acabar el anterior, suele ser una misma persona cambiando de cuenta o de navegador.');
    }
  };
  for (const s of big) {
    const last = chain[chain.length - 1];
    if (last && s.p !== last.p && s.from >= last.to && s.from - last.to <= T.RELAY_GAP_MS && jac(s.tracks, last.tracks) >= T.RELAY_SIMILAR) chain.push(s);
    else { flush(); chain = [s]; }
  }
  flush();

  alerts.sort((a, b) => b.sev - a.sev);

  // Clasificación: con todos los votos y solo con votos de cuentas
  const rank = (filterFn) =>
    [...groupBy(V.filter(filterFn), (v) => v.track_id)]
      .map(([tid, l]) => ({ tid, n: l.length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .map((r) => ({ title: tname(r.tid), votes: r.n }));
  const anonCount = V.filter((v) => v.isAnon).length;

  return {
    totals: { votes: V.length, anon: anonCount, accounts: V.length - anonCount },
    rankAll: rank(() => true),
    rankAccounts: rank((v) => !v.isAnon),
    alerts,
  };
}

const SEV = { 3: ['Alta', '#c0392b'], 2: ['Media', '#d68910'], 1: ['Baja', '#7f8c8d'] };

function buildHtml(a, mode) {
  const rankTable = (rows) =>
    `<table style="border-collapse:collapse;width:100%">${rows
      .map((r, i) => `<tr><td style="padding:4px 8px;width:24px">${i + 1}.</td><td style="padding:4px 8px">${esc(r.title)}</td><td style="padding:4px 8px;text-align:right"><strong>${r.votes}</strong></td></tr>`)
      .join('') || '<tr><td style="padding:4px 8px;color:#666">Sin votos</td></tr>'}</table>`;
  const alertHtml = a.alerts.length
    ? a.alerts
        .map((x) => {
          const [name, color] = SEV[x.sev];
          return `<div style="border-left:4px solid ${color};padding:6px 10px;margin:10px 0;background:#faf7ff">` +
            `<strong style="color:${color}">${name}</strong> · <strong>${esc(x.title)}</strong><br><span style="font-size:14px">${esc(x.detail)}</span></div>`;
        })
        .join('')
    : '<p>No he detectado patrones raros. 👍</p>';
  const button =
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:22px auto 8px"><tr><td bgcolor="#8b33ff" style="background:#8b33ff;border-radius:999px;text-align:center">` +
    `<a href="${APP_URL}" style="display:inline-block;padding:14px 30px;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Descargar la app</a></td></tr></table>` +
    `<p style="margin:0 0 22px;text-align:center;font-size:13px;color:#6b7280">La app de SONORIA FM es gratis.</p>`;
  return (
    `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#14141f">` +
    `<h2 style="color:#8b33ff">${mode === 'weekly' ? 'Revisión de votos antes del cierre' : 'Aviso de votos sospechosos'}</h2>` +
    `<p>Votos de esta semana: <strong>${a.totals.votes}</strong> (${a.totals.accounts} con cuenta, ${a.totals.anon} sin cuenta).</p>` +
    `<h3>Avisos (${a.alerts.length})</h3>${alertHtml}` +
    `<h3>TOP con todos los votos</h3>${rankTable(a.rankAll)}` +
    `<h3>TOP solo con votos de cuentas</h3>${rankTable(a.rankAccounts)}` +
    `<p style="color:#666;font-size:13px">Son indicios, no pruebas: una familia, un instituto o una red móvil comparten conexión. ` +
    `No se ha anulado ningún voto; decides tú antes del cierre del lunes a las 00:00. ` +
    `No se guardan IPs: la conexión es un resumen cifrado que cambia cada día.</p>` +
    button +
    `</div>`
  );
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const me = await base44.auth.me().catch(() => null);
    if (!me || me.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const mode = body?.mode === 'weekly' ? 'weekly' : 'daily';

    const db = base44.asServiceRole.entities;
    const votes = [];
    for (let page = 0; page < 20; page++) {
      const items = toList(await db.TrackLike.filter({}, '-created_date', 1000, page * 1000));
      votes.push(...items);
      if (items.length < 1000) break;
    }
    const tracks = toList(await db.Track.filter({}, '-created_date', 1000));
    let users = [];
    try { users = toList(await db.User.list('-created_date', 500)); } catch (_) { /* sin lista de usuarios: se avisa con identificadores */ }
    const adminIds = users.filter((u) => u.role === 'admin').map((u) => u.id);

    const result = analyze({ votes, tracks, users, adminIds });
    if (body?.dryRun) return Response.json(result);

    const serious = result.alerts.some((x) => x.sev >= 2);
    if (mode === 'daily' && !serious) return Response.json({ sent: false, reason: 'sin avisos relevantes', alerts: result.alerts.length });

    const subject = mode === 'weekly'
      ? `Revisión de votos antes del cierre (${result.alerts.length} avisos)`
      : `Votos sospechosos en SONORIA FM (${result.alerts.filter((x) => x.sev >= 2).length} avisos)`;
    await sendGmail(base44, { to: ADMIN_EMAIL, subject, html: buildHtml(result, mode) });
    return Response.json({ sent: true, alerts: result.alerts.length });
  } catch (error) {
    console.error('voteWatch falló:', error?.message);
    return Response.json({ error: error?.message || 'Error' }, { status: 500 });
  }
}
