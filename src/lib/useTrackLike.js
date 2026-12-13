import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from '@/components/ui/use-toast';

// Se puede votar sin cuenta. El navegador se identifica con un código aleatorio que se crea solo
// al votar por primera vez y se guarda en este dispositivo.
const VOTE_KEY = 'sonoria_voto_id';
// Aviso entre botones de la misma página (la canción puede estar a la vez en la ficha y en el reproductor).
const VOTE_EVENT = 'sonoria:voto';
let memoryId = '';
// Aviso para ofrecer (opcionalmente) dejar el correo tras un voto sin cuenta.
export const ASK_EMAIL_EVENT = 'sonoria:pedir-correo';

export function deviceId(create = false) {
  try {
    const saved = window.localStorage.getItem(VOTE_KEY);
    if (saved) return saved;
  } catch { /* almacenamiento bloqueado */ }
  if (!memoryId && create) {
    const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
    memoryId = Array.from(window.crypto.getRandomValues(new Uint8Array(32)), (n) => abc[n % abc.length]).join('');
    try { window.localStorage.setItem(VOTE_KEY, memoryId); } catch { /* se queda en memoria */ }
  }
  return memoryId;
}

// Votos guardados en este dispositivo mientras el servidor no responde (se suman a mano).
const LOCAL_KEY = 'sonoria_votos_pendientes';
export function localVotes() {
  try { return new Set(JSON.parse(window.localStorage.getItem(LOCAL_KEY) || '[]')); } catch { return new Set(); }
}
function addLocalVote(key) {
  try {
    const s = localVotes();
    s.add(key);
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify([...s]));
  } catch { /* sin almacenamiento */ }
}
export const madridDay = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/**
 * Si el servidor no puede contar el voto (no es un tope de votos), se guarda en espera.
 * Devuelve true si quedó guardado.
 */
export async function savePendingVote(kind, targetId, did) {
  const key = `${kind}:${targetId}`;
  if (localVotes().has(key)) return true;
  try {
    const authed = await base44.auth.isAuthenticated().catch(() => false);
    await base44.entities.PendingVote.create({ kind, target_id: String(targetId), did, authed, day: madridDay() });
    addLocalVote(key);
    return true;
  } catch {
    return false;
  }
}

// Ids de canciones a las que este oyente ya dio "me gusta" (se carga una sola vez).
let likedCache = null;
let likedPromise = null;

function loadLikedIds() {
  if (likedCache) return Promise.resolve(likedCache);
  if (!likedPromise) {
    likedPromise = (async () => {
      try {
        const authed = await base44.auth.isAuthenticated();
        const did = deviceId();
        if (!authed && !did) return null; // nunca ha votado: nada que consultar
        const res = await base44.functions.invoke('likeTrack', { action: 'status', did });
        return new Set(res.data?.likedIds ?? []);
      } catch {
        return null;
      }
    })().then((set) => {
      likedPromise = null;
      if (set) likedCache = set;
      const out = new Set(set ?? []);
      localVotes().forEach((k) => { if (k.startsWith('track:')) out.add(k.slice(6)); });
      return out;
    });
  }
  return likedPromise;
}

/**
 * "Me gusta" de una canción: un voto por canción y oyente, con o sin cuenta.
 * Devuelve el contador, si ya se ha votado y la función para votar.
 */
export function useTrackLike(trackId, initialLikes = 0) {
  const [likes, setLikes] = useState(initialLikes ?? 0);
  const [liked, setLiked] = useState(false);
  const [liking, setLiking] = useState(false);

  useEffect(() => {
    setLikes(initialLikes ?? 0);
  }, [trackId, initialLikes]);

  useEffect(() => {
    let active = true;
    setLiked(false);
    if (!trackId) return undefined;
    loadLikedIds().then((ids) => {
      if (active && ids.has(trackId)) setLiked(true);
    });
    const onVote = (e) => {
      if (e.detail?.trackId !== trackId) return;
      setLikes(e.detail.likes);
      setLiked(true);
    };
    window.addEventListener(VOTE_EVENT, onVote);
    return () => {
      active = false;
      window.removeEventListener(VOTE_EVENT, onVote);
    };
  }, [trackId]);

  const like = useCallback(async () => {
    if (liking || liked || !trackId) return;
    setLiking(true);
    try {
      const did = deviceId(true);
      const res = await base44.functions.invoke('likeTrack', { trackId, did });
      if (likedCache) likedCache.add(trackId);
      window.dispatchEvent(new CustomEvent(VOTE_EVENT, { detail: { trackId, likes: res.data.likes } }));
      if (!res.data.already) {
        base44.auth.isAuthenticated()
          .then((authed) => {
            if (!authed) window.dispatchEvent(new CustomEvent(ASK_EMAIL_EVENT, { detail: { trackId, did } }));
          })
          .catch(() => {});
      }
    } catch (error) {
      const limit = (error?.response?.status ?? error?.status) === 429;
      if (!limit && (await savePendingVote('track', trackId, deviceId(true)))) {
        window.dispatchEvent(new CustomEvent(VOTE_EVENT, { detail: { trackId, likes: (likes || 0) + 1 } }));
        return;
      }
      toast({
        title: 'No se ha podido contar el voto',
        description: limit
          ? 'Hoy se ha llegado al tope de votos sin cuenta. Prueba mañana o inicia sesión.'
          : 'Comprueba tu conexión y prueba otra vez.',
        duration: 6000,
      });
    } finally {
      setLiking(false);
    }
  }, [liking, liked, trackId, likes]);

  return { likes, liked, liking, like };
}
