// Lee el enlace público de una canción (Suno, Udio u otra web) y devuelve
// la dirección de su audio y de su portada. Así los artistas envían su canción
// con un enlace en vez de subir archivos: no se gasta almacenamiento ni créditos,
// y el enlace demuestra con qué herramienta de IA se creó.
// No usa la base de datos ni integraciones: solo lee la página pública.

const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|oga|aac|flac)(\?|#|$)/i;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const fail = (error: string, status = 400) => Response.json({ error }, { status });

function platformOf(host: string) {
  if (host === 'suno.com' || host.endsWith('.suno.com') || host === 'suno.ai' || host.endsWith('.suno.ai')) return 'Suno';
  if (host === 'udio.com' || host.endsWith('.udio.com')) return 'Udio';
  return 'Otra';
}

// Solo direcciones públicas: nada de localhost, IPs ni nombres internos.
function isPublicHost(host: string) {
  if (!host || !host.includes('.')) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return false;
  return true;
}

function meta(html: string, key: string) {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']+)["']`, 'i').exec(html);
  if (a) return a[1];
  const b = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${k}["']`, 'i').exec(html);
  return b ? b[1] : '';
}

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function firstHttps(list: (string | undefined)[]) {
  for (const v of list) {
    if (!v) continue;
    const s = decodeEntities(v.trim());
    if (/^https:\/\//i.test(s) && !/\/forbidden/i.test(s)) return s;
  }
  return '';
}

export default async function (req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    let raw = String(body?.url ?? '').trim().slice(0, 2000);
    // Acepta el texto que copia la app de Suno ("Escucha... https://suno.com/s/...").
    const found = raw.match(/https?:\/\/[^\s<>"']+/i);
    if (found) raw = found[0];
    else if (raw && !/^[a-z]+:/i.test(raw)) raw = `https://${raw}`;
    if (!raw) return fail('Pega el enlace de tu canción.');

    let url: URL;
    try { url = new URL(raw); } catch { return fail('Ese enlace no es válido.'); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return fail('Ese enlace no es válido.');
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!isPublicHost(host)) return fail('Ese enlace no es válido.');

    // Enlace directo a un archivo de audio.
    if (AUDIO_EXT.test(url.pathname)) {
      return Response.json({ platform: platformOf(host), page_url: url.href, audio_url: url.href, cover_url: '', title: '', direct: true });
    }

    let res: Response;
    try {
      res = await fetch(url.href, {
        redirect: 'follow',
        headers: { 'user-agent': UA, 'accept-language': 'es-ES,es;q=0.9,en;q=0.8', accept: 'text/html,*/*' },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      res = new Response(null, { status: 599 });
    }

    const finalUrl = res.url ? new URL(res.url) : url;
    const finalHost = finalUrl.hostname.toLowerCase().replace(/^www\./, '');
    const platform = platformOf(finalHost) !== 'Otra' ? platformOf(finalHost) : platformOf(host);
    const clipId = (UUID.exec(finalUrl.pathname) || UUID.exec(url.pathname) || [])[0] || '';

    const ctype = res.headers.get('content-type') || '';
    if (res.ok && ctype.startsWith('audio/')) {
      try { await res.body?.cancel(); } catch { /* nada */ }
      return Response.json({ platform, page_url: finalUrl.href, audio_url: finalUrl.href, cover_url: '', title: '', direct: true });
    }

    let html = '';
    if (res.ok) html = (await res.text()).slice(0, 4_000_000);

    // Los datos de la página vienen a veces dentro de JSON escapado.
    const flat = html
      .replace(/\\u0026/g, '&')
      .replace(/\\u002F/gi, '/')
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"');

    const title = decodeEntities(meta(html, 'og:title') || '').replace(/\s*\|\s*(Suno|Udio)\s*$/i, '').slice(0, 200);
    let audio = '';
    let cover = '';

    if (platform === 'Suno') {
      if (clipId) {
        const esc = clipId.replace(/-/g, '\\-');
        const own = new RegExp(`https://[^"'\\s<>]*${esc}[^"'\\s<>]*\\.(?:m4a|mp3)`, 'i').exec(flat);
        if (own) audio = own[0];
      }
      if (!audio) {
        const media = /"media_urls"\s*:\s*\[\s*\{\s*"url"\s*:\s*"(https:[^"]+)"/.exec(flat);
        const au = /"audio_url"\s*:\s*"(https:[^"]+)"/.exec(flat);
        audio = firstHttps([media?.[1], au?.[1]]);
      }
      const big = /"image_large_url"\s*:\s*"(https:[^"]+)"/.exec(flat);
      cover = firstHttps([big?.[1], meta(html, 'og:image'), meta(html, 'twitter:image')]);
      // Si Suno no deja leer la página, usamos sus direcciones habituales.
      if (!audio && clipId) audio = `https://d2lwuy8qc234o3.cloudfront.net/1/clip/${clipId}.m4a`;
      if (!cover && clipId) cover = `https://cdn2.suno.ai/image_large_${clipId}.jpeg`;
    } else {
      if (!res.ok) return fail('No hemos podido abrir ese enlace. Comprueba que la canción es pública y vuelve a copiar el enlace.');
      const songPath = /"song_path"\s*:\s*"(https:[^"]+)"/.exec(flat);
      const au = /"audio_url"\s*:\s*"(https:[^"]+)"/.exec(flat);
      const stream = meta(html, 'twitter:player:stream');
      audio = firstHttps([
        meta(html, 'og:audio:secure_url'),
        meta(html, 'og:audio'),
        songPath?.[1],
        au?.[1],
        AUDIO_EXT.test(stream) ? stream : '',
      ]);
      if (!audio) {
        const any = /https:\/\/[^"'\s<>]+\.(?:mp3|m4a|wav|ogg|aac)(?:\?[^"'\s<>]*)?/i.exec(flat);
        if (any) audio = any[0];
      }
      const img = /"image_path"\s*:\s*"(https:[^"]+)"/.exec(flat);
      cover = firstHttps([meta(html, 'og:image'), meta(html, 'twitter:image'), img?.[1]]);
    }

    if (!audio) {
      return fail('No encontramos el audio en ese enlace. Comprueba que la canción es pública y que el enlace es el de la canción (no el de tu perfil).');
    }

    return Response.json({
      platform,
      page_url: finalUrl.href,
      audio_url: audio,
      cover_url: cover,
      title,
      direct: false,
    });
  } catch (error) {
    return fail(`No se pudo leer el enlace: ${(error as Error).message}`, 500);
  }
}
