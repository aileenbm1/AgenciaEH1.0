"use client";
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { authJson } from '@/lib/auth';
import { CONTRIB_LABEL, FIELD_LABEL, FieldType, ModField, ModuleDef, Placement, PLACEMENT_LABEL } from '@/lib/modules';

const ICONS = ['🧩', '📰', '⭐', '🧰', '🏗', '🏷', '📝', '💼', '🎓', '🏦', '🛠', '📍', '📣', '🏡', '🤝', '📅'];
const blankField = (): ModField => ({ key: '', label: '', type: 'text', required: false, options: [], filter: false });
export const blankModule = (): Omit<ModuleDef, 'id'> => ({ slug: '', name: '', icon: '🧩', description: '', preset: null, enabled: true, placements: ['menu'], contributors: [],
  fields: [{ ...blankField(), label: 'Título', required: true }, { ...blankField(), label: 'Foto', type: 'image' }, { ...blankField(), label: 'Descripción', type: 'textarea' }] });
const slugify = (v: string) => v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

/** Editor de un módulo: nombre, campos (tipos fijos), dónde aparece y quién agrega registros. Sin código. */
export default function ModuleEditor({ initial, id }: { initial: Omit<ModuleDef, 'id'>; id?: string }) {
  const router = useRouter();
  const [m, setM] = useState(initial);
  const [opts, setOpts] = useState<string[]>(initial.fields.map(f => f.options.join(', ')));
  const [slugTouched, setSlugTouched] = useState(!!id);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const setF = (i: number, v: Partial<ModField>) => setM({ ...m, fields: m.fields.map((f, j) => (j === i ? { ...f, ...v } : f)) });
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= m.fields.length) return; const f = [...m.fields]; [f[i], f[j]] = [f[j], f[i]]; const o = [...opts]; [o[i], o[j]] = [o[j], o[i]]; setM({ ...m, fields: f }); setOpts(o); };
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(''); setOk('');
    const body = { ...m, fields: m.fields.map((f, i) => ({ ...f, options: f.type === 'select' ? opts[i].split(',').map(s => s.trim()).filter(Boolean) : [] })) };
    try {
      const saved = await authJson<ModuleDef>(id ? `/admin/modules/${id}` : '/admin/modules', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      if (!id) { router.push(`/panel/admin/modulos/${saved.id}/registros?nuevo=1`); return; }
      setM(saved); setOpts(saved.fields.map(f => f.options.join(', '))); setOk('Módulo guardado.');
    } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo guardar.'); } finally { setBusy(false); }
  }
  return <form className="me-form" onSubmit={save}>
    <div className="me-two">
      <section className="adm-card adm-pad"><h3>1. Nombre</h3>
        <label>Nombre<input required minLength={2} maxLength={80} value={m.name} onChange={e => setM({ ...m, name: e.target.value, slug: slugTouched ? m.slug : slugify(e.target.value) })} placeholder="Ej. Proveedores recomendados" /></label>
        <label>Dirección web<span className="me-slug"><small>micasa…/</small><input required maxLength={60} value={m.slug} onChange={e => { setSlugTouched(true); setM({ ...m, slug: slugify(e.target.value) }); }} placeholder="proveedores" /></span></label>
        <label>Descripción corta (opcional)<input maxLength={300} value={m.description} onChange={e => setM({ ...m, description: e.target.value })} placeholder="Se muestra arriba de la página" /></label>
        <span className="me-lbl">Ícono</span><div className="me-icons">{ICONS.map(ic => <button key={ic} type="button" className={m.icon === ic ? 'on' : ''} onClick={() => setM({ ...m, icon: ic })} aria-label={`Ícono ${ic}`}>{ic}</button>)}</div>
      </section>
      <section className="adm-card adm-pad"><h3>3. Dónde aparece</h3>
        <div className="me-chips">{(Object.keys(PLACEMENT_LABEL) as Placement[]).map(p => <label key={p} className={`check me-chip${m.placements.includes(p) ? ' on' : ''}`}><input type="checkbox" checked={m.placements.includes(p)} onChange={() => setM({ ...m, placements: toggle(m.placements, p) })} />{PLACEMENT_LABEL[p]}</label>)}</div>
        <small className="muted">Siempre tiene su propia página en la dirección web de arriba.</small>
        <h3 style={{ marginTop: 16 }}>4. Quién puede agregar registros</h3>
        <div className="me-chips"><span className="me-chip on fixed">Administrador</span>{Object.keys(CONTRIB_LABEL).map(r => <label key={r} className={`check me-chip${m.contributors.includes(r) ? ' on' : ''}`}><input type="checkbox" checked={m.contributors.includes(r)} onChange={() => setM({ ...m, contributors: toggle(m.contributors, r) })} />{CONTRIB_LABEL[r]}</label>)}</div>
        <small className="muted">Lo que agreguen asesores, agencias o desarrolladoras pasa por tu aprobación antes de publicarse.</small>
        <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={m.enabled} onChange={e => setM({ ...m, enabled: e.target.checked })} /> Módulo activo (visible en el sitio)</label>
      </section>
    </div>
    <section className="adm-card adm-pad"><h3>2. Campos de cada registro</h3>
      <p className="muted small">El primer campo es el título de cada registro y debe ser de texto. La primera imagen se usa como foto de la tarjeta.</p>
      {m.fields.map((f, i) => <div key={i} className="me-field">
        <span className="me-moves"><button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp size={14} /></button><button type="button" onClick={() => move(i, 1)} disabled={i === m.fields.length - 1} aria-label="Bajar"><ArrowDown size={14} /></button></span>
        <input required maxLength={60} value={f.label} onChange={e => setF(i, { label: e.target.value })} placeholder="Nombre del campo" aria-label={`Nombre del campo ${i + 1}`} />
        <select value={f.type} onChange={e => setF(i, { type: e.target.value as FieldType })} aria-label={`Tipo del campo ${i + 1}`}>{(Object.keys(FIELD_LABEL) as FieldType[]).map(t => <option key={t} value={t}>{FIELD_LABEL[t]}</option>)}</select>
        <label className="check"><input type="checkbox" checked={f.required} onChange={e => setF(i, { required: e.target.checked })} /> Obligatorio</label>
        <button type="button" className="me-del" onClick={() => { setM({ ...m, fields: m.fields.filter((_, j) => j !== i) }); setOpts(opts.filter((_, j) => j !== i)); }} disabled={m.fields.length === 1} aria-label="Quitar campo"><Trash2 size={15} /></button>
        {f.type === 'select' && <div className="me-opts"><input value={opts[i] || ''} onChange={e => { const o = [...opts]; o[i] = e.target.value; setOpts(o); }} placeholder="Opciones separadas por comas: Notaría, Mudanza, Avalúo" aria-label="Opciones" />
          <label className="check"><input type="checkbox" checked={f.filter} onChange={e => setF(i, { filter: e.target.checked })} /> Usar como filtro en la página</label></div>}
      </div>)}
      {m.fields.length < 20 && <button type="button" className="button button-outline btn-sm" onClick={() => { setM({ ...m, fields: [...m.fields, blankField()] }); setOpts([...opts, '']); }}><Plus size={15} aria-hidden /> Agregar campo</button>}
    </section>
    {err && <div className="notice" role="alert">{err}</div>}
    {ok && <div className="notice ok" role="status">{ok}</div>}
    <div className="me-acts"><button className="button button-navy" disabled={busy}>{busy ? 'Guardando…' : id ? 'Guardar cambios' : 'Crear módulo'}</button></div>
  </form>;
}
