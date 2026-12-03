"use client";
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AdminShell from '@/components/admin/admin-shell';
import PublisherShell from '@/components/publisher/publisher-shell';
import ProtectedPanel from '@/components/protected-panel';
import { authJson, roleHome, SessionUser } from '@/lib/auth';

type Lead = { id: string; kind: 'MESSAGE' | 'VISIT'; status: string; name: string; email: string; phone?: string | null; message?: string | null; notes?: string | null;
  visitAt?: string | null; createdAt: string; source?: string | null; campaign?: string | null; property: { id: string; title: string; slug: string } | null; assignedTo: { id: string; fullName: string } | null;
  hasAccount?: boolean; replies?: { channel: 'SITE' | 'EMAIL' | 'WHATSAPP'; fromBuyer: boolean; body: string; createdAt: string; by: string }[] };

export const LEAD_STATUS: Record<string, { label: string; tone: string }> = {
  NEW: { label: 'Nuevo', tone: 'warn' }, CONTACTED: { label: 'Contactado', tone: 'neutral' }, VISIT_SCHEDULED: { label: 'En seguimiento', tone: 'ok' },
  CLOSED: { label: 'Cerrado', tone: 'ok' }, LOST: { label: 'Perdido', tone: 'bad' },
};
const sourceLabel = (s?: string | null) => ({ ficha: 'Ficha', fanpage: 'Fanpage', facebook: 'Facebook', instagram: 'Instagram', whatsapp: 'WhatsApp', tiktok: 'TikTok', email: 'Correo', google: 'Google' } as Record<string, string>)[s || 'ficha'] || s || 'Ficha';
const fmt = (iso?: string | null) => iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ''); return d.length === 10 ? `52${d}` : d; };

