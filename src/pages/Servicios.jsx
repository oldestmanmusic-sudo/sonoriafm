import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Gift, Radio, Flame, Store, Zap, BarChart3, TreePine, ShieldCheck, Sparkles } from 'lucide-react';
import { PAY_DOWN } from '@/lib/brand';

// Servicios a medida de SONORIA FM. El precio real lo fija el servidor (create-checkout).
const GROUPS = [
{
  title: 'Para regalar y para tu negocio',
  items: [
  {
    id: 'cancion_regalo',
    icon: Gift,
    title: 'Canción personalizada de regalo',
    price: '19,99 €',
    desc: 'Una canción hecha solo para esa persona: su nombre, vuestras historias, el estilo que le guste.',
    hint: 'Para quién es, su nombre, qué relación tenéis, alguna historia o detalle especial y el estilo de música que le gusta.'
  },
  {
    id: 'cancion_regalo_radio',
    icon: Radio,
    title: 'Canción + emisión en la radio con dedicatoria',
    price: '29,99 €',
    badge: 'La más especial',
    desc: 'Su canción personalizada y, además, suena en SONORIA FM el día y a la hora que elijas, con tu dedicatoria. Incluye tarjeta para compartir.',
    hint: 'Para quién es, su nombre, vuestra historia, el estilo de música, el día y la hora en que quieres que suene y el texto de la dedicatoria.'
  },
  {
    id: 'himno',
    icon: Flame,
    title: 'Himno para hoguera, peña o club',
    price: 'desde 60 €',
    desc: 'Vuestro himno a medida, con vuestro nombre, colores e historia. Lo estrenamos en la radio.',
    hint: 'Nombre de la hoguera, peña o club, de dónde sois, vuestros colores, lemas, anécdotas y el estilo que queréis.'
  },
  {
    id: 'jingle',
    icon: Store,
    title: 'Jingle para tu negocio',
    price: '49 €',
    desc: 'Una canción de 30 segundos con el nombre de tu negocio. Te enviamos el archivo para usarlo donde quieras y además suena en SONORIA FM.',
    hint: 'Nombre del negocio, a qué os dedicáis, dónde estáis, el mensaje o eslogan y el estilo de música.'
  }]

},
{
  title: 'Para artistas',
  items: [
  {
    id: 'revision_expres',
    icon: Zap,
    title: 'Revisión exprés de tu canción',
    price: '4,99 €',
    desc: 'Revisamos tu canción en menos de 24 horas y te damos nuestra opinión: lo que funciona y lo que puedes mejorar.',
    hint: 'Tu nombre artístico, el título de la canción y el enlace a la canción (o dinos si ya la has enviado a la radio).'
  },
  {
    id: 'informe_escuchas',
    icon: BarChart3,
    title: 'Informe de escuchas de tu canción',
    price: '9,99 €',
    desc: 'Cuántas veces ha sonado tu canción en la radio, cuántos oyentes la han escuchado, cuánto tiempo y cuántos votos ha recibido.',
    hint: 'Tu nombre artístico y el título de la canción (tiene que estar sonando en SONORIA FM).'
  },
  {
    id: 'villancico_inscripcion',
    icon: TreePine,
    title: 'Concurso "Villancico IA 2026"',
    price: '3 €',
    desc: 'Envíanos tu villancico hecho con IA: suena en la radio, votan los oyentes y el ganador es Artista destacado de la semana en la portada de SONORIA FM. Inscripción hasta el 18 de diciembre. El premio es promoción en la radio, no dinero.',
    hint: 'Tu nombre artístico, el título del villancico y el enlace a la canción.'
  }]

}];


