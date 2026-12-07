import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import SiteNav from '@/components/SiteNav';
import SocialLinks from '@/components/SocialLinks';
import RadioPlayer from '@/components/RadioPlayer';
import BottomTabs from '@/components/BottomTabs';
import CookieNotice from '@/components/CookieNotice';
import { openCookieSettings } from '@/lib/cookieConsent';
import ClaimPendingSubmission from '@/components/ClaimPendingSubmission';
import PreguntaOpinion from '@/components/PreguntaOpinion';
import Navidad from '@/components/Navidad';
import { RadioProvider } from '@/lib/radioContext';
import { base44 } from '@/api/base44Client';
import { setShareMeta, setJsonLd, breadcrumbLd } from '@/lib/seoMeta';

// Título de la pestaña según la página (mejora la pestaña del navegador y las búsquedas).
const PAGE_TITLES = [
  ['/app', 'Descarga la app'],
  ['/artistas', 'Artistas'],
  ['/cancion', 'Canción'],
  ['/programacion', 'Programación'],
  ['/noticias', 'Noticias'],
  ['/sobre-nosotros', 'Sobre nosotros'],
  ['/contacto', 'Contacto'],
  ['/sugerencias', 'Sugerencias'],
  ['/promociona-tu-musica', 'Promociona tu música'],
  ['/regala-una-cancion', 'Regala una canción'],
  ['/subir-cancion', 'Subir canción'],
  ['/envia-tu-cancion', 'Envía tu canción'],
  ['/donar', 'Donar'],
  ['/terminos', 'Términos para artistas'],
  ['/privacidad', 'Política de privacidad'],
  ['/cookies', 'Política de cookies'],
  ['/cuenta', 'Mi cuenta'],
  ['/login', 'Conéctate'],
  ['/register', 'Crear cuenta'],
];
const SITE_TITLE = 'SONORIA FM';

// Descripción de cada página para buscadores y para compartir. Las fichas de canción,
// artista y noticia ponen después la suya propia.
const HOME_DESCRIPTION = 'SONORIA FM es la radio online 24 horas de la música creada con inteligencia artificial. Escucha en directo, vota el TOP 10 y descubre nuevos artistas.';
const PAGE_DESCRIPTIONS = {
  '/app': 'Descarga gratis la app de SONORIA FM para Android, compatible con Android Auto. Música creada con IA las 24 horas en tu móvil y en tu coche.',
  '/artistas': 'Conoce a los artistas de SONORIA FM: proyectos independientes que crean música con inteligencia artificial. Escucha sus canciones y vótalas.',
  '/programacion': 'Programación de SONORIA FM: qué suena en cada franja del día en la radio online de música creada con IA, en tu hora local.',
  '/noticias': 'Noticias de SONORIA FM: novedades de la radio, artistas, TOP semanal y actualidad de la música creada con inteligencia artificial.',
  '/sobre-nosotros': 'Qué es SONORIA FM, la radio online de música creada con inteligencia artificial, abierta a artistas independientes.',
  '/envia-tu-cancion': '¿Haces música con IA? Envía gratis tu canción a SONORIA FM. Si la aprobamos, suena en la radio y los oyentes pueden votarla.',
  '/regala-una-cancion': 'Regala una canción personalizada que suene en la radio, himnos para hogueras, peñas y clubes, y jingles para negocios. Canciones a medida de SONORIA FM.',
  '/donar': 'Apoya SONORIA FM con una donación y ayuda a que la radio independiente de música creada con IA siga emitiendo las 24 horas.',
};

