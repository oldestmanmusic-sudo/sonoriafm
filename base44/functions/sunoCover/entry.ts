// Portada real de una canción de Suno. Si el artista ha subido su propia carátula, su
// dirección no se puede deducir del identificador de la canción: hay que leerla de la
// página pública (etiqueta og:image). La web no puede hacerlo desde el navegador (CORS).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function(req) {
  try {
    const { clip_id } = await req.json().catch(() => ({}));
    if (typeof clip_id !== 'string' || !UUID.test(clip_id)) {
      return Response.json({ cover_url: '' }, { status: 400 });
    }
    const res = await fetch(`https://suno.com/song/${clip_id.toLowerCase()}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SonoriaFM/1.0; +https://sonoriafm.com)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return Response.json({ cover_url: '', status: res.status });
    const html = await res.text();
    const tag = (html.match(/<meta[^>]+property="og:image"[^>]*>/i) || [])[0] || '';
    const url = (tag.match(/content="([^"]+)"/i) || [])[1] || '';
    const ok = /^https:\/\/cdn[0-9]*\.suno\.ai\/[\w\-./]+\.(jpe?g|png|webp)$/i.test(url);
    return Response.json({ cover_url: ok ? url : '' });
  } catch (error) {
    console.error('sunoCover', error?.message);
    return Response.json({ cover_url: '' });
  }
}
