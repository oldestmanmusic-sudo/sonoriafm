import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';

// Banner de última hora estilo informativo: los titulares de las últimas noticias
// entran por la derecha y salen por la izquierda en bucle. Se pausa al pasar el
// ratón o tocar, y cada titular enlaza a su noticia.
const MAX_HEADLINES = 6;
const SECONDS_PER_CHAR = 0.14; // ritmo cómodo de lectura (unos 7 caracteres por segundo)

export default function NewsTicker() {
  const [items, setItems] = useState([]);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    (async () => {
      try {
        const res = await base44.entities.Article.filter({}, { sort: '-published_date', limit: MAX_HEADLINES });
        if (activeRef.current) setItems((res.items || []).filter((a) => a.title));
      } catch {
        if (activeRef.current) setItems([]);
      }
    })();
    return () => { activeRef.current = false; };
  }, []);

  if (!items.length) return null;

  const chars = items.reduce((sum, a) => sum + a.title.length + 6, 0);
  const duration = Math.max(30, Math.round(chars * SECONDS_PER_CHAR));

  const renderList = (hidden) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((a) => (
        <li key={`${hidden ? 'b' : 'a'}-${a.id}`} className="flex items-center">
          <Link
            to={`/noticias/${a.id}`}
            tabIndex={hidden ? -1 : undefined}
            className="whitespace-nowrap px-6 text-sm font-medium hover:underline sm:text-base"
          >
            {a.title}
          </Link>
          <span className="text-primary" aria-hidden="true">●</span>
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-label="Últimas noticias" className="border-b border-border bg-card">
      <style>{`
        @keyframes sonoriaTicker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        .sonoria-ticker-track{animation:sonoriaTicker var(--ticker-dur) linear infinite;will-change:transform}
        .sonoria-ticker:hover .sonoria-ticker-track,.sonoria-ticker:active .sonoria-ticker-track,.sonoria-ticker:focus-within .sonoria-ticker-track{animation-play-state:paused}
        @media (prefers-reduced-motion: reduce){.sonoria-ticker-track{animation:none}.sonoria-ticker-viewport{overflow-x:auto}}
      `}</style>
      <div className="sonoria-ticker mx-auto flex max-w-6xl items-stretch">
        <Link
          to="/noticias"
          className="z-10 flex shrink-0 items-center gap-2 bg-primary px-3 py-2 text-xs font-bold uppercase tracking-wider text-primary-foreground sm:px-4"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-white" aria-hidden="true" />
          Últimas noticias
        </Link>
        <div className="sonoria-ticker-viewport relative flex-1 overflow-hidden py-2">
          <div
            className="sonoria-ticker-track flex w-max"
            style={{ '--ticker-dur': `${duration}s` }}
          >
            {renderList(false)}
            {renderList(true)}
          </div>
        </div>
      </div>
    </section>
  );
}
