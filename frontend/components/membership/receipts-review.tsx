"use client";
import { useCallback, useEffect, useState } from 'react';
import { authFetch, authJson } from '@/lib/auth';
import { mxn } from '@/lib/data';
import { ROLES } from '@/lib/roles';
import { refreshPending } from '@/components/admin/use-pending';

type Rec = { id: string; fullName: string; email: string; role: string; planLabel: string; amount: number; createdAt: string };
const when = (d: string) => new Date(d).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Admin: comprobantes de membresía por revisar. Aprobar registra el pago y activa la membresía. */
export default function ReceiptsReview({ onChange }: { onChange?: () => void }) {
  const [list, setList] = useState<Rec[] | null>(null); const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const load = useCallback(() => authJson<Rec[]>('/admin/membership/receipts').then(setList).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  async function view(r: Rec) {
    const res = await authFetch(`/admin/membership/receipts/${r.id}/file`); if (!res.ok) { setMsg({ ok: false, t: 'No se pudo abrir el comprobante.' }); return; }
    const url = URL.createObjectURL(await res.blob()); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function act(r: Rec, action: 'approve' | 'reject') {
    let reason = '';
    if (action === 'reject') { const x = prompt('¿Por qué no corresponde? (se le avisa por correo)', 'El monto o la cuenta no coinciden'); if (x === null) return; reason = x; }
    setBusy(r.id); setMsg(null);
    try {
      const d = await authJson<{ periodEnd?: string }>(`/admin/membership/receipts/${r.id}`, { method: 'PATCH', body: JSON.stringify({ action, reason }) });
      setMsg({ ok: true, t: action === 'approve' ? `Membresía de ${r.fullName} activa hasta el ${d.periodEnd ? new Date(d.periodEnd + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''}. Le avisamos por correo.` : `Le avisamos a ${r.fullName} que revise su comprobante.` });
      load(); refreshPending(); onChange?.();
    } catch (x) { setMsg({ ok: false, t: x instanceof Error ? x.message : 'No se pudo completar.' }); } finally { setBusy(''); }
  }
  if (!list) return null;
  return <section className="adm-sec"><div className="adm-sec-h"><h2>Comprobantes por revisar {list.length > 0 && <em className="count">{list.length}</em>}</h2></div>
    {msg && <div className={`notice${msg.ok ? ' ok' : ''}`} role="status">{msg.t}</div>}
    {list.length === 0 ? <div className="adm-card adm-pad muted">No hay comprobantes pendientes. Cuando un anunciante suba el suyo desde “Mi membresía”, aparecerá aquí y te avisaremos por correo.</div>
      : <div className="adm-card">{list.map(r => <div key={r.id} className="mr-row">
        <span><b>{r.fullName}</b> <small className="muted">· {ROLES[r.role as keyof typeof ROLES]?.label || r.role}</small><br /><small>Plan {r.planLabel.toLowerCase()} · <b>{mxn(r.amount)}</b> · {when(r.createdAt)} · <button type="button" className="inline-link" onClick={() => view(r)}>Ver comprobante</button></small></span>
        <span className="mr-acts"><button type="button" className="button button-navy btn-sm" disabled={busy === r.id} onClick={() => act(r, 'approve')}>Aprobar y activar</button><button type="button" className="button button-outline btn-sm" disabled={busy === r.id} onClick={() => act(r, 'reject')}>No corresponde</button></span>
      </div>)}</div>}
  </section>;
}
