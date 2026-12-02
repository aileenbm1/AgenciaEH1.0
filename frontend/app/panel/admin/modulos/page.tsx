"use client";
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import ProtectedPanel from '@/components/protected-panel';
import AdminShell from '@/components/admin/admin-shell';
import { refreshPending } from '@/components/admin/use-pending';
import { authJson, SessionUser } from '@/lib/auth';
import { ModuleDef, PLACEMENT_LABEL } from '@/lib/modules';

type Data = { modules: (ModuleDef & { published: number; pending: number })[]; presets: { key: string; name: string; icon: string; description: string; active: boolean; created: boolean }[] };

/** Admin → Módulos: activar módulos listos o crear uno propio (sin programar). */
function Modulos({ user }: { user: SessionUser }) {
  const [d, setD] = useState<Data | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(() => authJson<Data>('/admin/modules').then(setD).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  async function preset(p: Data['presets'][number]) {
    setBusy(p.key); setErr('');
    try {
      const mod = d!.modules.find(x => x.preset === p.key);
      if (mod) await authJson(`/admin/modules/${mod.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !p.active }) });
      else await authJson('/admin/modules', { method: 'POST', body: JSON.stringify({ preset: p.key }) });
      await load(); refreshPending();
    } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo.'); } finally { setBusy(''); }
  }
  async function remove(m: ModuleDef & { published: number }) {
    if (!confirm(`¿Borrar el módulo "${m.name}" y sus ${m.published} registros? No se puede deshacer. Si solo quieres ocultarlo, mejor apágalo.`)) return;
    try { await authJson(`/admin/modules/${m.id}`, { method: 'DELETE' }); load(); refreshPending(); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo borrar.'); }
  }
  return <AdminShell user={user} active="modulos">
    <div className="adm-top"><div><h1>Módulos</h1><p className="adm-date">Agrega secciones nuevas al sitio sin programar: activa una lista o crea la tuya con sus campos.</p></div>
      <div className="adm-top-acts"><Link className="button button-navy" href="/panel/admin/modulos/nuevo"><Plus size={16} aria-hidden /> Crear módulo propio</Link></div></div>
    {err && <div className="notice" role="alert">{err}</div>}
    {!d ? <p className="muted">Cargando…</p> : <>
      <section className="adm-sec"><div className="adm-sec-h"><h2>Listos para activar</h2></div>
        <div className="mm-presets">{d.presets.map(p => <div key={p.key} className={`mm-preset${p.active ? ' on' : ''}`}>
          <div className="mm-preset-h"><b>{p.icon} {p.name}</b>
            <button type="button" role="switch" aria-checked={p.active} aria-label={`${p.active ? 'Apagar' : 'Activar'} ${p.name}`} className={`mm-sw${p.active ? ' on' : ''}`} disabled={busy === p.key} onClick={() => preset(p)} /></div>
          <span className="muted small">{p.description}</span>
        </div>)}</div>
        <p className="muted small">Apagar un módulo no borra sus registros: solo deja de verse en el sitio.</p></section>
      <section className="adm-sec"><div className="adm-sec-h"><h2>Tus módulos {d.modules.length > 0 && <em className="count">{d.modules.length}</em>}</h2></div>
        {d.modules.length === 0 ? <div className="adm-empty">Aún no hay módulos. Activa uno de arriba o crea el tuyo.</div>
          : <div className="adm-card">{d.modules.map(m => <div key={m.id} className="mo-item">
            <span className="mo-noimg" aria-hidden>{m.icon}</span>
            <div className="mo-info"><b>{m.name} {!m.enabled && <i className="status-pill neutral">Apagado</i>}</b>
              <small className="muted">/{m.slug} · {m.published} publicado{m.published === 1 ? '' : 's'}{m.placements.length ? ` · ${m.placements.map(p => PLACEMENT_LABEL[p]).join(', ')}` : ''}</small></div>
            {m.pending > 0 && <i className="status-pill warn">{m.pending} por aprobar</i>}
            <span className="mo-acts"><Link className="button button-navy btn-sm" href={`/panel/admin/modulos/${m.id}/registros`}>Registros</Link><Link className="button button-outline btn-sm" href={`/panel/admin/modulos/${m.id}`}>Editar</Link><button type="button" className="inline-link red" onClick={() => remove(m)}>Borrar</button></span>
          </div>)}</div>}
      </section>
    </>}
  </AdminShell>;
}
export default function Page() { return <ProtectedPanel allowed={['ADMIN']}>{user => <Modulos user={user} />}</ProtectedPanel>; }
