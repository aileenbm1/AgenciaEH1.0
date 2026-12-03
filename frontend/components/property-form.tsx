"use client";
import { mxn } from '@/lib/data';
import VideoField from '@/components/video-field';
import { FormEvent, useEffect, useState } from 'react';
import { authJson } from '@/lib/auth';
import { CATEGORIES, categoryFor, MUNICIPALITIES, PROPERTY_TYPES } from '@/lib/roles';
import { CustomField } from '@/lib/properties';
import PhotoUploader, { Photo } from './photo-uploader';
import LocationPicker from './location-picker';

export type EditableProperty = {
  id: string; title: string; description?: string | null; operation: 'RENT' | 'SALE' | 'BOTH'; price: number | string; rentPrice?: number | string | null; priceMode?: 'SHOW' | 'FROM' | 'HIDE'; priceSuffix?: string | null; videoUrl?: string | null;
  category?: string | null; municipality: string; neighborhood?: string | null; propertyType: string; bedrooms?: number | null; bathrooms?: number | null;
  landArea?: number | string | null; builtArea?: number | string | null; availableFrom?: string | null; status: string;
  latitude?: number | null; longitude?: number | null; showExactLocation?: boolean; ownerId?: string;
  images: { url: string; label?: string | null }[]; custom?: Record<string, string>;
};

