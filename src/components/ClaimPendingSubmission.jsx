import { useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { normalizeTrackTitle } from '@/lib/trackUtils';

const FIELDS = ['artist_name','email','song_title','genre','genre_other','language','audio_link','song_page_url','cover_url','artist_image_url','artist_bio','description','tool','ai_declared','ai_declared_at','lyrics','confirmed','terms_accepted','terms_accepted_at'];
const PENDING_KEY = 'sonoria_pending_submission';
const PAYLOAD_KEY = 'sonoria_pending_payload';

// Cuando un artista se registra (o inicia sesión) después de haber subido su
// canción sin cuenta, el envío guardado se convierte en un envío propio.
// Funciona en cualquier página y desde cualquier dispositivo (por email o token).
// Si el servidor no responde, se usa la copia guardada en este dispositivo.
// No se duplica: si ya existe un envío suyo con el mismo título, no se crea otro.
export default function ClaimPendingSubmission() {
  const { isAuthenticated } = useAuth();
  const running = useRef(false);

  useEffect(() => {
    if (!isAuthenticated || running.current) return;
    running.current = true;
    (async () => {
      let token = '';
      let local = null;
      try { token = localStorage.getItem(PENDING_KEY) || ''; } catch { /* sin almacenamiento */ }
      try { local = JSON.parse(localStorage.getItem(PAYLOAD_KEY) || 'null'); } catch { local = null; }
      let items = [];
      let serverOk = false;
      try {
        const res = await base44.functions.invoke('claimPendingSubmission', { token });
        items = res?.data?.items || res?.items || [];
        serverOk = true;
      } catch {
        if (local) items = [local];
      }
      try {
        if (items.length) {
          const me = await base44.auth.me();
          const { items: mine } = await base44.entities.Submission.filter(
            { $or: [{ created_by_id: me.id }, { email: me.email }] },
            { limit: 200, fields: ['song_title'] }
          );
          const have = new Set(mine.map((s) => normalizeTrackTitle(s.song_title)));
          let created = 0;
          for (const p of items) {
            if (have.has(normalizeTrackTitle(p.song_title))) continue;
            const fields = Object.fromEntries(FIELDS.map((k) => [k, p[k]]).filter(([, v]) => v !== undefined && v !== null));
            await base44.entities.Submission.create(fields);
            have.add(normalizeTrackTitle(p.song_title));
            created += 1;
          }
          try {
            localStorage.removeItem(PAYLOAD_KEY);
            if (serverOk) localStorage.removeItem(PENDING_KEY);
          } catch { /* nada */ }
          if (created) window.location.assign('/envia-tu-cancion?enviada=1');
        }
      } catch {
        /* sin envíos pendientes o error: no molestamos al usuario */
      } finally {
        running.current = false;
      }
    })();
  }, [isAuthenticated]);

  return null;
}