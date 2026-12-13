import { Link } from 'react-router-dom';
import SubirCancion from '@/pages/SubirCancion';

export default function SubirCancionAcceso() {
  return (
    <>
      <SubirCancion />
      <p className="mx-auto max-w-2xl px-4 pb-12 text-center text-sm text-muted-foreground">
        ¿Es de otro proyecto o nombre artístico?{' '}
        <Link to="/envia-tu-cancion?nuevo=1" className="font-medium text-primary hover:underline">
          Usa el formulario completo
        </Link>
      </p>
    </>
  );
}
