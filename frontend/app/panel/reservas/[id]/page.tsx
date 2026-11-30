"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ContactButtons from '@/components/contact-buttons';
import { useParams } from 'next/navigation';
import ProtectedPanel from '@/components/protected-panel';
import { authFetch, authJson, SessionUser } from '@/lib/auth';
import { mxn } from '@/lib/data';
import { fmtDay, fmtWhen, PAY_METHOD, PAY_TYPE, RES_KIND, RES_STATUS, ResRow } from '@/lib/reservations';

type Detail = ResRow & {
  viewer: { isGuest: boolean; isManager: boolean; isOwner?: boolean }; cancellationPolicy: string | null; rules: string | null;
  cancel: { guestCanCancel: boolean; until: string | null; reason: string };
  payDue: { date: string; overdue: boolean; today: boolean } | null;
  payments: { id: string; amount: number; method: string; kind: string; notes: string | null; createdAt: string; by: string | null; voided: boolean; voidReason: string | null }[];
  messages: { id: string; fullName: string; body: string; createdAt: string; mine: boolean }[];
  documents: { id: string; kind: string | null; fileName: string; mime: string; size: number; amount: number | null; reviewed: boolean; createdAt: string; uploadedBy: string; mine: boolean }[];
  payTo: { bank: string | null; clabe: string; holder: string | null; notes: string | null; reference: string } | null;
};
const DOC_KINDS = ['Identificación', 'Comprobante de ingresos', 'Comprobante de domicilio', 'Contrato', 'Comprobante de pago', 'Otro'];

