import { Link } from 'react-router-dom';

// Decoración navideña de SONORIA FM. Se enciende sola del 1 de diciembre al 7 de enero
// (hora de Madrid) y se apaga sola el 8 de enero. No tapa botones: pointer-events none.
export function esNavidad(now = new Date()) {
  const madrid = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
  const m = madrid.getMonth(); // 0 = enero, 11 = diciembre
  const d = madrid.getDate();
  return m === 11 || (m === 0 && d <= 7);
}

const COLORS = ['#ff3b3b', '#ffd23f', '#3bff7a', '#3bb8ff', '#ff7ad9'];
const FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 4 + ((i * 7) % 7),
  dur: 9 + ((i * 13) % 12),
  delay: -((i * 17) % 20),
  drift: ((i % 5) - 2) * 18,
  op: 0.35 + ((i * 11) % 50) / 100,
}));

export default function Navidad() {
  if (!esNavidad()) return null;
  return (
    <>
      <style>{`
        @keyframes sonoria-snow { 0% { transform: translate3d(0,-10vh,0); } 100% { transform: translate3d(var(--drift),110vh,0); } }
        @keyframes sonoria-blink { 0%,100% { opacity: 1; filter: brightness(1.3); } 50% { opacity: .35; filter: brightness(.7); } }
        .sonoria-flake { position: absolute; top: 0; border-radius: 999px; background: #d6ebff; box-shadow: 0 0 4px rgba(70,130,200,.7); animation: sonoria-snow linear infinite; }
        .sonoria-bulb { width: 9px; height: 13px; border-radius: 50% 50% 45% 45%; animation: sonoria-blink 1.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .sonoria-flake, .sonoria-bulb { animation: none !important; } .sonoria-flake { display: none; } }
      `}</style>

      {/* Nieve */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
        {FLAKES.map((f, i) => (
          <span
            key={i}
            className="sonoria-flake"
            style={{
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.op,
              animationDuration: `${f.dur}s`,
              animationDelay: `${f.delay}s`,
              '--drift': `${f.drift}px`,
            }}
          />
        ))}
      </div>

      {/* Guirnalda de luces */}
      <div aria-hidden className="pointer-events-none relative z-[55] flex h-5 items-start justify-around overflow-hidden px-2">
        <div className="absolute left-0 right-0 top-1 h-px bg-emerald-900/70" />
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            className="sonoria-bulb relative mt-1"
            style={{ background: COLORS[i % COLORS.length], boxShadow: `0 0 8px ${COLORS[i % COLORS.length]}`, animationDelay: `${(i % 4) * 0.4}s` }}
          />
        ))}
      </div>

      {/* Cinta festiva: con la oferta hasta el 24; después, felicitación de Año Nuevo y Reyes. */}
      {Date.now() <= Date.parse('2026-12-24T23:59:59+01:00') ? (
        <Link
          to="/promociona-tu-musica"
          className="block bg-gradient-to-r from-[#7a0f1f] via-[#c8102e] to-[#0f5a2e] px-4 py-2 text-center text-sm font-semibold text-white"
        >
          🎄 ¡Felices fiestas desde SONORIA FM! ❄️ <span className="underline underline-offset-2">Artista destacado a 9,99 € hasta el 24 de diciembre</span> 🎁
        </Link>
      ) : (
        <div className="bg-gradient-to-r from-[#7a0f1f] via-[#c8102e] to-[#0f5a2e] px-4 py-2 text-center text-sm font-semibold text-white">
          🎄 ¡Feliz Navidad y próspero Año Nuevo desde SONORIA FM! ✨ 👑 Felices Reyes 🎁
        </div>
      )}
    </>
  );
}
