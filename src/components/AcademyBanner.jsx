// Banner de Sonoria Academy (curso de reels virales con IA). Enlaza a sonoria-academy.base44.app.
const ALINA = 'https://media.base44.com/images/public/6b1af3ee68a67447dec3821e/982317668b4534e2da8c3980cbc928f7_alina-presentadora.jpg';

export default function AcademyBanner() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-6 pt-2">
      <style>{`@keyframes saGlow{0%,100%{box-shadow:0 0 0 0 rgba(45,212,191,.5),0 10px 40px rgba(139,92,246,.35)}50%{box-shadow:0 0 0 8px rgba(45,212,191,0),0 10px 60px rgba(45,212,191,.45)}}.sa-glow{animation:saGlow 2.6s ease-in-out infinite}`}</style>
      <a
        href="https://sonoria-academy.base44.app/?utm_source=sonoriafm&utm_medium=banner&utm_campaign=reels_ia"
        target="_blank"
        rel="noopener"
        className="sa-glow group relative block overflow-hidden rounded-3xl border-2 border-teal-400/60 p-5 text-white transition hover:scale-[1.01] sm:p-8"
        style={{ background: 'radial-gradient(circle at 10% 20%, rgba(139,92,246,0.55), transparent 55%), radial-gradient(circle at 90% 90%, rgba(20,184,166,0.35), transparent 50%), #0a0a1a' }}
      >
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <img
            src={ALINA}
            alt="Alina, presentadora de Sonoria Academy (creada con IA)"
            loading="lazy"
            className="h-28 w-28 shrink-0 rounded-2xl object-cover object-top ring-2 ring-teal-300/60 transition group-hover:-translate-y-1 sm:h-32 sm:w-32"
          />
          <div className="flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-300">Nuevo · Sonoria Academy</p>
            <p className="mt-1 text-2xl font-bold leading-tight sm:text-3xl">
              Crea <span className="text-teal-300">reels virales con IA</span> y véndelos a negocios
            </p>
            <p className="mt-1 text-sm text-white/70">
              Programa de 10 módulos, con certificado. Plazas limitadas en la convocatoria de diciembre. Clase gratis para empezar.
            </p>
          </div>
          <span className="inline-block shrink-0 rounded-full bg-gradient-to-b from-teal-200 to-teal-400 px-6 py-3 font-semibold text-[#0a0a1a] shadow-[0_0_30px_rgba(45,212,191,0.35)]">
            Ver la clase gratis →
          </span>
        </div>
      </a>
    </section>
  );
}
