import { useState } from 'react';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

function toInputValue(field, value) {
  if (value === null || value === undefined) return '';
  if (field.type === 'datetime') {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return String(value);
}

export default function EntityForm({ fields, initialValues = {}, onSubmit, onCancel }) {
  const [values, setValues] = useState(() => {
    const initial = {};
    fields.forEach((f) => { initial[f.name] = toInputValue(f, initialValues[f.name]); });
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));
  const [uploading, setUploading] = useState(false);

  const uploadImage = async (name, file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      // Las imágenes van a Cloudinary: no gasta créditos de Base44.
      set(name, await uploadToCloudinary(file, 'image'));
    } catch {
      setError('No se pudo subir la imagen. Inténtalo de nuevo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const missing = fields.filter((f) => f.required && !String(values[f.name] ?? '').trim());
    if (missing.length) {
      setError('Completa los campos obligatorios: ' + missing.map((m) => m.label).join(', '));
      return;
    }

    const payload = {};
    fields.forEach((f) => {
      const raw = values[f.name];
      if (f.type === 'number') {
        if (raw === '' || raw === null || raw === undefined) return;
        payload[f.name] = Number(raw);
      } else if (f.type === 'datetime') {
        if (!raw) return;
        payload[f.name] = new Date(raw).toISOString();
      } else {
        payload[f.name] = typeof raw === 'string' ? raw.trim() : raw;
      }
    });

    setSaving(true);
    setError('');
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(err?.message?.startsWith('Ya existe') ? err.message : 'No se pudo guardar. Inténtalo de nuevo.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.name} className={f.fullWidth ? 'sm:col-span-2 space-y-2' : 'space-y-2'}>
            <Label htmlFor={`field-${f.name}`}>
              {f.label}
              {f.required && <span className="text-primary"> *</span>}
            </Label>

            {f.type === 'image' ? (
              <div className="flex items-start gap-3">
                {values[f.name] && <img src={values[f.name]} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
                <div className="min-w-0 flex-1 space-y-2">
                  <Input id={`field-${f.name}`} type="file" accept="image/*" onChange={(e) => uploadImage(f.name, e.target.files?.[0])} />
                  <Input value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} placeholder="o pega la URL de la imagen" />
                  {uploading && <p className="text-xs text-muted-foreground">Subiendo imagen…</p>}
                </div>
              </div>
            ) : f.type === 'textarea' ? (
              <Textarea
                id={`field-${f.name}`}
                rows={f.rows || 4}
                value={values[f.name]}
                onChange={(e) => set(f.name, e.target.value)}
                placeholder={f.placeholder}
              />
            ) : f.type === 'select' ? (
              <Select value={values[f.name]} onValueChange={(v) => set(f.name, v)}>
                <SelectTrigger id={`field-${f.name}`}>
                  <SelectValue placeholder={f.placeholder || 'Selecciona…'} />
                </SelectTrigger>
                <SelectContent>
                  {f.options.map((o) => (
                    <SelectItem key={o} value={o}>{o}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={`field-${f.name}`}
                type={f.type === 'number' ? 'number' : f.type === 'datetime' ? 'datetime-local' : f.type || 'text'}
                value={values[f.name]}
                onChange={(e) => set(f.name, e.target.value)}
                placeholder={f.placeholder}
              />
            )}

            {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving || uploading}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}