export default function Layout() {
  const [playlist, setPlaylist] = useState([]);
  const nowPlaying = playlist[0] || null;
  const location = useLocation();
  const navType = useNavigationType();

  useEffect(() => {
    const hit = PAGE_TITLES.find(([p]) => location.pathname.startsWith(p));
    const title = hit ? `${hit[1]} · ${SITE_TITLE}` : `${SITE_TITLE} · Radio online de música creada con IA`;
    document.title = title;
    setShareMeta({ title, description: PAGE_DESCRIPTIONS[location.pathname] || HOME_DESCRIPTION });
    // Migas de pan de las páginas fijas (las fichas de canción, artista y noticia ponen las suyas).
    const isDetail = /^\/(cancion|artistas|noticias)\/[^/]+/.test(location.pathname);
    setJsonLd('ld-crumb', hit && !isDetail ? breadcrumbLd([['Inicio', '/'], [hit[1], hit[0]]]) : null);
  }, [location.pathname]);

  // Transición de pantalla: empuje desde la derecha, regreso desde la izquierda.
  const pageVariants =
  navType === 'PUSH' ?
  { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '-30%' } } :
  navType === 'POP' ?
  { initial: { x: '-30%' }, animate: { x: 0 }, exit: { x: '100%' } } :
  { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        // El reproductor emite TODO el catálogo de la web (barajado aleatorio,
        // sin repetir artista), no solo las últimas canciones.
        const res = await base44.entities.Track.filter({}, { sort: '-played_at', limit: 500 });
        const items = res.items.filter((t) => t.status !== 'hidden');
        if (!active) return;
        // Solo se sustituye la lista si cambió el catálogo (canciones, género, idioma,
        // duración o audio). Los votos no cuentan: si cambiaran el Top en mitad de una
        // franja, la emisión se recalcularía y cortaría la canción que está sonando.
        const sig = (l) => l.map((t) => `${t.id}|${t.genre}|${t.language}|${t.duration}|${t.audio_url}`).sort().join('~');
        setPlaylist((prev) => (prev.length && sig(prev) === sig(items) ? prev : items));
      } catch {

        /* ignore */}
    };
    load();
    // Las canciones nuevas y los votos se recogen solos cada 5 minutos.
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => {active = false; clearInterval(timer);};
  }, []);

  return (
    <RadioProvider playlist={playlist}>
      <div className="min-h-screen flex flex-col">
        <Navidad />
        <SiteNav />
        <ClaimPendingSubmission />
      <CookieNotice />
        <PreguntaOpinion />
        <main className="flex-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={pageVariants.initial}
              animate={pageVariants.animate}
              exit={pageVariants.exit}
              transition={{ duration: 0.25, ease: 'easeOut' }}>
              
              <Suspense
                fallback={
                <div className="flex justify-center py-24">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                }>
                
                <Outlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="border-t border-border py-10 mt-12">
          <div className="mx-auto max-w-6xl px-4 grid gap-8 sm:grid-cols-[1.5fr_1fr_1.4fr]">
            <div>
              <p className="font-heading text-lg font-extrabold tracking-tight">
                SONOR<span className="text-primary">IA</span> FM
              </p>
              <p className="mt-2 max-w-xs text-sm text-muted-foreground">Música creada con IA, 24/7

              </p>
            </div>
            <div>
              <p className="text-sm font-semibold">Explora</p>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li><Link to="/app" className="hover:text-foreground">Descarga la app</Link></li>
                <li><Link to="/artistas" className="hover:text-foreground">Artistas</Link></li>
                <li><Link to="/programacion" className="hover:text-foreground">Programación</Link></li>
                <li><Link to="/noticias" className="hover:text-foreground">Noticias</Link></li>
                <li><Link to="/sobre-nosotros" className="hover:text-foreground">Sobre Nosotros</Link></li>
                <li><Link to="/contacto" className="hover:text-foreground">Contacto</Link></li>
                <li><Link to="/donar" className="hover:text-foreground">Donar</Link></li>
                <li><Link to="/terminos" className="hover:text-foreground">Términos para Artistas</Link></li>
                <li><Link to="/privacidad" className="hover:text-foreground">Política de Privacidad</Link></li>
                <li><Link to="/cookies" className="hover:text-foreground">Política de Cookies</Link></li>
                <li><button type="button" onClick={openCookieSettings} className="hover:text-foreground">Configurar cookies</button></li>
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold">Síguenos</p>
              <SocialLinks className="mt-3" />
            </div>
          </div>
          <div className="mx-auto max-w-6xl px-4 mt-8 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>La radio de la música hecha con IA. Artistas de todo el mundo, las 24 horas.</p>
            <div className="flex items-center gap-4">
              <p>© {new Date().getFullYear()} SONORIA FM</p>
            </div>
          </div>
        </footer>
        <div className="h-44 md:h-24" aria-hidden />
        <RadioPlayer nowPlaying={nowPlaying} />
        <BottomTabs />
      </div>
    </RadioProvider>);

}