function ReservationDetail({ user }: { user: SessionUser }) {
  const { id } = useParams<{ id: string }>();
  const [r, setR] = useState<Detail | null>(null);
  const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<'' | 'approve' | 'reject' | 'payment' | 'cancel'>('');
  const [f, setF] = useState<Record<string, string>>({});
  const [text, setText] = useState(''); const [docKind, setDocKind] = useState(DOC_KINDS[0]);
  const fileRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLInputElement>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const chatEnd = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try { setR(await authJson<Detail>(`/reservations/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la reserva.'); }
  }, [id]);
  useEffect(() => { load(); if (new URLSearchParams(window.location.search).has('nueva')) setOk('¡Solicitud enviada! El anunciante la revisará y te avisaremos por correo. Puedes escribirle aquí mismo.'); }, [load]);
  useEffect(() => { const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ block: 'nearest' }); }, [r?.messages.length]);

  async function run(fn: () => Promise<Detail>, done: string) {
    setBusy(true); setError(''); setOk('');
    try { setR(await fn()); setOk(done); setForm(''); setF({}); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar.'); } finally { setBusy(false); }
  }
  const act = (action: string, extra: Record<string, unknown>, done: string) => run(() => authJson<Detail>(`/reservations/${id}`, { method: 'PATCH', body: JSON.stringify({ action, ...extra }) }), done);
  function submitForm(e: FormEvent) {
    e.preventDefault();
    if (form === 'approve') act('approve', { advanceRequired: f.advance ? Number(f.advance) : undefined, note: f.note }, 'Solicitud aprobada. El interesado ya ve tus datos para pagar.');
    if (form === 'reject') act('reject', { note: f.note }, 'Solicitud rechazada.');
    if (form === 'cancel') act('cancel', { note: f.note }, 'Reserva cancelada.');
    if (form === 'payment') {
      const amount = Number(f.amount), done = amount >= (r?.remaining || 0) - 0.005;
      act('payment', { amount, method: f.method || 'CASH', notes: f.notes }, done ? '¡Pago completo! La reserva quedó liquidada.' : `Abono registrado. Falta ${mxn((r?.remaining || 0) - amount)}.`);
    }
  }
  async function send(e: FormEvent) {
    e.preventDefault(); if (!text.trim()) return;
    await run(() => authJson<Detail>(`/reservations/${id}/messages`, { method: 'POST', body: JSON.stringify({ body: text }) }), '');
    setText('');
  }
  async function upload(e: FormEvent) {
    e.preventDefault(); const file = fileRef.current?.files?.[0]; if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setError('El archivo pesa más de 10 MB.'); return; }
    const fd = new FormData(); fd.append('file', file); fd.append('kind', docKind);
    await run(async () => { const res = await authFetch(`/reservations/${id}/documents`, { method: 'POST', body: fd }); const d = await res.json(); if (!res.ok) throw new Error(Array.isArray(d.message) ? d.message.join(' ') : d.message); return d; }, 'Documento subido.');
    if (fileRef.current) fileRef.current.value = '';
  }
  async function uploadReceipt(e: FormEvent) {
    e.preventDefault(); const file = receiptRef.current?.files?.[0];
    if (!file) { setError('Elige la foto o el PDF de tu comprobante.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('El archivo pesa más de 10 MB.'); return; }
    const fd = new FormData(); fd.append('file', file); fd.append('kind', 'COMPROBANTE'); fd.append('amount', receiptAmount);
    await run(async () => { const res = await authFetch(`/reservations/${id}/documents`, { method: 'POST', body: fd }); const d = await res.json(); if (!res.ok) throw new Error(Array.isArray(d.message) ? d.message.join(' ') : d.message); return d; }, 'Comprobante enviado. El anunciante lo revisará y registrará tu pago.');
    if (receiptRef.current) receiptRef.current.value = ''; setReceiptAmount('');
  }
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); }
    catch { // navegadores sin acceso al portapapeles: copia con un campo temporal
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch { /* sin portapapeles */ } t.remove();
    }
    setOk(`${what} copiado${what.endsWith('s') ? 's' : ''}.`);
  }
  async function download(docId: string, name: string) {
    const res = await authFetch(`/reservations/${id}/documents/${docId}`);
    if (!res.ok) { setError('No se pudo descargar el documento.'); return; }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  if (!r) return <main className="page-wrap"><p className="muted">{error || 'Cargando…'}</p></main>;
  const st = RES_STATUS[r.status] || { label: r.status, tone: 'neutral' as const };
  const { isGuest, isManager } = r.viewer;
  const payoutHref = user.role === 'ADMIN' ? '/panel/admin/datos-de-pago' : '/panel/datos-de-pago';
  const open = ['PENDING', 'APPROVED', 'DEPOSIT_PAID'].includes(r.status);
  const closed = ['REJECTED', 'CANCELLED'].includes(r.status);
  const steps = [
    { t: 'Solicitada', done: true, at: fmtWhen(r.createdAt) },
    { t: 'Aprobada', done: ['APPROVED', 'DEPOSIT_PAID', 'COMPLETED'].includes(r.status) },
    { t: 'Pagada / cerrada', done: r.status === 'COMPLETED', at: r.paidAt ? fmtWhen(r.paidAt) : undefined },
  ];
  const other = isGuest ? r.owner : r.guest;
  const live = r.payments.filter(x => !x.voided);
  const pct = r.total > 0 ? Math.min(100, Math.round((r.paid / r.total) * 100)) : 0;
  const canPay = isManager && ['APPROVED', 'DEPOSIT_PAID'].includes(r.status) && r.remaining > 0;

  return <main className="page-wrap">
    <Link href="/panel/reservas" className="back-link">← Volver a reservas</Link>
    <div className="page-heading panel-heading"><div>
      <span className="eyebrow">{RES_KIND[r.kind].toUpperCase()}</span>
      <h1>{r.property.title}</h1>
      <p><i className={`status-pill ${st.tone}`}>{st.label}</i> <Link className="inline-link" href={`/propiedades/${r.property.slug}`}>Ver propiedad</Link></p>
    </div></div>
    {error && <div className="notice" role="alert">{error}</div>}
    {ok && <div className="notice ok" role="status">{ok}</div>}

    {!closed ? <ol className="res-timeline">{steps.map(s => <li key={s.t} className={s.done ? 'done' : ''}><b>{s.t}</b>{s.at && <small>{s.at}</small>}</li>)}</ol>
      : <div className="notice">Esta reserva está {st.label.toLowerCase()}.{r.ownerNote ? ` Nota: ${r.ownerNote}` : ''}</div>}

    <div className="res-detail">
      <div>
        <section className="dashboard-card pay-card" id="pagos"><h3>Pagos</h3>
          <div className="pay-summary">
            <div><small>Total</small><b>{mxn(r.total)}</b></div>
            <div className="paid"><small>Pagado</small><b>{mxn(r.paid)}</b></div>
            <div className={r.remaining > 0 ? 'due' : 'done'}><small>{r.remaining > 0 ? 'Falta por pagar' : 'Liquidado'}</small><b>{r.remaining > 0 ? mxn(r.remaining) : '✓'}</b></div>
          </div>
          <div className="pay-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avance del pago"><span style={{ width: `${pct}%` }} /></div>
          <small className="muted">{pct}% pagado{live.length ? ` en ${live.length} pago(s)` : ''}.</small>
          {r.payDue && r.remaining > 0 && !closed && <p className={`pay-due${r.payDue.overdue ? ' over' : r.payDue.today ? ' today' : ''}`}>
            {r.payDue.overdue ? <>⚠ La fecha límite para liquidar era el <b>{fmtDay(r.payDue.date)}</b>.</> : r.payDue.today ? <>Hoy es el último día para liquidar.</> : <>Liquida a más tardar el <b>{fmtDay(r.payDue.date)}</b> (un día antes de la llegada). El día de entrada ya no se aceptan pagos.</>}</p>}
          {isGuest && ['APPROVED', 'DEPOSIT_PAID'].includes(r.status) && r.remaining > 0 && <div className="howpay">
            <b>Cómo pagar</b>
            {r.payTo ? <PayTo r={r} copy={copy} />
              : <><p className="muted">El anunciante aún no captura sus datos bancarios. Pídeselos por WhatsApp, llamada, mensaje o el chat.</p>
                <ContactButtons compact phone={r.owner.phone} text={`Hola ${r.owner.fullName.split(' ')[0]}, ¿me compartes tus datos para pagar la reserva de "${r.property.title}"?`} /></>}
            {r.paid <= 0 && r.advanceRequired != null && <p className="muted">Para apartar paga al menos el anticipo de <b>{mxn(r.advanceRequired)}</b>.</p>}
            {r.payDue?.overdue ? <p className="pay-due over">Ya pasó la fecha para pagar. Escribe a {r.owner.fullName.split(' ')[0]} por el chat para ver si aún puedes liquidar o reprogramar.</p> : <form className="receipt-form" onSubmit={uploadReceipt}>
              <b>¿Ya pagaste? Sube tu comprobante</b>
              <div className="receipt-row"><label>Monto pagado<input required type="number" min="1" step="1" max={r.remaining} value={receiptAmount} onChange={e => setReceiptAmount(e.target.value)} placeholder={String(Math.round(r.paid <= 0 && r.advanceRequired != null ? r.advanceRequired : r.remaining))} /></label>
                <label>Foto o PDF<input ref={receiptRef} required type="file" accept="image/jpeg,image/png,application/pdf" /></label></div>
              <button className="button button-navy" disabled={busy}>{busy ? 'Enviando…' : 'Enviar comprobante'}</button>
            </form>}
            {r.documents.filter(d => d.kind === 'COMPROBANTE' && d.mine).map(d => <p key={d.id} className="receipt-sent">{d.reviewed ? '✓ Revisado' : '⏳ En revisión'} · comprobante por {mxn(d.amount || 0)} · {fmtWhen(d.createdAt)}</p>)}
          </div>}
          {isManager && r.documents.some(d => d.kind === 'COMPROBANTE' && !d.reviewed) && <div className="receipts-review">
            <b>Comprobantes por revisar</b>
            {r.documents.filter(d => d.kind === 'COMPROBANTE' && !d.reviewed).map(d => <div key={d.id} className="receipt-item">
              <span><b>{mxn(d.amount || 0)}</b> · {d.uploadedBy} · {fmtWhen(d.createdAt)} · <button type="button" className="inline-link" onClick={() => download(d.id, d.fileName)}>Ver comprobante</button></span>
              <span className="receipt-acts">
                {canPay && r.payDue?.overdue && user.role !== 'ADMIN' && <small className="muted">Venció el plazo para liquidar: solo el administrador puede registrar este pago.</small>}
                {canPay && !(r.payDue?.overdue && user.role !== 'ADMIN') && <button type="button" className="button button-navy" disabled={busy} onClick={() => act('payment', { amount: Math.min(d.amount || 0, r.remaining), method: 'TRANSFER', notes: 'Comprobante del huésped', receiptId: d.id }, 'Pago registrado con el comprobante.')}>Registrar este pago</button>}
                <button type="button" className="button button-outline" disabled={busy} onClick={() => { const reason = prompt('¿Por qué no corresponde? (se le avisa al huésped)', 'El monto o la cuenta no coinciden'); if (reason !== null) act('dismiss_receipt', { receiptId: d.id, reason }, 'Le avisamos al huésped que revise su comprobante.'); }}>No corresponde</button>
              </span>
            </div>)}
          </div>}
          {isManager && open && r.status !== 'PENDING' && (r.payTo
            ? <details className="howpay preview"><summary><b>Así ve el interesado los datos para pagar</b></summary><PayTo r={r} copy={copy} />{r.viewer.isOwner && <small className="muted">¿Están mal? Cámbialos en <Link className="inline-link" href={payoutHref}>Datos para recibir pagos</Link>.</small>}</details>
            : <PayMissing r={r} href={payoutHref} onSaved={() => { setOk('Datos guardados: el interesado ya los ve en su reserva.'); load(); }} />)}
          {isManager && open && r.status === 'PENDING' && !r.payTo && r.viewer.isOwner && <p className="muted small">Consejo: captura tus <Link className="inline-link" href={payoutHref}>datos para recibir pagos</Link>; el interesado los verá cuando apruebes su solicitud.</p>}
          {r.payments.length > 0 ? <table className="pay-table"><thead><tr><th>Fecha</th><th>Concepto</th><th>Forma</th><th>Monto</th><th>Saldo</th>{user.role === 'ADMIN' && open && <th />}</tr></thead>
            <tbody>{(() => { let acc = 0; return r.payments.map(x => { if (!x.voided) acc += x.amount; const bal = Math.max(0, r.total - acc); return <tr key={x.id} className={x.voided ? 'voided' : ''}>
              <td>{fmtWhen(x.createdAt)}</td>
              <td>{x.kind === 'ADVANCE' ? 'Anticipo' : 'Abono'}{x.notes ? <small className="muted"> · {x.notes}</small> : null}{x.voided && <small className="muted"> · anulado{x.voidReason ? `: ${x.voidReason}` : ''}</small>}{x.by && <small className="muted"> · registró {x.by}</small>}</td>
              <td>{PAY_METHOD[x.method] || x.method}</td><td><b>{mxn(x.amount)}</b></td><td>{x.voided ? '—' : mxn(bal)}</td>
              {user.role === 'ADMIN' && open && <td>{!x.voided && <button type="button" className="inline-link" onClick={() => { const reason = prompt('¿Por qué se anula este pago? (queda en el historial)'); if (reason !== null) act('void_payment', { paymentId: x.id, reason }, 'Pago anulado.'); }}>Anular</button>}</td>}
            </tr>; }); })()}</tbody></table>
            : null}
          <div className="pay-foot">
          {r.payments.length === 0 && <span className="muted">{r.status === 'PENDING' ? 'Los pagos se registran cuando la solicitud se aprueba.' : 'Aún no hay pagos registrados.'}</span>}
          {canPay && form !== 'payment' && <div className="property-actions">
            <button className="button button-navy" onClick={() => { setForm('payment'); setF({ amount: String(r.paid <= 0 && r.advanceRequired ? Math.min(r.advanceRequired, r.remaining) : r.remaining), method: 'CASH' }); }}>{r.paid <= 0 ? '+ Registrar pago' : '+ Registrar abono'}</button>
            {r.paid > 0 && <button className="button button-outline" onClick={() => { setForm('payment'); setF({ amount: String(r.remaining), method: 'CASH' }); }}>Liquidar saldo ({mxn(r.remaining)})</button>}
          </div>}
          </div>
          {form === 'payment' && <form className="form-grid action-form" onSubmit={submitForm}>
            <label>Monto recibido (MXN)<input type="number" min="1" step="0.01" max={r.remaining} required value={f.amount || ''} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
            <label>Forma de pago<select value={f.method || 'CASH'} onChange={e => setF({ ...f, method: e.target.value })}><option value="CASH">Efectivo</option><option value="TRANSFER">Transferencia</option></select></label>
            <p className="wide muted">Falta por pagar {mxn(r.remaining)}. {Number(f.amount) > 0 && Number(f.amount) <= r.remaining ? (Number(f.amount) >= r.remaining - 0.005 ? 'Con este pago la reserva queda liquidada.' : `Después de este abono faltarán ${mxn(r.remaining - Number(f.amount))}.`) : 'El monto no puede ser mayor a lo que falta.'}{r.paid <= 0 && r.advanceRequired ? ` El anticipo acordado es de ${mxn(r.advanceRequired)}.` : ''}</p>
            <label className="wide">Notas (folio de transferencia, recibo…)<input maxLength={500} value={f.notes || ''} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
            <div className="wide property-actions"><button className="button button-navy" disabled={busy}>{busy ? 'Guardando…' : 'Registrar pago'}</button><button type="button" className="inline-link" onClick={() => setForm('')}>Cerrar</button></div>
          </form>}
          <p className="muted small">Los pagos son por transferencia o en efectivo, fuera de la plataforma; el anunciante los registra aquí y cada abono baja el saldo.</p>
        </section>

        <section className="dashboard-card"><h3>Detalle</h3>
          <dl className="facts">
            {r.kind === 'NIGHTLY' && <><div><dt>Entrada</dt><dd>{fmtDay(r.checkIn)}</dd></div><div><dt>Salida</dt><dd>{fmtDay(r.checkOut)}</dd></div><div><dt>Noches</dt><dd>{r.nights}</dd></div><div><dt>Huéspedes</dt><dd>{r.guests ?? '—'}</dd></div></>}
            {r.kind === 'WEEKLY' && <><div><dt>Entrada</dt><dd>{fmtDay(r.checkIn)}</dd></div><div><dt>Salida</dt><dd>{fmtDay(r.checkOut)}</dd></div><div><dt>Semanas</dt><dd>{r.weeks}</dd></div><div><dt>Huéspedes</dt><dd>{r.guests ?? '—'}</dd></div></>}
            {r.kind === 'MONTHLY' && <><div><dt>Inicio</dt><dd>{fmtDay(r.checkIn)}</dd></div><div><dt>Fin de contrato</dt><dd>{fmtDay(r.checkOut)}</dd></div><div><dt>Plazo</dt><dd>{r.months} mes(es)</dd></div>{r.guests ? <div><dt>Personas</dt><dd>{r.guests}</dd></div> : null}</>}
            {r.kind === 'SALE' && <div><dt>Forma de pago</dt><dd>{PAY_TYPE[r.paymentType || ''] || '—'}</dd></div>}
            <div><dt>Subtotal</dt><dd>{mxn(r.subtotal)}</dd></div>
            {r.taxes > 0 && <div><dt>Impuestos</dt><dd>{mxn(r.taxes)}</dd></div>}
            {r.deposit > 0 && <div><dt>Depósito</dt><dd>{mxn(r.deposit)}</dd></div>}
            <div><dt>Total</dt><dd><b>{mxn(r.total)}</b></dd></div>
            {r.advanceRequired != null && <div><dt>Anticipo para apartar</dt><dd>{mxn(r.advanceRequired)}</dd></div>}
          </dl>
          {r.guestNote && <p><b>Mensaje del interesado:</b> {r.guestNote}</p>}
          {r.ownerNote && !closed && <p><b>Nota del anunciante:</b> {r.ownerNote}</p>}
          {r.paymentNotes && <p className="muted">Notas de pago: {r.paymentNotes}</p>}
        </section>

        {r.rules && r.kind !== 'SALE' && <details className="dashboard-card house-rules fold"><summary><h3>Reglas de la casa</h3><span className="muted small">Ver {r.rules.split(/\n+/).filter(x => x.trim()).length} reglas</span></summary><ul>{r.rules.split(/\n+/).map(x => x.trim()).filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ul></details>}
      </div>

      <div>
        <section className="dashboard-card"><h3>{isGuest ? 'Anunciante' : 'Interesado'}</h3>
          <p><b>{other.fullName}</b>{other.email && <><br /><span className="muted small">{other.email}</span></>}</p>
          <ContactButtons phone={other.phone} email={other.email} subject={`Reserva · ${r.property.title}`}
            text={isGuest ? `Hola ${other.fullName.split(' ')[0]}, te escribo por mi reserva de "${r.property.title}" en Mi Casa.` : `Hola ${other.fullName.split(' ')[0]}, te escribo por tu solicitud de "${r.property.title}" en Mi Casa.`} />
          {!isGuest && !other.phone && <p className="muted small">Esta persona aún no registra teléfono. Escríbele por el chat o por correo.</p>}
          {isGuest && !other.phone && <p className="muted">Los datos de contacto aparecen cuando el anunciante aprueba tu solicitud. Mientras, usa el chat.</p>}
        </section>

        <section className="dashboard-card chat" id="chat"><h3>Chat de la reserva</h3>
          <div className="chat-log" aria-live="polite">
            {r.messages.length === 0 && <p className="muted">Escribe para acordar detalles, documentos y el pago.</p>}
            {r.messages.map(m => <div key={m.id} className={`chat-msg${m.mine ? ' mine' : ''}`}><small>{m.mine ? 'Tú' : m.fullName} · {fmtWhen(m.createdAt)}</small><p>{m.body}</p></div>)}
            <div ref={chatEnd} />
          </div>
          {!closed && <form onSubmit={send} className="chat-form"><textarea rows={2} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="Escribe un mensaje…" aria-label="Mensaje" /><button className="button button-navy" disabled={busy || !text.trim()}>Enviar</button></form>}
        </section>

        <section className="dashboard-card"><h3>Documentos</h3>
          <p className="muted">Privados: solo los ven el interesado, el anunciante y el administrador. PDF, JPG o PNG, máximo 10 MB.</p>
          {r.documents.length === 0 ? <p className="muted">Sin documentos.</p> : <ul className="doc-list">{r.documents.map(d => <li key={d.id}>
            <button type="button" className="inline-link" onClick={() => download(d.id, d.fileName)}>{d.fileName}</button>
            <small className="muted"> {d.kind ? `${d.kind} · ` : ''}{Math.ceil(d.size / 1024)} KB · {d.uploadedBy}</small>
            {(d.mine || user.role === 'ADMIN') && <button type="button" className="inline-link" onClick={() => confirm('¿Borrar el documento?') && run(() => authJson<Detail>(`/reservations/${id}/documents/${d.id}`, { method: 'DELETE' }), 'Documento borrado.')}>Borrar</button>}
          </li>)}</ul>}
          {!closed && <form onSubmit={upload} className="doc-form">
            <select value={docKind} onChange={e => setDocKind(e.target.value)} aria-label="Tipo de documento">{DOC_KINDS.map(k => <option key={k}>{k}</option>)}</select>
            <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" required aria-label="Archivo" />
            <button className="button button-outline" disabled={busy}>Subir</button>
          </form>}
        </section>
        {(isManager || (isGuest && open)) && <section className="dashboard-card"><h3>Acciones</h3>
          <div className="property-actions">
            {isManager && r.status === 'PENDING' && <><button className="button button-navy" onClick={() => setForm('approve')}>Aprobar</button><button className="button button-outline" onClick={() => setForm('reject')}>Rechazar</button></>}
            {isManager && r.status === 'APPROVED' && <button className="button button-ghost" onClick={() => setForm('reject')}>Rechazar</button>}
            {open && (isManager || r.cancel.guestCanCancel) && <button className="button button-ghost" onClick={() => setForm('cancel')}>Cancelar reserva</button>}
          </div>
          {isGuest && !isManager && open && (r.cancel.guestCanCancel
            ? <p className="muted">Puedes cancelar hasta el <b>{fmtWhen(r.cancel.until)}</b> (24 horas después de tu solicitud y antes del día de entrada).</p>
            : <p className="muted">{r.cancel.reason}</p>)}
          {form && form !== 'payment' && <form className="form-grid action-form" onSubmit={submitForm}>
            {form === 'approve' && <><label>Anticipo para apartar (opcional, MXN)<input type="number" min="1" value={f.advance || ''} onChange={e => setF({ ...f, advance: e.target.value })} /></label>
              <label className="wide">Nota para el interesado (opcional)<textarea rows={2} value={f.note || ''} onChange={e => setF({ ...f, note: e.target.value })} /></label></>}
            {(form === 'reject' || form === 'cancel') && <label className="wide">Motivo (opcional)<textarea rows={2} value={f.note || ''} onChange={e => setF({ ...f, note: e.target.value })} /></label>}
            <div className="wide property-actions"><button className="button button-navy" disabled={busy}>{busy ? 'Guardando…' : 'Confirmar'}</button><button type="button" className="inline-link" onClick={() => setForm('')}>Cerrar</button></div>
          </form>}
          {r.cancellationPolicy && <details><summary>Política de cancelación</summary><p>{r.cancellationPolicy}</p></details>}
        </section>}
      </div>
    </div>
  </main>;
}

export default function Page() {
  return <ProtectedPanel allowed={['BUYER', 'AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN']}>{user => <ReservationDetail user={user} />}</ProtectedPanel>;
}

/** Datos para pagar con botón para copiar cada dato y todos juntos (los ve el interesado; el anunciante ve la misma vista previa). */
function PayTo({ r, copy }: { r: Detail; copy: (t: string, what: string) => void }) {
  const t = r.payTo!;
  const amount = r.paid <= 0 && r.advanceRequired != null ? r.advanceRequired : r.remaining;
  const all = ['Datos para pagar · Mi Casa', `Propiedad: ${r.property.title}`, t.bank && `Banco: ${t.bank}`, `CLABE: ${t.clabe}`, t.holder && `A nombre de: ${t.holder}`, `Referencia o concepto: ${t.reference}`, amount > 0 && `Monto: ${mxn(amount)}`].filter(Boolean).join('\n');
  const row = (label: string, value: string, mono = false) => <div><dt>{label}</dt><dd className={mono ? 'mono' : ''}><span className="sel">{value}</span> <button type="button" className="inline-link" onClick={() => copy(value, label)}>Copiar</button></dd></div>;
  return <>
    <dl>
      {t.bank && row('Banco', t.bank)}
      {row('CLABE', t.clabe, true)}
      {t.holder && row('A nombre de', t.holder)}
      {row('Referencia o concepto', t.reference, true)}
      {amount > 0 && row(r.paid <= 0 && r.advanceRequired != null ? 'Anticipo para apartar' : 'Monto por pagar', mxn(amount))}
    </dl>
    {t.notes && <small className="muted">{t.notes}</small>}
    <button type="button" className="button button-outline copy-all" onClick={() => copy(all, 'Datos para pagar')}>Copiar todos los datos</button>
    <small className="muted">Pon la referencia en el concepto de tu transferencia para que el anunciante identifique tu pago.</small>
  </>;
}

/**
 * Aviso cuando el interesado aún no ve a dónde pagar.
 * Si la propiedad es tuya: capturas banco y CLABE aquí mismo (se guardan para todas tus reservas).
 * Si es de otro anunciante (administrador o agencia): botones para avisarle.
 */
function PayMissing({ r, href, onSaved }: { r: Detail; href: string; onSaved: () => void }) {
  const [openForm, setOpenForm] = useState(false);
  const [v, setV] = useState({ bank: '', clabe: '', holder: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const clabe = v.clabe.replace(/\D/g, '');
  if (!r.viewer.isOwner) {
    const first = r.owner.fullName.split(' ')[0];
    return <div className="pay-missing row"><span><b>{r.owner.fullName} aún no captura sus datos para recibir pagos.</b> Avísale:</span>
      <ContactButtons compact phone={r.owner.phone} email={r.owner.email} subject={`Datos para recibir pagos · ${r.property.title}`}
        text={`Hola ${first}, el interesado en "${r.property.title}" aún no ve a dónde pagarte. Captura tu banco y CLABE en Mi Casa → Datos para recibir pagos.`} /></div>;
  }
  async function save(e: FormEvent) {
    e.preventDefault(); setErr('');
    if (clabe.length !== 18) { setErr(`La CLABE lleva 18 dígitos (llevas ${clabe.length}).`); return; }
    setBusy(true);
    try { await authJson('/panel/payout', { method: 'PUT', body: JSON.stringify({ bank: v.bank, clabe, holder: v.holder }) }); onSaved(); }
    catch (x) { setErr(x instanceof Error ? x.message : 'No se pudieron guardar.'); } finally { setBusy(false); }
  }
  return <div className="pay-missing">
    <div className="pm-head"><span><b>El interesado no ve a dónde pagarte.</b>{!openForm && ' Captura tu banco y CLABE.'}</span>
      {!openForm && <button type="button" className="button button-outline btn-sm" onClick={() => setOpenForm(true)}>Capturar datos</button>}</div>
    {openForm && <form className="pm-form" onSubmit={save}>
      <input maxLength={80} value={v.bank} onChange={e => setV({ ...v, bank: e.target.value })} placeholder="Banco" aria-label="Banco" />
      <input inputMode="numeric" maxLength={22} value={v.clabe} onChange={e => setV({ ...v, clabe: e.target.value })} placeholder="CLABE (18 dígitos)" aria-label="CLABE" required />
      <input maxLength={120} value={v.holder} onChange={e => setV({ ...v, holder: e.target.value })} placeholder="A nombre de" aria-label="A nombre de" />
      <button className="button button-navy btn-sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      <small>Se guardan para todas tus reservas. También puedes cambiarlos en <Link className="inline-link" href={href}>Datos para recibir pagos</Link>.</small>
      {err && <small className="pm-err" role="alert">{err}</small>}
    </form>}
  </div>;
}
