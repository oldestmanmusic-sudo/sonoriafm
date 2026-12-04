// Una canción "oculta" no suena en la radio ni aparece en la web.
// Las canciones antiguas sin estado cuentan como activas.
export const isVisibleTrack = (t) => Boolean(t) && t.status !== 'hidden';
