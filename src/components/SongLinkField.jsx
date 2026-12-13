import { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Link2, CheckCircle2, AlertCircle } from 'lucide-react';

// Lee el enlace de la canción (Suno, Udio u otra web) en el servidor y
// comprueba en el navegador que el audio suena. Devuelve con onChange:
//   { platform, page_url, audio_url, cover_url, title, duration } o null.
// Nada se sube a la web: no se gasta almacenamiento ni créditos.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|oga|aac|flac)(\?|#|$)/i;

const cleanUrl = (input) => {
  let raw = String(input || '').trim();
  const found = raw.match(/https?:\/\/[^\s<>"']+/i); // acepta el texto que copia la app de Suno
  if (found) raw = found[0];
  else if (raw && !/^[a-z]+:/i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
};

const loadsImage = (src) => new Promise((resolve) => {
  const img = new Image();
  const t = setTimeout(() => resolve(false), 10000);
  img.onload = () => { clearTimeout(t); resolve(img.naturalWidth > 0); };
  img.onerror = () => { clearTimeout(t); resolve(false); };
  img.src = src;
});

// Primero se intenta en el navegador (gratis, sin servidor): enlaces de canción
// de Suno (suno.com/song/…) y enlaces directos a un audio. Solo el resto
// (enlaces cortos, Udio…) se lee en el servidor.
export async function resolveSongLink(input) {
  const u = cleanUrl(input);
  if (!u) throw new Error('Ese enlace no es válido.');
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const isSuno = host === 'suno.com' || host.endsWith('.suno.com') || host === 'suno.ai' || host.endsWith('.suno.ai');
  const id = (UUID.exec(u.pathname) || [])[0];

  if (isSuno && id) {
    const big = `https://cdn2.suno.ai/image_large_${id}.jpeg`;
    const small = `https://cdn2.suno.ai/image_${id}.jpeg`;
    const cover = (await loadsImage(big)) ? big : ((await loadsImage(small)) ? small : '');
    return {
      platform: 'Suno',
      page_url: `https://suno.com/song/${id}`,
      audio_url: `https://d2lwuy8qc234o3.cloudfront.net/1/clip/${id}.m4a`,
      fallback_audio_url: `https://cdn1.suno.ai/${id}.mp3`,
      cover_url: cover,
      title: '',
    };
  }
  if (AUDIO_EXT.test(u.pathname)) {
    const isUdio = host === 'udio.com' || host.endsWith('.udio.com');
    return { platform: isSuno ? 'Suno' : isUdio ? 'Udio' : 'Otra', page_url: u.href, audio_url: u.href, cover_url: '', title: '', direct: true };
  }

  let data;
  try {
    const res = await base44.functions.invoke('resolveSongLink', { url: u.href });
    data = res?.data ?? res;
  } catch (e) {
    data = e?.response?.data && typeof e.response.data === 'object' ? e.response.data : null;
    if (!data?.error) {
      throw new Error(
        isSuno
          ? 'Ahora mismo no podemos leer enlaces cortos de Suno. Abre tu enlace en el navegador y copia la dirección completa que aparece arriba (suno.com/song/…).'
          : 'Ahora mismo solo podemos leer enlaces de canciones de Suno (suno.com/song/…) o enlaces directos a un archivo de audio (.mp3).'
      );
    }
  }
  if (!data || data.error || !data.audio_url) {
    throw new Error(data?.error || 'No hemos podido leer ese enlace.');
  }
  return data;
}

// Carga solo los datos del audio para saber que suena y cuánto dura.
export function probeAudio(src) {
  return new Promise((resolve) => {
    try {
      const a = new Audio();
      a.preload = 'metadata';
      const done = (v) => { clearTimeout(timer); a.removeAttribute('src'); resolve(v); };
      const timer = setTimeout(() => done({ ok: false }), 20000);
      a.onloadedmetadata = () => {
        const s = Math.ceil(a.duration || 0);
        done({ ok: true, duration: Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '' });
      };
      a.onerror = () => done({ ok: false });
      a.src = src;
    } catch {
      resolve({ ok: false });
    }
  });
}

export default function SongLinkField({ value, onChange, id = 'song_link', compact = false }) {
  const [text, setText] = useState(value?.page_url || '');
  const [state, setState] = useState(value ? 'ok' : 'idle'); // idle | checking | ok | error
  const [error, setError] = useState('');
  const lastChecked = useRef(value?.page_url || '');

  useEffect(() => {
    if (!value && state === 'ok') setState('idle');
  }, [value, state]);

  const check = async () => {
    const url = text.trim();
    if (!url) { setError('Pega el enlace de tu canción.'); setState('error'); onChange(null); return; }
    if (state === 'checking') return;
    setState('checking');
    setError('');
    try {
      let data = await resolveSongLink(url);
      let probe = await probeAudio(data.audio_url);
      if (!probe.ok && data.fallback_audio_url) {
        const alt = await probeAudio(data.fallback_audio_url);
        if (alt.ok) { data = { ...data, audio_url: data.fallback_audio_url }; probe = alt; }
      }
      delete data.fallback_audio_url;
      // Si el audio de Suno no carga en este móvil (p. ej. un iPhone antiguo que no
      // reproduce su formato), dejamos seguir: el equipo lo escucha antes de aprobar.
      if (!probe.ok && data.platform === 'Suno' && !data.direct) {
        lastChecked.current = url;
        onChange({ ...data, duration: '', unchecked: true });
        setState('ok');
        return;
      }
      if (!probe.ok) {
        throw new Error('Hemos encontrado la canción, pero el audio no se puede reproducir. Comprueba que es pública e inténtalo de nuevo.');
      }
      lastChecked.current = url;
      onChange({ ...data, duration: probe.duration || '' });
      setState('ok');
    } catch (e) {
      onChange(null);
      setError(e?.message || 'No hemos podido leer ese enlace.');
      setState('error');
    }
  };

  return (
    <div className="space-y-2">
      {!compact && (
        <Label htmlFor={id}>
          Enlace de tu canción en Suno, Udio u otra plataforma de IA <span className="text-primary">*</span>
        </Label>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          type="url"
          inputMode="url"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (state === 'ok' && e.target.value.trim() !== lastChecked.current) { setState('idle'); onChange(null); }
          }}
          onBlur={() => { if (text.trim() && text.trim() !== lastChecked.current && state !== 'checking') check(); }}
          placeholder="https://suno.com/song/…"
        />
        <Button type="button" variant="outline" className="shrink-0 rounded-full" onClick={check} disabled={state === 'checking'}>
          {state === 'checking' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {state === 'checking' ? 'Leyendo…' : 'Comprobar'}
        </Button>
      </div>
      {!compact && state !== 'ok' && (
        <p className="text-xs text-muted-foreground">
          En Suno: abre tu canción (tiene que ser pública) y copia la dirección completa, la que empieza por{' '}
          <strong>suno.com/song/…</strong>. Si «Compartir» te da un enlace corto (suno.com/s/…), ábrelo en el navegador y copia la
          dirección que aparece arriba. Leemos de ahí el audio y la portada: no tienes que subir archivos.
        </p>
      )}
      {state === 'error' && (
        <p className="flex items-start gap-1.5 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      )}
      {state === 'ok' && value && (
        <div className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-3">
          {value.cover_url && (
            <img src={value.cover_url} alt="Portada" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <CheckCircle2 className="h-4 w-4" />
              {value.platform === 'Otra' ? 'Audio encontrado' : `Canción de ${value.platform} encontrada`}
              {value.duration && <span className="font-normal text-muted-foreground">· {value.duration}</span>}
            </p>
            {value.title && <p className="truncate text-sm">{value.title}</p>}
            {value.unchecked ? (
              <p className="mt-1 text-xs text-muted-foreground">No hemos podido reproducirla en este dispositivo; la escucharemos al revisarla.</p>
            ) : (
              <audio controls preload="none" src={value.audio_url} className="mt-2 w-full" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
