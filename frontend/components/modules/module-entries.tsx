"use client";
import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { authJson, SessionUser, uploadImage } from '@/lib/auth';
import { fmtValue, imageOf, ModField, ModuleDef, titleOf } from '@/lib/modules';

type Entry = { id: string; data: Record<string, any>; status: 'PUBLISHED' | 'PENDING' | 'REJECTED'; reviewNote: string | null; owner: string; mine: boolean; createdAt: string };
const ST: Record<Entry['status'], { t: string; c: string }> = { PUBLISHED: { t: 'Publicado', c: 'ok' }, PENDING: { t: 'Por aprobar', c: 'warn' }, REJECTED: { t: 'Requiere cambios', c: 'bad' } };

/** Registros de un módulo: formulario generado por sus campos; el admin además aprueba o pide cambios. */
export default function ModuleEntries({ user, id }: { user: SessionUser; id: string }) {
  const admin = user.role === 'ADMIN';
  const [m, setM] = useState<ModuleDef | null>(null); const [list, setList] = useState<Entry[]>([]);
  const [edit, setEdit] = useState<Entry | 'new' | null>(null); const [v, setV] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const load = useCallback(() => authJson<{ module: ModuleDef; entries: Entry[] }>(`/panel/modules/${id}/entries`).then(d => { setM(d.module); setList(d.entries); }).catch(e => setErr(e.message)), [id]);
  useEffect(() => { load(); if (new URLSearchParams(location.search).has('nuevo')) setOk('¡Módulo creado! Agrega aquí su primer registro.'); }, [load]);
  if (!m) return <p className="muted">{err || 'Cargando…'}</p>;
  const open = (e: Entry | 'new') => { setErr(''); setOk(''); setEdit(e); setV(e === 'new' ? {} : { ...e.data }); setTimeout(() => document.getElementById('mod-form')?.scrollIntoView({ behavior: 'smooth' }), 50); };
  async function save(ev: FormEvent) {
    ev.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await authJson<{ status: string }>(edit === 'new' ? `/panel/modules/${id}/entries` : `/panel/modules/${id}/entries/${(edit as Entry).id}`, { method: edit === 'new' ? 'POST' : 'PATCH', body: JSON.stringify({ data: v }) });
      setOk(r.status === 'PENDING' ? 'Guardado. El administrador lo revisará y te avisaremos por correo cuando se publique.' : 'Guardado y publicado.'); setEdit(null); load();
    } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo guardar.'); } finally { setBusy(false); }
  }
  async function del(e: Entry) { if (!confirm(`¿Borrar "${titleOf(m!, e.data)}"? No se puede deshacer.`)) return; try { await authJson(`/panel/modules/${id}/entries/${e.id}`, { method: 'DELETE' }); setOk('Registro borrado.'); load(); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo borrar.'); } }
  async function review(e: Entry, action: 'approve' | 'reject') {
    let note = ''; if (action === 'reject') { const x = prompt('¿Qué debe corregir? (se le avisa por correo)', 'Revisa la información y vuelve a enviarlo.'); if (x === null) return; note = x; }
    try { await authJson(`/admin/modules/${id}/entries/${e.id}/review`, { method: 'PATCH', body: JSON.stringify({ action, note }) }); setOk(action === 'approve' ? 'Publicado. Le avisamos por correo.' : 'Le pedimos cambios por correo.'); load(); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo.'); }
  }
  async function pick(f: ModField, file?: File) {
    if (!file) return; setBusy(true); setErr('');
    try { setV(x => ({ ...x, [f.key]: '' })); const url = await uploadImage(file, file.name); setV(x => ({ ...x, [f.key]: url })); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo subir la imagen.'); } finally { setBusy(false); }
  }
  const input = (f: ModField) => {
    const val = v[f.key] ?? '';
    const set = (x: any) => setV({ ...v, [f.key]: x });
    switch (f.type) {
      case 'textarea': return <textarea rows={5} maxLength={5000} required={f.required} value={val} onChange={e => set(e.target.value)} />;
      case 'number': case 'price': return <input type="number" step="any" required={f.required} value={val} onChange={e => set(e.target.value)} />;
      case 'date': return <input type="date" required={f.required} value={val} onChange={e => set(e.target.value)} />;
      case 'select': return <select required={f.required} value={val} onChange={e => set(e.target.value)}><option value="">Elige…</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>;
      case 'boolean': return <label className="check"><input type="checkbox" checked={!!v[f.key]} onChange={e => set(e.target.checked)} /> Sí</label>;
      case 'image': return <div className="mo-img">{val ? <img src={val} alt="" /> : <span className="muted small">Sin imagen</span>}
        <label className="button button-outline btn-sm">{val ? 'Cambiar' : 'Subir imagen'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => pick(f, e.target.files?.[0])} /></label>
        {val && <button type="button" className="inline-link red" onClick={() => set('')}>Quitar</button>}</div>;
      case 'link': return <input type="url" placeholder="https://" maxLength={300} required={f.required} value={val} onChange={e => set(e.target.value)} />;
      case 'phone': return <input type="tel" placeholder="10 dígitos" maxLength={25} required={f.required} value={val} onChange={e => set(e.target.value)} />;
      case 'email': return <input type="email" maxLength={190} required={f.required} value={val} onChange={e => set(e.target.value)} />;
      default: return <input maxLength={200} required={f.required} value={val} onChange={e => set(e.target.value)} />;
    }
  };
  const pending = list.filter(e => e.status === 'PENDING');
  return <>
    <div className="adm-top"><div><h1>{m.icon} {m.name}</h1><p className="adm-date">{admin ? 'Agrega, edita y aprueba los registros de este módulo.' : 'Lo que agregues pasa por la aprobación del administrador antes de publicarse.'}</p></div>
      <div className="adm-top-acts">{m.enabled && <Link className="button button-outline" href={`/${m.slug}`} target="_blank"><ExternalLink size={15} aria-hidden /> Ver página</Link>}
        {admin && <Link className="button button-outline" href={`/panel/admin/modulos/${m.id}`}>Editar módulo</Link>}
        <button type="button" className="button button-navy" onClick={() => open('new')}><Plus size={16} aria-hidden /> Agregar</button></div></div>
    {err && <div className="notice" role="alert">{err}</div>}
    {ok && <div className="notice ok" role="status">{ok}</div>}
    {admin && pending.length > 0 && <div className="notice">Tienes {pending.length} registro{pending.length === 1 ? '' : 's'} por aprobar.</div>}
    {edit && <form id="mod-form" className="adm-card adm-pad mo-form" onSubmit={save}>
      <h3>{edit === 'new' ? 'Nuevo registro' : `Editar · ${titleOf(m, (edit as Entry).data)}`}</h3>
      {m.fields.map(f => <div key={f.key} className="mo-row"><span className="me-lbl">{f.label}{f.required ? ' *' : ''}</span>{input(f)}</div>)}
      <div className="me-acts"><button className="button button-navy" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button><button type="button" className="inline-link" onClick={() => setEdit(null)}>Cancelar</button></div>
    </form>}
    {list.length === 0 ? <div className="adm-empty">Aún no hay registros. Presiona “Agregar” para crear el primero.</div>
      : <div className="adm-card">{list.map(e => <div key={e.id} className="mo-item">
        {imageOf(m, e.data) ? <img src={imageOf(m, e.data)!} alt="" /> : <span className="mo-noimg" aria-hidden>{m.icon}</span>}
        <div className="mo-info"><b>{titleOf(m, e.data)}</b>
          <small className="muted">{m.fields.slice(1).filter(f => ['select', 'date', 'price', 'text'].includes(f.type) && e.data[f.key]).slice(0, 2).map(f => fmtValue(f, e.data[f.key])).join(' · ')}{admin ? ` · por ${e.owner}` : ''}</small>
          {e.status === 'REJECTED' && e.reviewNote && <small className="bad-text">Qué corregir: {e.reviewNote}</small>}</div>
        <i className={`status-pill ${ST[e.status].c}`}>{ST[e.status].t}</i>
        <span className="mo-acts">
          {admin && e.status === 'PENDING' && <><button type="button" className="button button-navy btn-sm" onClick={() => review(e, 'approve')}>Aprobar</button><button type="button" className="button button-outline btn-sm" onClick={() => review(e, 'reject')}>Pedir cambios</button></>}
          {(admin || e.mine) && <><button type="button" className="adm-dots" onClick={() => open(e)} aria-label="Editar"><Pencil size={15} /></button><button type="button" className="adm-dots" onClick={() => del(e)} aria-label="Borrar"><Trash2 size={15} /></button></>}
        </span>
      </div>)}</div>}
  </>;
}
