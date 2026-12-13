import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import EnviarCancion from '@/pages/EnviarCancion';

// ¿Ya tiene ficha de artista? Un admin puede haber creado envíos de otros,
// así que en su caso solo cuentan los de su propio email.
const isArtist = async () => {
  if (!(await base44.auth.isAuthenticated())) return false;
  const me = await base44.auth.me();
  const { items } = await base44.entities.Submission.filter(
    { $or: [{ created_by_id: me.id }, { email: me.email }] },
    { sort: '-created_date', limit: 100 }
  );
  if (me.role !== 'admin') return items.length > 0;
  const mail = (me.email || '').toLowerCase();
  return items.some((s) => (s.email || '').toLowerCase() === mail);
};

// Los artistas registrados van a la subida rápida; el resto ve el formulario
// completo. Con ?nuevo=1 (otro nombre artístico) se fuerza el completo.
export default function EnviarCancionAcceso() {
  const params = new URLSearchParams(useLocation().search);
  const full = params.has('nuevo') || params.has('enviada');
  const [dest, setDest] = useState(full ? 'form' : 'checking');

  useEffect(() => {
    if (full) { setDest('form'); return undefined; }
    let active = true;
    isArtist()
      .then((yes) => { if (active) setDest(yes ? 'quick' : 'form'); })
      .catch(() => { if (active) setDest('form'); });
    return () => { active = false; };
  }, [full]);

  if (dest === 'checking') {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (dest === 'quick' && !full) return <Navigate to="/subir-cancion" replace />;
  return <EnviarCancion />;
}
