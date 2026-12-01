"use client";
import { FormEvent, useEffect, useRef, useState } from 'react';
import ProtectedPanel from '@/components/protected-panel';
import PublisherShell from '@/components/publisher/publisher-shell';
import { refreshPublisherPending } from '@/components/publisher/use-publisher-pending';
import { authFetch, authJson, SessionUser } from '@/lib/auth';
import { mxn } from '@/lib/data';
import { PLAN_ORDER, PlanKey, Plans } from '@/components/membership/plans-editor';

type M = {
  status: 'none' | 'active' | 'expiring' | 'expired'; blocked: boolean; viaAgency: string | null; plan: string | null; periodEnd: string | null; daysLeft: number | null; reference: string;
  history: { plan: string; amount: number; method: string; paidAt: string; periodStart: string; periodEnd: string }[];
  receipts: { id: string; planLabel: string; amount: number; status: 'PENDING' | 'APPROVED' | 'REJECTED'; note: string | null; createdAt: string }[];
  plans: Plans;
  payInfo: { bank: string | null; clabe: string | null; holder: string | null; notes: string | null; amount: string | null; whatsapp: string | null };
};
const day = (d: string) => new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const METHOD: Record<string, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };

/** "Mi membresía": estado, planes con precio, cómo pagar (con copiar), subir comprobante e historial. */
function Membership({ user }: { user: SessionUser }) {
  const [m, setM] = useState<M | null>(null); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [plan, setPlan] = useState<PlanKey | ''>(''); const [amount, setAmount] = useState(''); const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = () => authJson<M>('/panel/membership').then(d => {
    setM(d);
    const first = PLAN_ORDER.find(k => d.plans[k].enabled && d.plans[k].label === d.plan) || PLAN_ORDER.find(k => d.plans[k].enabled) || '';
    setPlan(p => p || first); setAmount(a => a || (first ? String(d.plans[first].price || '') : ''));
  }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch { /* */ } t.remove(); }
    setOk(`${what} copiado${what.endsWith('s') ? 's' : ''}.`);
  }
  function choose(k: PlanKey) { setPlan(k); if (m) setAmount(String(m.plans[k].price || '')); }
  async function send(e: FormEvent) {
    e.preventDefault(); setErr(''); setOk('');
    const f = file.current?.files?.[0];
    if (!plan) { setErr('Elige un plan.'); return; }
    if (!f) { setErr('Elige la foto o el PDF de tu comprobante.'); return; }
    if (f.size > 10 * 1024 * 1024) { setErr('El archivo pesa más de 10 MB.'); return; }
    const fd = new FormData(); fd.append('plan', plan); fd.append('amount', amount); fd.append('file', f);
    setBusy(true);
    try {
      const r = await authFetch('/panel/membership/receipt', { method: 'POST', body: fd }); const d = await r.json();
      if (!r.ok) throw new Error(Array.isArray(d.message) ? d.message.join(' ') : d.message || 'No se pudo enviar.');
      setM(d); setOk('Comprobante enviado. El administrador lo revisará y te avisaremos por correo cuando tu membresía esté activa.'); refreshPublisherPending();
      if (file.current) file.current.value = '';
    } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo enviar.'); } finally { setBusy(false); }
  }

  if (!m) return <PublisherShell user={user} active="membresia"><p className="muted">{err || 'Cargando…'}</p></PublisherShell>;
  const tone = m.status === 'active' ? 'ok' : m.status === 'expiring' || m.status === 'none' ? 'warn' : 'bad';
  const p = m.payInfo, sel = plan ? m.plans[plan] : null;
  const wa = p.whatsapp ? p.whatsapp.replace(/\D/g, '') : '';
  const pending = m.receipts.filter(r => r.status === 'PENDING');
  const all = ['Datos para pagar la membresía · Mi Casa', p.bank && `Banco: ${p.bank}`, p.clabe && `CLABE: ${p.clabe}`, p.holder && `A nombre de: ${p.holder}`, `Referencia o concepto: ${m.reference}`, sel && `Plan: ${sel.label} · ${mxn(sel.price)}`].filter(Boolean).join('\n');
  const row = (label: string, value: string, mono = false) => <div><dt>{label}</dt><dd className={mono ? 'mono' : ''}><span className="sel">{value}</span> <button type="button" className="inline-link" onClick={() => copy(value, label)}>Copiar</button></dd></div>;
  const monthly = m.plans.MONTHLY.price;

  return <PublisherShell user={user} active="membresia">
    <div className="adm-top"><div><h1>Mi membresía</h1><p className="adm-date">Con tu membresía activa tus propiedades salen en el catálogo y recibes reservas.</p></div></div>
    {err && <div className="notice" role="alert">{err}</div>}
    {ok && <div className="notice ok" role="status">{ok}</div>}

    <div className={`mm-status ${tone}`}>
      <span className="mm-ico" aria-hidden>{m.status === 'active' ? '✓' : m.status === 'expired' ? '🔒' : '⏳'}</span>
      <div>
        <b>{m.status === 'none' ? 'Activa tu membresía' : m.status === 'expired' ? 'Tu membresía venció' : m.status === 'expiring' ? `Tu membresía vence en ${m.daysLeft} día${m.daysLeft === 1 ? '' : 's'}` : 'Tu membresía está activa'}</b>
        <span>{m.viaAgency ? `La paga tu agencia (${m.viaAgency}). ` : ''}{m.periodEnd ? `${m.status === 'expired' ? 'Venció' : 'Vence'} el ${day(m.periodEnd)}${m.plan ? ` · Plan ${m.plan.toLowerCase()}` : ''}. ` : ''}
          {m.status === 'expired' ? 'Tus propiedades no se muestran en el catálogo. Renueva y vuelven a salir en cuanto el administrador apruebe tu pago.' : m.status === 'expiring' ? 'Si no la renuevas, tus propiedades se ocultan y tu panel se bloquea.' : m.status === 'none' ? 'Elige un plan, paga y sube tu comprobante.' : 'Te avisaremos por correo 30 y 7 días antes de que venza.'}</span>
      </div>
    </div>
    {pending.length > 0 && <div className="notice" role="status">⏳ Tienes {pending.length === 1 ? 'un comprobante' : `${pending.length} comprobantes`} en revisión ({pending.map(r => `${r.planLabel} · ${mxn(r.amount)}`).join(', ')}). Te avisaremos por correo.</div>}
    {m.receipts.filter(r => r.status === 'REJECTED').slice(0, 1).map(r => <div key={r.id} className="notice" role="alert">Tu comprobante del {day(r.createdAt)} no se aprobó: {r.note}. Súbelo de nuevo.</div>)}

    {!m.viaAgency && <>
      <section className="adm-sec"><div className="adm-sec-h"><h2>Elige tu plan</h2></div>
        <div className="mm-plans" role="radiogroup" aria-label="Plan">{PLAN_ORDER.filter(k => m.plans[k].enabled).map(k => {
          const x = m.plans[k], save = monthly > 0 && x.months > 1 && x.price > 0 ? monthly * x.months - x.price : 0;
          return <button key={k} type="button" role="radio" aria-checked={plan === k} className={`mm-plan${plan === k ? ' on' : ''}`} onClick={() => choose(k)}>
            <small>{x.label}{plan === k ? ' ✓' : ''}</small><b>{x.price > 0 ? mxn(x.price) : 'Precio por confirmar'}</b><span className="muted">{x.months === 1 ? 'por mes' : `por ${x.months} meses`}</span>
            {save > 0 && <i className="mm-save">Ahorras {mxn(save)}</i>}
          </button>;
        })}</div></section>

      <section className="adm-sec"><div className="adm-sec-h"><h2>Cómo pagar</h2></div>
        <div className="adm-card adm-pad howpay mm-pay">
          {p.clabe ? <dl>{p.bank && row('Banco', p.bank)}{row('CLABE', p.clabe, true)}{p.holder && row('A nombre de', p.holder)}{row('Referencia o concepto', m.reference, true)}{sel && sel.price > 0 && row('Monto', mxn(sel.price))}</dl>
            : <p className="muted">El administrador aún no captura los datos bancarios. Escríbele por WhatsApp para acordar el pago (transferencia o efectivo).</p>}
          {p.notes && <small className="muted">{p.notes}</small>}
          <div className="mm-pay-acts">
            {p.clabe && <button type="button" className="button button-outline" onClick={() => copy(all, 'Datos para pagar')}>Copiar todos los datos</button>}
            {wa && <a className="cbtn wa" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${wa.length === 10 ? '52' + wa : wa}?text=${encodeURIComponent(`Hola, soy ${user.fullName}. Quiero pagar mi membresía de Mi Casa${sel ? ` (plan ${sel.label.toLowerCase()})` : ''}.`)}`}>WhatsApp de Mi Casa</a>}
          </div>
          <form className="receipt-form" onSubmit={send}>
            <b>¿Ya pagaste? Sube tu comprobante</b>
            <div className="receipt-row"><label>Monto pagado<input required type="number" min="1" step="1" value={amount} onChange={e => setAmount(e.target.value)} /></label>
              <label>Foto o PDF<input ref={file} required type="file" accept="image/jpeg,image/png,application/pdf" /></label></div>
            <button className="button button-navy" disabled={busy}>{busy ? 'Enviando…' : 'Enviar comprobante'}</button>
            <small className="muted">Pon la referencia <b>{m.reference}</b> en el concepto de tu transferencia. Si pagas en efectivo, el administrador registra el pago y no necesitas subir nada.</small>
          </form>
        </div></section>
    </>}

    {m.history.length > 0 && <section className="adm-sec"><div className="adm-sec-h"><h2>Historial de pagos</h2></div>
      <div className="adm-card adm-table-wrap"><table className="adm-table"><thead><tr><th>Pagado</th><th>Plan</th><th>Vigencia</th><th>Monto</th></tr></thead>
        <tbody>{m.history.map((h, i) => <tr key={i}><td>{day(h.paidAt)}</td><td>{h.plan}</td><td>{day(h.periodStart)} – {day(h.periodEnd)}</td><td><b>{mxn(h.amount)}</b> <small className="muted">{METHOD[h.method] || h.method}</small></td></tr>)}</tbody></table></div></section>}
  </PublisherShell>;
}
export default function Page() { return <ProtectedPanel allowed={['AGENT', 'AGENCY', 'DEVELOPER']}>{user => <Membership user={user} />}</ProtectedPanel>; }