/** Etiquetas listas para elegir después del precio. */
/** Lee un número escrito como "120", "120 m2", "1,250.5 m²" o "120.5"; si no hay número, devuelve null (se guarda vacío). */
export const readArea = (v: string): number | null => { const t = String(v || '').replace(/m(ts?|²|2)\.?/gi, '').replace(/\s/g, ''); if (!t) return null; const c = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'); const n = Number(c); return Number.isFinite(n) && n >= 0 ? n : null; };
const SUFFIXES = ['/ mes', '/ mensual', 'MXN', 'moneda nacional', '/ noche', '/ m²', '+ IVA', 'USD'];
const suffixToForm = (v?: string | null) => v === null || v === undefined ? { suffixPick: 'auto', suffixText: '' } : v === '' ? { suffixPick: 'none', suffixText: '' } : SUFFIXES.includes(v) ? { suffixPick: v, suffixText: '' } : { suffixPick: 'custom', suffixText: v };
const formToSuffix = (pick: string, text: string): string | null => pick === 'auto' ? null : pick === 'none' ? '' : pick === 'custom' ? text.trim().slice(0, 40) : pick;
const blank = { title: '', description: '', operation: 'SALE', priceMode: 'SHOW', suffixPick: 'auto', suffixText: '', price: '', rentPrice: '', category: '', municipality: 'León', neighborhood: '', propertyType: 'Casa', bedrooms: '3', bathrooms: '2', landArea: '', builtArea: '', availableFrom: '' };
const toForm = (p: EditableProperty) => ({
  title: p.title, description: p.description || '', operation: p.operation, priceMode: p.priceMode || 'SHOW', ...suffixToForm(p.priceSuffix), price: Number(p.price) > 0 ? String(p.price) : '', rentPrice: p.rentPrice ? String(p.rentPrice) : '',
  category: p.category || '', municipality: p.municipality, neighborhood: p.neighborhood || '', propertyType: p.propertyType,
  bedrooms: p.bedrooms != null ? String(p.bedrooms) : '', bathrooms: p.bathrooms != null ? String(p.bathrooms) : '',
  landArea: p.landArea ? String(Number(p.landArea)) : '', builtArea: p.builtArea ? String(Number(p.builtArea)) : '', availableFrom: p.availableFrom || '',
});

/** Crear o editar una propiedad: datos, venta y/o renta, categoría, campos personalizados y fotos con etiqueta. */
export default function PropertyForm({ property, onDone, onCancel, admin = false }: { property?: EditableProperty; onDone: (msg: string) => void; onCancel: () => void; admin?: boolean }) {
  // Administrador: elige a nombre de qué agencia, desarrolladora o agente queda la propiedad.
  const [owners, setOwners] = useState<{ id: string; role: string; name: string; agency: string | null }[]>([]);
  const [ownerId, setOwnerId] = useState(property?.ownerId || '');
  useEffect(() => { if (admin) authJson<{ id: string; role: string; name: string; agency: string | null }[]>('/users/publishers').then(setOwners).catch(() => {}); }, [admin]);
  const [form, setForm] = useState(property ? toForm(property) : blank);
  const [photos, setPhotos] = useState<Photo[]>(property ? property.images.map(i => ({ url: i.url, label: i.label || '' })) : []);
  const [video, setVideo] = useState(property?.videoUrl || '');
  const [custom, setCustom] = useState<Record<string, string>>(property?.custom || {});
  const [fields, setFields] = useState<CustomField[]>([]);
  const [loc, setLoc] = useState({ latitude: property?.latitude ?? null, longitude: property?.longitude ?? null, showExactLocation: !!property?.showExactLocation });
  // Renta en línea tipo Airbnb: precios opcionales por noche y por semana (la renta por mes usa la renta mensual).
  const [stay, setStay] = useState({ night: '', week: '' });
  useEffect(() => { if (property && property.operation !== 'SALE') authJson<{ modes: string[]; nightPrice: number | null; weekPrice: number | null }>(`/reservations/settings/${property.id}`).then(x => setStay({ night: x.modes.includes('NIGHTLY') && x.nightPrice ? String(x.nightPrice) : '', week: x.modes.includes('WEEKLY') && x.weekPrice ? String(x.weekPrice) : '' })).catch(() => {}); }, [property]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { fetch('/api/v1/custom-fields').then(r => r.ok ? r.json() : []).then(setFields).catch(() => {}); }, []);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));
  const isRent = form.operation === 'RENT', both = form.operation === 'BOTH';
  const editingPublished = property?.status === 'PUBLISHED';

  async function save(e: FormEvent) {
    e.preventDefault(); setError('');
    if (admin && !ownerId) { setError('Elige a nombre de quién queda la propiedad.'); return; }
    if (editingPublished && !admin && !confirm('Al guardar, la propiedad sale del catálogo y vuelve a revisión hasta que el administrador la apruebe. ¿Continuar?')) return;
    setBusy(true);
    const num = (v: string) => v === '' ? undefined : Number(v);
    const payload = {
      title: form.title, description: form.description, operation: form.operation, priceMode: form.priceMode, priceSuffix: formToSuffix(form.suffixPick, form.suffixText), price: form.price === '' ? 0 : Number(form.price),
      rentPrice: both ? (Number(form.rentPrice) > 0 ? Number(form.rentPrice) : null) : undefined, category: form.category || categoryFor(form.propertyType),
      municipality: form.municipality, neighborhood: form.neighborhood, propertyType: form.propertyType,
      bedrooms: num(form.bedrooms), bathrooms: num(form.bathrooms), landArea: readArea(form.landArea), builtArea: readArea(form.builtArea),
      availableFrom: (isRent || both) && form.availableFrom ? form.availableFrom : undefined,
      images: photos.map(p => p.url), imageLabels: photos.map(p => p.label || ''), videoUrl: video || null, custom, ...loc, ...(admin ? { ownerId } : {}),
    };
    try {
      const saved = await authJson<{ id: string }>(property ? `/properties/${property.id}` : '/properties', { method: property ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      // Modalidades de renta en línea: por mes siempre; por noche y por semana si se indicó precio.
      if (isRent || both) {
        const cur = await authJson<Record<string, unknown> & { modes: string[] }>(`/reservations/settings/${saved.id}`);
        const modes = [...(stay.night ? ['NIGHTLY'] : []), ...(stay.week ? ['WEEKLY'] : []), 'MONTHLY'];
        await authJson(`/reservations/settings/${saved.id}`, { method: 'PUT', body: JSON.stringify({ ...cur, enabled: !!cur.enabled || !!stay.night || !!stay.week, modes, nightPrice: stay.night || null, weekPrice: stay.week || null }) });
      }
      onDone(admin ? (property ? `Cambios guardados en "${form.title}".` : 'Propiedad guardada como borrador. Presiona "Publicar" para que aparezca en el catálogo.') : property ? `Cambios guardados en "${form.title}". Quedó como borrador: envíala a revisión cuando esté lista.` : 'Borrador guardado. Cuando esté listo, presiona "Enviar a revisión" para que un administrador lo apruebe.');
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar.'); }
    finally { setBusy(false); }
  }

  const group = (role: string) => owners.filter(o => o.role === role);
  return <form onSubmit={save} className="property-form">
    {admin && <label className="owner-pick">Publicar a nombre de
      <select required value={ownerId} onChange={e => setOwnerId(e.target.value)}>
        <option value="">Elige agencia, desarrolladora o agente…</option>
        {group('AGENCY').length > 0 && <optgroup label="Agencias">{group('AGENCY').map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>}
        {group('DEVELOPER').length > 0 && <optgroup label="Desarrolladoras">{group('DEVELOPER').map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>}
        {group('AGENT').length > 0 && <optgroup label="Agentes">{group('AGENT').map(o => <option key={o.id} value={o.id}>{o.name}{o.agency ? ` · ${o.agency}` : ' · independiente'}</option>)}</optgroup>}
      </select>
      <small className="muted">Los prospectos y reservas de esta propiedad le llegarán a esa cuenta. {owners.length === 0 ? 'Aún no hay cuentas: créalas en tu panel, en “Crear cuentas”.' : ''}</small>
    </label>}
    <label>Título<input required minLength={8} maxLength={180} value={form.title} onChange={set('title')} placeholder="Casa con jardín en zona norte" /></label>
    <label>Descripción<textarea required minLength={30} rows={4} value={form.description} onChange={set('description')} placeholder="Describe el inmueble, su estado y principales ventajas (mínimo 30 caracteres)." /></label>
    <div className="form-grid">
      <label>Operación<select value={form.operation} onChange={set('operation')}><option value="SALE">Venta</option><option value="RENT">Renta</option><option value="BOTH">Venta y renta</option></select></label>
      <label>Cómo mostrar el precio<select value={form.priceMode} onChange={set('priceMode')}><option value="SHOW">Mostrar el precio</option><option value="FROM">Mostrar “Desde $…”</option><option value="HIDE">Precio a consultar (no se publica)</option></select></label>
      <label>{isRent ? 'Renta mensual (MXN)' : 'Precio de venta (MXN)'} · opcional<input type="number" min="0" step="any" value={form.price} onChange={set('price')} placeholder={form.priceMode === 'HIDE' ? 'Solo lo ves tú (opcional)' : 'Vacío o 0 = “Precio a consultar”'} /></label>
      {form.priceMode !== 'HIDE' && <label>Etiqueta después del precio<select value={form.suffixPick} onChange={set('suffixPick')}>
        <option value="auto">Automática ({isRent ? '/ mes' : 'MXN'})</option>{SUFFIXES.map(x => <option key={x} value={x}>{x}</option>)}<option value="none">Sin etiqueta</option><option value="custom">Otra (escríbela)…</option></select>
        {form.suffixPick === 'custom' && <input maxLength={40} value={form.suffixText} onChange={set('suffixText')} placeholder="Ej. / m² · + IVA · USD" style={{ marginTop: 6 }} />}
        <small className="muted">Se verá así: <b>{form.priceMode === 'FROM' ? 'Desde ' : ''}{Number(form.price) > 0 ? mxn(Number(form.price)) : '$0'} {formToSuffix(form.suffixPick, form.suffixText) ?? (isRent ? '/ mes' : 'MXN')}</b></small></label>}
      {both && <label>Renta mensual (MXN) · opcional<input type="number" min="0" step="any" value={form.rentPrice} onChange={set('rentPrice')} placeholder="Vacío = no se muestra" /></label>}
      {form.priceMode === 'HIDE' && <p className="muted small form-span">En la ficha y la fanpage dirá “Precio a consultar” con un botón “Pídeme el precio” que te llega como mensaje. No aparecerá en los filtros por precio.</p>}
      {(isRent || both) && <label>Disponible a partir de<input type="date" value={form.availableFrom} onChange={set('availableFrom')} /></label>}
      {(isRent || both) && <label>Precio por noche (opcional)<input type="number" min="1" value={stay.night} onChange={e => setStay({ ...stay, night: e.target.value })} placeholder="Tipo Airbnb" /></label>}
      {(isRent || both) && <label>Precio por semana (opcional)<input type="number" min="1" value={stay.week} onChange={e => setStay({ ...stay, week: e.target.value })} placeholder="Estancias de 7 noches" /></label>}
      <label>Tipo de inmueble<select value={form.propertyType} onChange={set('propertyType')}>{PROPERTY_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Categoría<select value={form.category || categoryFor(form.propertyType)} onChange={set('category')}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Municipio<select value={form.municipality} onChange={set('municipality')}>{MUNICIPALITIES.map(m => <option key={m}>{m}</option>)}</select></label>
      <label>Colonia<input value={form.neighborhood} onChange={set('neighborhood')} /></label>
      <label>Recámaras<input type="number" min="0" max="30" value={form.bedrooms} onChange={set('bedrooms')} /></label>
      <label>Baños<input type="number" min="0" max="30" value={form.bathrooms} onChange={set('bathrooms')} /></label>
      <label>Terreno m² (opcional)<input inputMode="decimal" maxLength={20} value={form.landArea} onChange={set('landArea')} placeholder="Ej. 160" />
        {form.landArea.trim() && readArea(form.landArea) === null && <small className="muted">No es un número: se guardará vacío.</small>}</label>
      <label>Construcción m² (opcional)<input inputMode="decimal" maxLength={20} value={form.builtArea} onChange={set('builtArea')} placeholder="Ej. 120" />
        {form.builtArea.trim() && readArea(form.builtArea) === null && <small className="muted">No es un número: se guardará vacío.</small>}</label>
      {fields.map(f => <label key={f.id}>{f.label}{f.required ? ' *' : ''}
        {f.type === 'SELECT' ? <select value={custom[f.key] || ''} onChange={e => setCustom(c => ({ ...c, [f.key]: e.target.value }))}><option value="">—</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>
          : f.type === 'BOOLEAN' ? <select value={custom[f.key] || ''} onChange={e => setCustom(c => ({ ...c, [f.key]: e.target.value }))}><option value="">—</option><option value="1">Sí</option><option value="0">No</option></select>
          : <input type="text" inputMode={f.type === 'NUMBER' ? 'decimal' : undefined} maxLength={500} value={custom[f.key] || ''} onChange={e => setCustom(c => ({ ...c, [f.key]: e.target.value }))} />}
      </label>)}
    </div>
    <LocationPicker value={loc} onChange={setLoc} hint={[form.neighborhood, form.municipality, 'Guanajuato'].filter(Boolean).join(', ')} />
    <PhotoUploader value={photos} onChange={setPhotos} onBusyChange={setUploading} />
    <div className="form-video"><VideoField value={video} onChange={setVideo} label="Video o recorrido de la propiedad (opcional)" /></div>
    {(isRent || both) && <small className="muted">Las rentas se reservan <b>en línea</b>: por mes con la renta mensual y, si pones precio, también por noche y por semana. El pago es por transferencia o en efectivo. Temporadas, mínimos y fechas bloqueadas se ajustan en “Reservas y calendario”.</small>}
    <small className="muted">Para enviar a revisión se necesita al menos una foto{fields.some(f => f.required) ? ' y los campos marcados con *' : ''}. Etiqueta una foto como <b>Plano</b> para mostrarla en la sección "Plano de planta".</small>
    {error && <div className="notice" role="alert">{error}</div>}
    <div className="property-actions">
      <button className="button button-navy" disabled={busy || uploading}>{busy ? 'Guardando…' : uploading ? 'Esperando fotos…' : property ? 'Guardar cambios' : 'Guardar borrador'}</button>
      <button type="button" className="button button-ghost" onClick={onCancel}>Cancelar</button>
    </div>
  </form>;
}
