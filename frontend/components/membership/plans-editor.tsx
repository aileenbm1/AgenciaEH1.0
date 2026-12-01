"use client";
import { FormEvent, useEffect, useState } from 'react';
import { authJson } from '@/lib/auth';

export type PlanKey = 'MONTHLY' | 'SEMIANNUAL' | 'ANNUAL';
export type Plans = Record<PlanKey, { enabled: boolean; price: number; label: string; months: number }>;
export const PLAN_ORDER: PlanKey[] = ['MONTHLY', 'SEMIANNUAL', 'ANNUAL'];

/** Admin: planes de membresía (mensual, semestral, anual) con su precio y si se ofrecen. */
export default function PlansEditor() {
  const [p, setP] = useState<Plans | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { authJson<Plans>('/admin/membership/plans').then(setP).catch(e => setMsg({ ok: false, t: e.message })); }, []);
  if (!p) return msg ? <div className="notice">{msg.t}</div> : null;
  const set = (k: PlanKey, v: Partial<Plans[PlanKey]>) => setP({ ...p, [k]: { ...p[k], ...v } });
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { setP(await authJson<Plans>('/admin/membership/plans', { method: 'PUT', body: JSON.stringify(p) })); setMsg({ ok: true, t: 'Planes guardados. Así los ven los anunciantes en “Mi membresía”.' }); }
    catch (x) { setMsg({ ok: false, t: x instanceof Error ? x.message : 'No se pudo guardar.' }); } finally { setBusy(false); }
  }
  const monthly = p.MONTHLY.price;
  return <form className="adm-card adm-pad mp-edit" onSubmit={save}>
    <div className="mp-grid">{PLAN_ORDER.map(k => {
      const save12 = monthly > 0 && p[k].months > 1 && p[k].price > 0 ? monthly * p[k].months - p[k].price : 0;
      return <label key={k} className={`mp-plan${p[k].enabled ? ' on' : ''}`}>
        <span className="mp-top"><b>{p[k].label}</b><span className="check"><input type="checkbox" checked={p[k].enabled} onChange={e => set(k, { enabled: e.target.checked })} /> Se ofrece</span></span>
        <span className="mp-price">$<input type="number" min={0} step={1} value={p[k].price || ''} onChange={e => set(k, { price: Number(e.target.value) })} placeholder="0" aria-label={`Precio ${p[k].label}`} /> <small>{p[k].months === 1 ? '/ mes' : `/ ${p[k].months} meses`}</small></span>
        {save12 > 0 && <small className="ok-text">Ahorra ${save12.toLocaleString('es-MX')} contra el mensual</small>}
      </label>;
    })}</div>
    <div className="mp-acts"><button className="button button-navy" disabled={busy}>{busy ? 'Guardando…' : 'Guardar planes'}</button>{msg && <span className={msg.ok ? 'ok-text' : 'bad-text'} role="status">{msg.t}</span>}</div>
  </form>;
}