function LeadCard({ lead, me, onSaved }: { lead: Lead; me: SessionUser; onSaved: (l: Lead) => void }) {
  const first = lead.name.trim().split(' ')[0];
  const greeting = `Hola ${first}, gracias por tu interés${lead.property ? ` en “${lead.property.title}”` : ''}. `;
  const [notes, setNotes] = useState(lead.notes || ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const [reply, setReply] = useState((lead.replies || []).length ? '' : greeting);
  const save = async (change: Partial<{ status: string; notes: string }>) => {
    setBusy(true); setErr('');
    try { onSaved(await authJson<Lead>(`/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify(change) })); }
    catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar.'); } finally { setBusy(false); }
  };
  const send = async (channel: 'EMAIL' | 'WHATSAPP') => {
    const body = reply.trim();
    if (body.length < 2 || body === greeting.trim()) { setErr('Escribe tu respuesta antes de enviarla.'); return; }
    setErr(''); setOk('');
    // WhatsApp: se abre la ventana antes de esperar al servidor para que el navegador no la bloquee.
    if (channel === 'WHATSAPP' && lead.phone) window.open(`https://wa.me/${waNumber(lead.phone)}?text=${encodeURIComponent(body)}`, '_blank', 'noopener,noreferrer');
    setBusy(true);
    try {
      const r = await authJson<{ lead: Lead; emailSent: boolean; channel: string }>(`/leads/${lead.id}/reply`, { method: 'POST', body: JSON.stringify({ body, channel }) });
      onSaved(r.lead); setReply('');
      setOk(r.channel === 'WHATSAPP' ? 'Se abrió WhatsApp con tu mensaje. Quedó guardado en la conversación.'
        : !r.emailSent ? 'Se guardó en la conversación, pero el aviso por correo no salió: falta configurar el correo del sitio (SMTP).'
        : r.channel === 'SITE' ? `Enviado. ${first} lo ve en su cuenta de Mi Casa y le avisamos por correo.` : `${first} escribió sin cuenta: se lo enviamos a ${lead.email}. Si contesta, te llega a tu correo.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo enviar.'); } finally { setBusy(false); }
  };
  const st = LEAD_STATUS[lead.status] || { label: lead.status, tone: 'neutral' };
  const replies = lead.replies || [];
  return <article className={`dashboard-card lead-card${lead.status === 'NEW' ? ' is-new' : ''}`}>
    <div className="lead-head">
      <div><i className={`status-pill ${st.tone}`}>{st.label}</i> <i className="status-pill neutral">{lead.kind === 'VISIT' ? '📅 Visita' : '✉️ Mensaje'}</i> <i className="status-pill neutral" title="Origen del prospecto">Origen: {sourceLabel(lead.source)}{lead.campaign ? ` · ${lead.campaign}` : ''}</i></div>
      <small className="muted">{replies.length && replies[replies.length - 1].fromBuyer ? <b className="lt-new">💬 {first} te respondió</b> : fmt(lead.createdAt)}</small>
    </div>
    <h3>{lead.name}</h3>
    <p className="meta">{lead.property ? <>Por <Link href={`/propiedades/${lead.property.slug}`}>{lead.property.title}</Link></> : 'Propiedad eliminada'}
      {lead.assignedTo && lead.assignedTo.id !== me.id ? ` · Asesor: ${lead.assignedTo.fullName}` : ''}</p>
    <p className="meta">{lead.email}{lead.phone ? ` · ${lead.phone}` : ''}</p>
    {lead.kind === 'VISIT' && lead.visitAt && <p className="lead-visit">📅 Quiere visitar: <b>{fmt(lead.visitAt)}</b></p>}
    <div className="lead-thread">
      {lead.message && <div className="lt-msg them"><small>{first} · {fmt(lead.createdAt)}</small><p>{lead.message}</p></div>}
      {replies.map((r, i) => <div key={i} className={`lt-msg ${r.fromBuyer ? 'them' : 'me'}`}><small>{r.fromBuyer ? first : r.by === me.fullName ? 'Tú' : r.by}{r.channel === 'WHATSAPP' ? ' · por WhatsApp' : r.channel === 'EMAIL' ? ' · por correo' : ''} · {fmt(r.createdAt)}</small><p>{r.body}</p></div>)}
    </div>
    <div className="lead-reply">
      <label htmlFor={`rp-${lead.id}`}>Responder a {first}</label>
      <textarea id={`rp-${lead.id}`} rows={3} maxLength={3000} value={reply} onChange={e => setReply(e.target.value)} />
      <div className="lead-reply-acts">
        <button type="button" className="button button-navy" disabled={busy} onClick={() => send('EMAIL')}>{busy ? 'Enviando…' : 'Enviar'}</button>
        {lead.phone && <button type="button" className="cbtn wa" disabled={busy} onClick={() => send('WHATSAPP')}>Enviar por WhatsApp</button>}
        <select value={lead.status} disabled={busy} onChange={e => save({ status: e.target.value })} aria-label="Estado del prospecto">
          {Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <small className="muted">{lead.hasAccount ? `${first} tiene cuenta: lo verá en el chat de su cuenta y le avisamos por correo.` : `${first} escribió sin cuenta: le llega por correo y si contesta te llega a tu correo.`}</small>
    </div>
    {ok && <p className="notice ok" role="status">{ok}</p>}
    {err && <p className="auth-error">{err}</p>}
    <details className="lead-notes-box" open={!!lead.notes}>
      <summary>🔒 Notas internas <span className="muted">(no se envían, solo las ve tu equipo)</span></summary>
      <textarea rows={2} maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} onBlur={() => notes !== (lead.notes || '') && save({ notes })} placeholder="Ej. Le llamé el lunes, quiere verla en enero" aria-label="Notas internas" />
    </details>
  </article>;
}

function Leads({ user }: { user: SessionUser }) {
  const [scope, setScope] = useState(user.role === 'AGENCY' || user.role === 'DEVELOPER' ? 'team' : user.role === 'ADMIN' ? 'all' : 'mine');
  const [status, setStatus] = useState(''); const [source, setSource] = useState('');
  const [items, setItems] = useState<Lead[] | null>(null); const [error, setError] = useState('');
  const load = useCallback(() => { setItems(null); authJson<Lead[]>(`/leads/mine${scope !== 'mine' ? `?scope=${scope}` : ''}`).then(setItems).catch(e => setError(e.message)); }, [scope]);
  useEffect(() => { load(); }, [load]);
  const shown = (items || []).filter(l => (!status || l.status === status) && (!source || (l.source || 'ficha') === source));
  const sources = [...new Set((items || []).map(l => l.source || 'ficha'))];
  const count = (s: string) => (items || []).filter(l => l.status === s).length;
  return <main className="page-wrap">
    <Link href={roleHome[user.role]} className="back-link">← Volver a mi panel</Link>
    <div className="page-heading"><span className="eyebrow">SEGUIMIENTO</span><h1>Mensajes de interesados</h1>
      <p>Mensajes que llegan desde tus propiedades. Respóndeles aquí por correo o WhatsApp; cada respuesta queda en el historial.</p></div>
    <div className="filterbar admin-filters lead-filters">
      {(user.role === 'AGENCY' || user.role === 'DEVELOPER') && <select value={scope} onChange={e => setScope(e.target.value)}><option value="team">Míos y de mi equipo</option><option value="mine">Solo míos</option></select>}
      {user.role === 'ADMIN' && <select value={scope} onChange={e => setScope(e.target.value)}><option value="all">Todos</option><option value="mine">Solo míos</option></select>}
      <select value={status} onChange={e => setStatus(e.target.value)}><option value="">Todos los estados ({items?.length ?? 0})</option>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label} ({count(k)})</option>)}</select>
      <select value={source} onChange={e => setSource(e.target.value)} aria-label="Origen"><option value="">Todos los orígenes</option>{sources.map(x => <option key={x} value={x}>{sourceLabel(x)} ({(items || []).filter(l => (l.source || 'ficha') === x).length})</option>)}</select>
      <button className="button button-outline" onClick={load}>Actualizar</button>
    </div>
    {error && <div className="notice" role="alert">{error}</div>}
    {items === null ? <p className="muted">Cargando…</p> : shown.length === 0
      ? <div className="empty-start">{items.length ? 'No hay prospectos con ese estado.' : 'Aún no tienes prospectos. Cuando alguien te escriba desde una de tus propiedades publicadas, aparecerá aquí y te avisaremos por correo.'}</div>
      : <div className="lead-list">{shown.map(l => <LeadCard key={l.id} lead={l} me={user} onSaved={nl => setItems(list => (list || []).map(x => x.id === nl.id ? nl : x))} />)}</div>}
  </main>;
}

export default function Page() { return <ProtectedPanel allowed={['AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN']}>{user => user.role === 'ADMIN' ? <AdminShell user={user} active="mensajes"><Leads user={user} /></AdminShell> : <PublisherShell user={user} active="mensajes"><Leads user={user} /></PublisherShell>}</ProtectedPanel>; }
