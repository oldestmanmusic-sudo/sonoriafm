import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Link2, CheckCircle2, AlertCircle } from 'lucide-react';

// Enlace público de la canción en Suno, Udio u otra plataforma de IA.
// Sirve para comprobar que la canción está hecha con IA (y de Suno sacamos la
// portada). El audio para la radio es el MP3 que sube el artista: Suno no deja
// reproducir sus audios fuera de su web.
// onChange recibe { platform, page_url, clip_id, cover_url } o null.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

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

export const sunoClipId = (pageUrl) => {
  const u = cleanUrl(pageUrl);
  if (!u) return '';
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!(host === 'suno.com' || host.endsWith('.suno.com') || host === 'suno.ai')) return '';
  return (UUID.exec(u.pathname) || [])[0] || '';
};

// La carátula propia del artista solo aparece en la página de Suno (la lee el servidor).
const sunoPageCover = async (id) => {
  try {
    const res = await base44.functions.invoke('sunoCover', { clip_id: id });
    return res?.data?.cover_url || '';
  } catch {
    return '';
  }
};

export async function readSongLink(input) {
  const u = cleanUrl(input);
  if (!u) throw new Error('Ese enlace no es válido.');
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const isSuno = host === 'suno.com' || host.endsWith('.suno.com') || host === 'suno.ai' || host.endsWith('.suno.ai');
  const isUdio = host === 'udio.com' || host.endsWith('.udio.com');

  if (isSuno) {
    const id = (UUID.exec(u.pathname) || [])[0];
    if (!id) {
      throw new Error(
        'Ese es un enlace corto de Suno. Ábrelo en el navegador y copia la dirección completa que aparece arriba (suno.com/song/…).'
      );
    }
    const big = `https://cdn2.suno.ai/image_large_${id}.jpeg`;
    const small = `https://cdn2.suno.ai/image_${id}.jpeg`;
    const own = await sunoPageCover(id);
    const cover = own && (await loadsImage(own)) ? own
      : (await loadsImage(big)) ? big : ((await loadsImage(small)) ? small : '');
    return { platform: 'Suno', page_url: `https://suno.com/song/${id}`, clip_id: id, cover_url: cover };
  }
  if (isUdio) {
    if (u.pathname.length < 3) throw new Error('Pega el enlace de la canción, no el de la página principal de Udio.');
    return { platform: 'Udio', page_url: u.href, clip_id: '', cover_url: '' };
  }
  if (!host.includes('.')) throw new Error('Ese enlace no es válido.');
  return { platform: 'Otra', page_url: u.href, clip_id: '', cover_url: '' };
}

export function SunoPlayer({ clipId, className = '' }) {
  if (!clipId) return null;
  return (
    <iframe
      title="Reproductor de Suno"
      src={`https://suno.com/embed/${clipId}`}
      className={`h-[240px] w-full rounded-xl border-0 ${className}`}
      loading="lazy"
      allow="autoplay; encrypted-media"
    />
  );
}

export default function SongLinkField({ value, onChange, id = 'song_link' }) {
  const [text, setText] = useState(value?.page_url || '');
  const [state, setState] = useState(value ? 'ok' : 'idle'); // idle | checking | ok | error
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(value?.page_url || '');

  const check = async () => {
    const url = text.trim();
    if (!url) { setError('Pega el enlace de tu canción.'); setState('error'); onChange(null); return; }
    if (state === 'checking') return;
    setState('checking');
    setError('');
    try {
      const data = await readSongLink(url);
      setChecked(url);
      onChange(data);
      setState('ok');
    } catch (e) {
      onChange(null);
      setError(e?.message || 'No hemos podido leer ese enlace.');
      setState('error');
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        Enlace de tu canción en Suno, Udio u otra plataforma de IA <span className="text-primary">*</span>
      </Label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="url"
          inputMode="url"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (state === 'ok' && e.target.value.trim() !== checked) { setState('idle'); onChange(null); }
          }}
          onBlur={() => { if (text.trim() && text.trim() !== checked && state !== 'checking') check(); }}
          placeholder="https://suno.com/song/…"
        />
        <Button type="button" variant="outline" className="shrink-0 rounded-full" onClick={check} disabled={state === 'checking'}>
          {state === 'checking' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {state === 'checking' ? 'Leyendo…' : 'Comprobar'}
        </Button>
      </div>
      {state !== 'ok' && (
        <p className="text-xs text-muted-foreground">
          Nos sirve para comprobar que la canción está hecha con IA. En Suno: abre tu canción (tiene que ser pública) y copia la
          dirección completa, la que empieza por <strong>suno.com/song/…</strong>. Si «Compartir» te da un enlace corto
          (suno.com/s/…), ábrelo en el navegador y copia la dirección que aparece arriba.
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
          <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {value.platform === 'Otra' ? 'Enlace guardado' : `Canción de ${value.platform} encontrada`}
            {value.cover_url && <span className="font-normal text-muted-foreground">· usaremos su portada</span>}
          </p>
        </div>
      )}
    </div>
  );
}
