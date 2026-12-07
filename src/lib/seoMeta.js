// Etiquetas para compartir (WhatsApp, Facebook, X...). La captura que Base44 sirve a los
// buscadores y a las redes recoge lo que la página escribe aquí, así que cada canción, artista
// o noticia sale con su propio título, texto e imagen al compartir el enlace.
function setTag(attr, key, value) {
  if (!value) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

export const SITE_URL = 'https://sonoriafm.com';

// Datos estructurados (schema.org) de cada página. Se escriben en un <script type="application/ld+json">
// con un id propio para poder sustituirlos al cambiar de página.
export function setJsonLd(id, data) {
  try {
    let el = document.head.querySelector(`script[data-ld="${id}"]`);
    if (!data) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.setAttribute('data-ld', id);
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(data);
  } catch {
    /* sin DOM */
  }
}

export function breadcrumbLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: SITE_URL + path,
    })),
  };
}

// "3:45" -> "PT3M45S" (formato ISO 8601 que pide schema.org).
export function isoDuration(d) {
  if (!d || typeof d !== 'string') return undefined;
  const p = d.split(':').map((x) => parseInt(x, 10));
  if (p.some((x) => Number.isNaN(x))) return undefined;
  const s = p.reduce((a, x) => a * 60 + x, 0);
  return s > 0 ? `PT${Math.floor(s / 60)}M${s % 60}S` : undefined;
}

export function setShareMeta({ title, description, image }) {
  try {
    const url = window.location.href.split('#')[0];
    if (title) {
      setTag('property', 'og:title', title);
      setTag('name', 'twitter:title', title);
    }
    if (description) {
      setTag('name', 'description', description);
      setTag('property', 'og:description', description);
      setTag('name', 'twitter:description', description);
    }
    if (image && /^https:\/\//.test(image)) {
      setTag('property', 'og:image', image);
      setTag('name', 'twitter:image', image);
    }
    setTag('property', 'og:url', url);
    setTag('name', 'twitter:url', url);
  } catch {
    /* sin DOM */
  }
}
