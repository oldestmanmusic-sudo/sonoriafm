// Cartel de venta de SONORIA FM: bien visible en la portada, con contacto directo.
export default function SeVendeBanner() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-3">
      <a
        href="mailto:sonoriafm@gmail.com?subject=SONORIA%20FM%20-%20SE%20VENDE"
        aria-label="SE VENDE: SONORIA FM busca comprador. Escríbenos."
        className="flex flex-col items-center justify-center gap-1 rounded-2xl border-4 border-dashed border-destructive-foreground/40 bg-destructive px-4 py-4 text-center text-destructive-foreground shadow-lg transition hover:brightness-110 sm:flex-row sm:gap-5 sm:py-5"
      >
        <span className="font-heading text-3xl font-extrabold uppercase leading-none tracking-[0.18em] sm:text-4xl">
          Se vende
        </span>
        <span className="text-sm font-semibold uppercase tracking-wide">
          SONORIA FM busca comprador · Escríbenos
        </span>
      </a>
    </div>
  );
}