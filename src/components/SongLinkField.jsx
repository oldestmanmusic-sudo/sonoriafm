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
export async function resolveSongLink(url) {
  const res = await base44.functions.invoke('resolveSongLink', { url });
  const data = res?.data ?? res;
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
      const data = await resolveSongLink(url);
      const probe = await probeAudio(data.audio_url);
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
          placeholder="https://suno.com/s/…"
        />
        <Button type="button" variant="outline" className="shrink-0 rounded-full" onClick={check} disabled={state === 'checking'}>
          {state === 'checking' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {state === 'checking' ? 'Leyendo…' : 'Comprobar'}
        </Button>
      </div>
      {!compact && state !== 'ok' && (
        <p className="text-xs text-muted-foreground">
          En Suno: abre tu canción → <strong>Compartir</strong> → <strong>Copiar enlace</strong>. La canción tiene que ser pública.
          Leemos de ahí el audio y la portada: no tienes que subir archivos.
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
            <audio controls preload="none" src={value.audio_url} className="mt-2 w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