export default function Servicios() {
  const [selected, setSelected] = useState(null);
  const [buyerName, setBuyerName] = useState('');
  const [phone, setPhone] = useState('');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const pick = (item) => {
    setSelected(item);
    setError('');
    setTimeout(() => document.getElementById('pedido')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const pay = async () => {
    setError('');
    if (!buyerName.trim() || details.trim().length < 10) {
      setError('Escribe tu nombre y cuéntanos lo que quieres (al menos una frase).');
      return;
    }
    setLoading(true);
    try {
      const res = await base44.functions.invoke('create-checkout', {
        productId: selected.id,
        buyerName: buyerName.trim(),
        phone: phone.trim(),
        details: details.trim()
      });
      if (res?.data?.redirectUrl) {
        window.location.href = res.data.redirectUrl;
        return;
      }
      setError(PAY_DOWN);
    } catch (e) {
      setError((e?.response?.status === 402 ? PAY_DOWN : (e?.response?.data?.error || PAY_DOWN)));
    }
    setLoading(false);
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
      <div className="text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Canciones a medida
        </span>
        <h1 className="mt-4 font-heading text-4xl sm:text-5xl font-extrabold tracking-tighter">Regala una canción 🎄</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
          Canciones hechas solo para ti, para quien más quieres o para tu negocio. Y si quieres, suenan en SONORIA FM.
        </p>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
          Pídela antes del <strong className="text-foreground">20 de diciembre</strong> para Navidad o antes del <strong className="text-foreground">3 de enero</strong> para Reyes.
        </p>
      </div>

      <div className="mx-auto mt-8 w-full max-w-[320px] overflow-hidden rounded-2xl border border-border bg-black shadow-lg" style={{ aspectRatio: '9 / 16' }}>
        <iframe
          src="https://www.youtube-nocookie.com/embed/3iSwSp4-Hck?rel=0&modestbranding=1&playsinline=1"
          title="Regala una canción que suene en la radio · SONORIA FM"
          className="h-full w-full"
          loading="lazy"
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen />
      </div>

      {GROUPS.map((g) =>
      <div key={g.title} className="mt-12">
          <h2 className="font-heading text-2xl font-bold">{g.title}</h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {g.items.map((p) => {
            const Icon = p.icon;
            const active = selected?.id === p.id;
            return (
              <div key={p.id} className={`relative flex flex-col rounded-2xl border bg-card p-6 ${active ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`}>
                  {p.badge && <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">{p.badge}</span>}
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/15 ring-1 ring-primary/40">
                    <Icon className="h-5 w-5 text-primary" />
                  </span>
                  <h3 className="mt-4 font-heading text-lg font-bold leading-snug">{p.title}</h3>
                  <p className="mt-2 flex-1 text-sm text-muted-foreground">{p.desc}</p>
                  <p className="mt-4 font-heading text-2xl font-extrabold">{p.price}{!p.free && <span className="ml-1 text-xs font-normal text-muted-foreground">IVA incluido</span>}</p>
                  {p.free ?
                <Button asChild className="mt-5 w-full rounded-full">
                      <a href="/envia-tu-cancion">Enviar mi villancico</a>
                    </Button> :

                <Button onClick={() => pick(p)} variant={active ? 'default' : 'outline'} className="mt-5 w-full rounded-full">
                      {active ? 'Seleccionado' : 'Lo quiero'}
                    </Button>
                }
                </div>);

          })}
          </div>
        </div>
      )}

      {selected &&
      <div id="pedido" className="mx-auto mt-12 max-w-xl scroll-mt-24 rounded-2xl border border-primary/50 bg-card p-6">
          <p className="text-sm text-muted-foreground">Has elegido</p>
          <p className="font-heading text-xl font-bold">{selected.title} · {selected.price}</p>
          <div className="mt-5 grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="svc-name">Tu nombre (o el de tu negocio / grupo)</Label>
              <Input id="svc-name" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} maxLength={100} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="svc-phone">WhatsApp o teléfono (opcional)</Label>
              <Input id="svc-phone" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} inputMode="tel" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="svc-details">Cuéntanos lo que quieres</Label>
              <Textarea id="svc-details" value={details} onChange={(e) => setDetails(e.target.value)} rows={6} maxLength={3000} placeholder={selected.hint} />
              <p className="text-xs text-muted-foreground">{selected.hint}</p>
            </div>
          </div>
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
          <Button onClick={pay} disabled={loading} className="mt-5 w-full rounded-full">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {loading ? 'Abriendo pago…' : `Pagar ${selected.price.replace('desde ', '')}`}
          </Button>
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4" /> Pago seguro. Te escribimos en menos de 48 horas para preparar tu pedido.
          </p>
          {selected.id === 'himno' &&
        <p className="mt-2 text-center text-xs text-muted-foreground">El precio base es 60 €. Si vuestro himno necesita más trabajo, os lo decimos antes de empezar.</p>
        }
        </div>
      }

      <div className="mx-auto mt-12 max-w-2xl rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
        <p className="font-heading text-base font-bold text-foreground">Plazos de entrega</p>
        <p className="mt-1">Canciones de regalo y jingles: en 3 días desde el pago. Himnos: en 7 días. Revisión exprés: en 24 horas.</p>
        <p className="mt-4 font-heading text-base font-bold text-foreground">Bases del concurso «Villancico IA 2026»</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>Inscripción: 3 €, hasta el 18 de diciembre de 2026. El villancico debe estar creado total o parcialmente con IA, bajo tu dirección creativa, y con derechos para emitirlo.</li>
          <li>Del 19 al 24 de diciembre los villancicos suenan en SONORIA FM y los oyentes votan en la web (un voto por persona y canción).</li>
          <li>Gana el villancico con más votos. El ganador se anuncia el 25 de diciembre.</li>
          <li>Premio: Artista destacado de la semana en la portada de SONORIA FM (semana del 28 de diciembre) y noticia en la web. No hay premio en dinero.</li>
          <li>SONORIA FM puede excluir canciones que no cumplan las condiciones o votos fraudulentos.</li>
        </ul>
      </div>

      <p className="mt-12 text-center text-sm text-muted-foreground">
        ¿Dudas o algo distinto? Escríbenos a <a className="text-primary" href="mailto:sonoriafm@gmail.com">sonoriafm@gmail.com</a> o por WhatsApp al <a className="text-primary" href="https://wa.me/34629175497">629 175 497</a>.
      </p>
    </section>);

}
