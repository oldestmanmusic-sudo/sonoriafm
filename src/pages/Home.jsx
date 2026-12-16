import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import PullToRefresh from '@/components/PullToRefresh';
import NowPlaying from '@/components/NowPlaying';
import GenreChips from '@/components/GenreChips';
import TrackHistory from '@/components/TrackHistory';
import TopTen from '@/components/TopTen';
import ArtistCard from '@/components/ArtistCard';
import LoveTypeBanner from '@/components/LoveTypeBanner';
import AppBanner from '@/components/AppBanner';
import AcademyBanner from '@/components/AcademyBanner';
import NewsTicker from '@/components/NewsTicker';
import SeVendeBanner from '@/components/SeVendeBanner';
import { ArrowRight, Loader2 } from 'lucide-react';
import { setJsonLd } from '@/lib/seoMeta';

// Preguntas frecuentes: se muestran en la portada y se publican también como datos estructurados (FAQPage).
const FAQ = [
  ['¿Qué es SONORIA FM?', 'SONORIA FM es una radio online que emite las 24 horas con música creada total o parcialmente con inteligencia artificial por artistas independientes. Se escucha gratis desde el navegador y desde la app para Android.'],
  ['¿Cuánto cuesta escuchar la radio y votar?', 'Escuchar es gratis y votar también: puedes votar tus canciones favoritas sin registrarte, un voto por canción.'],
  ['¿Cómo funciona el TOP 10?', 'El TOP 10 lo deciden solo los votos de los oyentes. Se cierra cada lunes a las 00:00 (hora de Madrid) y los votos empiezan de cero. Cuantos más votos tiene una canción, más veces suena en la radio.'],
  ['¿Cómo puedo enviar mi canción a la radio?', 'Si haces música con ayuda de la IA, puedes enviar tu canción gratis desde la página «Envía tu canción». Si se aprueba, suena en SONORIA FM y los oyentes pueden votarla.'],
  ['¿Qué música suena y a qué hora?', 'La parrilla tiene franjas: Pop Rock por la mañana, Top Sonoria a mediodía, Latino Total por la tarde y Todo SONORIA por la noche, con el rock, el metal y las canciones en otros idiomas. Puedes ver los horarios en la página de Programación.'],
  ['¿Hay app de SONORIA FM?', 'Sí: hay una app gratuita para Android, compatible con Android Auto. En iPhone puedes añadir la web a la pantalla de inicio.'],
];

export default function Home() {
  const [nowPlaying, setNowPlaying] = useState(null);
  const [artists, setArtists] = useState(null);
  const [topTen, setTopTen] = useState(null);
  const [genre, setGenre] = useState('Todo SONORIA FM');
  const [refreshKey, setRefreshKey] = useState(0);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const [trackRes, topRes, artistRes] = await Promise.all([
        base44.entities.Track.filter({}, { sort: '-played_at', limit: 30 }),
        base44.entities.Track.filter({}, { sort: '-likes', limit: 40 }),
        base44.entities.Artist.filter({ name: { $ne: 'SONORIA' } }, { sort: '-likes', limit: 4 }),
      ]);
      if (!activeRef.current) return;
      const latest = trackRes.items.find((t) => t.status !== 'hidden');
      if (latest) setNowPlaying(latest);
      setArtists(artistRes.items);
      setTopTen(topRes.items.filter((t) => t.status !== 'hidden').slice(0, 10));
    } catch {
      if (activeRef.current) {
        setArtists([]);
        setTopTen([]);
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    await load();
    setRefreshKey((k) => k + 1); // también recarga el historial de canciones
  }, [load]);

  useEffect(() => {
    setJsonLd('ld-page', {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    });
    return () => setJsonLd('ld-page', null);
  }, []);

  return (
    <PullToRefresh onRefresh={refresh}>
      <SeVendeBanner />
      <NewsTicker />
      <NowPlaying track={nowPlaying} sideLeft={<TopTen tracks={topTen} />} />

      <AcademyBanner />
      <AppBanner />

      <section className="mx-auto max-w-md px-4 pb-8 lg:hidden">
        <TopTen tracks={topTen} />
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-2">
        <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Canales por estilo</p>
        <GenreChips value={genre} onChange={setGenre} />
      </section>

      <TrackHistory genre={genre} key={refreshKey} />

      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="flex items-end justify-between mb-6">
          <div>
            <h2 className="font-heading text-2xl font-bold">Artistas destacados</h2>
            <p className="text-muted-foreground text-sm">Voces y sonidos que suenan en SONORIA FM</p>
          </div>
          <Link to="/artistas" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Ver todos <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {artists === null ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : artists.length === 0 ? (
          <p className="text-muted-foreground">Pronto destacaremos aquí a nuestros artistas.</p>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {artists.map((a) => (
              <ArtistCard key={a.id} artist={a} />
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-12">
        <h2 className="font-heading text-2xl font-bold">Radio online de música creada con IA, las 24 horas</h2>
        <p className="mt-3 text-muted-foreground">
          SONORIA FM es una radio online gratuita donde suena música creada con inteligencia artificial por artistas independientes de
          todo el mundo. Descubre <Link to="/artistas" className="text-primary hover:underline">nuevos artistas</Link>, consulta
          la <Link to="/programacion" className="text-primary hover:underline">programación</Link> de cada franja, lee las
          {' '}<Link to="/noticias" className="text-primary hover:underline">noticias</Link> de la radio y vota tus canciones favoritas
          para el TOP 10 semanal. También puedes llevarla en el móvil y en el coche con la <Link to="/app" className="text-primary hover:underline">app para Android y Android Auto</Link>.
        </p>
        <p className="mt-3 text-muted-foreground">
          ¿Haces música con IA? <Link to="/envia-tu-cancion" className="text-primary hover:underline">Envía tu canción gratis</Link>.
          ¿Buscas un regalo original o un jingle para tu negocio? Mira las <Link to="/regala-una-cancion" className="text-primary hover:underline">canciones a medida</Link>.
        </p>
        <h2 className="mt-10 font-heading text-2xl font-bold">Preguntas frecuentes</h2>
        <div className="mt-4 space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="rounded-lg border border-border bg-card/40 px-4 py-3">
              <summary className="cursor-pointer font-medium">{q}</summary>
              <p className="mt-2 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <LoveTypeBanner />
    </PullToRefresh>
  );
}