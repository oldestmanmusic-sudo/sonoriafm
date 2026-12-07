import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { DEFAULT_COVER } from '@/lib/brand';
import { Image } from '@/components/ui/image';
import { Button } from '@/components/ui/button';
import { Heart, Share2, Loader2, Play, Pause, ImageDown } from 'lucide-react';
import { shareOrDownloadCard } from '@/lib/shareCard';
import BackButton from '@/components/BackButton';
import { useRadio } from '@/lib/radioContext';
import { useTrackLike } from '@/lib/useTrackLike';
import { setShareMeta, setJsonLd, breadcrumbLd, isoDuration, SITE_URL } from '@/lib/seoMeta';
import { isVisibleTrack } from '@/lib/trackStatus';

export default function TrackDetail() {
  const { id } = useParams();
  const [track, setTrack] = useState(null);
  const [artist, setArtist] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const { likes, liked, liking, like } = useTrackLike(track?.id, track?.likes);
  const [copied, setCopied] = useState(false);
  const { onDemandTrack, isPlaying, isLoading, playOnDemand, toggle } = useRadio();
  const isThis = onDemandTrack?.id === id;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const t = await base44.entities.Track.get(id);
        if (!active) return;
        if (!t) { setNotFound(true); return; }
        if (!isVisibleTrack(t)) {
          // Las canciones ocultas solo las puede abrir el administrador.
          const me = await base44.auth.me().catch(() => null);
          if (!active) return;
          if (me?.role !== 'admin') { setNotFound(true); return; }
        }
        setTrack(t);
        // SEO: título y descripción propios de cada canción
        document.title = `«${t.title}» de ${t.artist} · SONORIA FM`;
        setShareMeta({
          title: `«${t.title}» de ${t.artist} · SONORIA FM`,
          description: `Escucha «${t.title}» de ${t.artist} en SONORIA FM, la radio online 24 horas de música creada con IA. Vótala y súbela al TOP 10.`,
          image: t.cover_url,
        });
        // Datos estructurados: canción (MusicRecording) + migas de pan. Sin letras.
        setJsonLd('ld-page', [
          {
            '@context': 'https://schema.org',
            '@type': 'MusicRecording',
            name: t.title,
            url: `${SITE_URL}/cancion/${t.id}`,
            byArtist: { '@type': 'MusicGroup', name: t.artist },
            genre: t.genre || undefined,
            inLanguage: t.language === 'Español' ? 'es' : undefined,
            duration: isoDuration(t.duration),
            image: t.cover_url && /^https:\/\//.test(t.cover_url) ? t.cover_url : undefined,
            datePublished: t.year ? String(t.year) : undefined,
            isPartOf: { '@type': 'RadioStation', name: 'SONORIA FM', url: SITE_URL },
          },
          breadcrumbLd([['Inicio', '/'], ['Artistas', '/artistas'], [t.title, `/cancion/${t.id}`]]),
        ]);
        try {
          const { items } = await base44.entities.Artist.filter({ name: t.artist }, { limit: 1 });
          if (active && items.length) setArtist(items[0]);
        } catch { /* ignore */ }
      } catch {
        if (active) setNotFound(true);
      }
    })();
    return () => { active = false; setJsonLd('ld-page', null); };
  }, [id]);

  const [cardBusy, setCardBusy] = useState(false);
  const shareCard = async () => {
    setCardBusy(true);
    try {
      await shareOrDownloadCard({
        title: track.title,
        artist: track.artist,
        coverUrl: track.cover_url || DEFAULT_COVER,
        text: `Vota "${track.title}" de ${track.artist} en SONORIA FM, sin registrarte: ${window.location.href}`,
      });
    } catch { /* ignore */ }
    setCardBusy(false);
  };

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${track.title} — ${track.artist}`, text: `Escucha "${track.title}" de ${track.artist} en SONORIA FM, la radio de la música hecha con IA`, url });
        return;
      } catch { /* cancelado */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  if (notFound) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-20 text-center">
        <h1 className="font-heading text-3xl font-bold">Canción no encontrada</h1>
        <p className="mt-2 text-muted-foreground">Puede que ya no esté disponible en el catálogo.</p>
        <Link to="/" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">
          Volver a la radio
        </Link>
      </section>
    );
  }

  if (!track) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const meta = [
    track.genre && ['Género', track.genre],
    track.duration && ['Duración', track.duration],
    track.year && ['Año', String(track.year)],
    track.album && ['Álbum', track.album],
  ].filter(Boolean);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12">
      <div className="mb-6">
        <BackButton to="/" label="Radio en Vivo" />
      </div>
      <div className="grid items-start gap-8 md:grid-cols-[300px_1fr]">
        <div className="aspect-square overflow-hidden rounded-3xl border border-border bg-secondary">
          <Image src={track.cover_url || DEFAULT_COVER} alt={track.title} className="h-full w-full" />
        </div>

        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Canción</p>
          <h1 className="mt-2 font-heading text-4xl font-extrabold tracking-tight sm:text-5xl">{track.title}</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            {artist ? (
              <Link to={`/artistas/${artist.id}`} className="text-primary hover:underline">{track.artist}</Link>
            ) : (
              track.artist
            )}
          </p>

          {track.description && (
            <div className="mt-5 max-w-2xl">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-accent">La historia de la canción</h2>
              <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground">{track.description}</p>
            </div>
          )}

          {meta.length > 0 && (
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {meta.map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-border bg-card p-3">
                  <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
                  <dd className="mt-1 truncate text-sm font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {track.audio_url && (
              <Button
                onClick={() => (isThis ? toggle() : playOnDemand(track))}
                className="rounded-full"
                disabled={isThis && isLoading}
              >
                {isThis && isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : isThis && isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {isThis && isPlaying ? 'Pausar' : isThis ? 'Reanudar' : 'Reproducir'}
              </Button>
            )}
            <Button onClick={like} variant="outline" className="rounded-full" disabled={liking}>
              {liking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Heart className={`h-4 w-4 text-accent ${liked ? 'fill-accent' : ''}`} />}
              {liked ? 'Votado' : 'Votar'} · {likes}
            </Button>
            <Button onClick={share} variant="outline" className="rounded-full">
              <Share2 className="h-4 w-4" /> {copied ? 'Enlace copiado' : 'Compartir'}
            </Button>
            <Button onClick={shareCard} variant="outline" className="rounded-full" disabled={cardBusy}>
              {cardBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />} Tarjeta para redes
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-14 rounded-3xl border border-border bg-secondary/40 p-6 text-center">
        <p className="font-heading text-xl font-bold">¿Haces música con IA?</p>
        <p className="mt-1 text-sm text-muted-foreground">Envía tu canción gratis y entra en la rotación de SONORIA FM.</p>
        <Link to="/envia-tu-cancion" className="mt-4 inline-block">
          <Button className="rounded-full">Envía tu canción</Button>
        </Link>
      </div>
    </section>
  );
}