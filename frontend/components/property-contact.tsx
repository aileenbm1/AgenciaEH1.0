"use client";
import { MessageCircle, MessageSquareText, Phone } from 'lucide-react';
import { telNumber, waNumber } from './contact-buttons';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { currentToken, getCurrentUser } from '@/lib/auth';

type Owner = { fullName: string; role: string; phone?: string | null; agency?: { name: string; slug: string } | null; agent?: { slug: string; photoUrl?: string | null } | null } | null | undefined;

const minVisit = () => { const d = new Date(Date.now() + 60 * 60000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

/** Contacto real del anunciante: WhatsApp, mensaje y solicitud de visita (llegan a su panel como prospecto). */
export default function PropertyContact({ propertyId, title, owner, source, campaign, showWhatsapp = true, onWhatsapp, onSent }: { propertyId: string; title: string; owner: Owner; source?: string; campaign?: string; showWhatsapp?: boolean; onWhatsapp?: () => void; onSent?: () => void }) {
  const [tab, setTab] = useState<'MESSAGE' | 'VISIT'>('MESSAGE');
  const [f, setF] = useState({ name: '', email: '', phone: '', message: `Hola, me interesa "${title}". ¿Sigue disponible?`, visitAt: '', website: '' });
  const [busy, setBusy] = useState(false); const [ok, setOk] = useState(''); const [error, setError] = useState('');
  useEffect(() => { if (currentToken()) getCurrentUser().then(u => u && setF(x => ({ ...x, name: x.name || u.fullName, email: x.email || u.email, phone: x.phone || u.phone || '' }))).catch(() => {}); }, []);

  async function send(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setOk('');
    try {
      const token = currentToken();
      // Origen del prospecto: el que indique la página (fanpage) o el de la campaña UTM del enlace.
      const qs = new URLSearchParams(window.location.search);
      const src = source || qs.get('utm_source')?.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40) || 'ficha';
      const body = { propertyId, kind: tab, source: src, campaign: campaign || qs.get('utm_campaign')?.slice(0, 80) || undefined, name: f.name, email: f.email, phone: f.phone || undefined, website: f.website || undefined,
        message: f.message || undefined, visitAt: tab === 'VISIT' && f.visitAt ? new Date(f.visitAt).toISOString() : undefined };
      const r = await fetch('/api/v1/leads', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(Array.isArray(d.message) ? d.message.join(' ') : d.message || 'No se pudo enviar.');
      setOk(d.message || 'Enviado.'); onSent?.();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo enviar.'); }
    finally { setBusy(false); }
  }

  const wa = owner?.phone ? `https://wa.me/${waNumber(owner.phone)}?text=${encodeURIComponent(`Hola, vi "${title}" en Mi Casa y me interesa.`)}` : null;
  return <div className="agent-box contact-box">
    <div className="cb-head">
      <span className="cb-avatar" aria-hidden>{owner?.agent?.photoUrl ? <img src={owner.agent.photoUrl} alt="" /> : (owner?.fullName || 'Mi Casa').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
      <div>
        <b>{owner?.fullName || 'Mi Casa'}</b>
        <small>{owner?.role === 'AGENCY' ? 'Agencia inmobiliaria' : owner?.role === 'DEVELOPER' ? 'Desarrolladora' : 'Asesor inmobiliario'}{owner?.agency && owner.role !== 'AGENCY' && owner.role !== 'DEVELOPER' ? <> · <Link href={`/agencias/${owner.agency.slug}`}>{owner.agency.name}</Link></> : null}</small>
        {owner?.agency && (owner.role === 'AGENCY' || owner.role === 'DEVELOPER') && <Link className="small-link" href={`/agencias/${owner.agency.slug}`}>Ver perfil →</Link>}
        {owner?.agent && <Link className="small-link" href={`/asesores/${owner.agent.slug}`}>Ver perfil del asesor →</Link>}
      </div>
    </div>
    {wa && showWhatsapp && owner?.phone && <div className="cbtns">
      <a className="cbtn wa" onClick={onWhatsapp} href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden /> Contactar por WhatsApp</a>
      <a className="cbtn" href={`tel:${telNumber(owner.phone)}`}><Phone size={17} aria-hidden /> Llamar</a>
      <a className="cbtn" href={`sms:${telNumber(owner.phone)}?&body=${encodeURIComponent(`Hola, vi "${title}" en Mi Casa y me interesa.`)}`}><MessageSquareText size={17} aria-hidden /> Mensaje</a>
    </div>}

    {ok ? <div className="notice ok" role="status">{ok}</div> : <form onSubmit={send} className="contact-form">
      <div className="auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'MESSAGE'} className={tab === 'MESSAGE' ? 'selected' : ''} onClick={() => setTab('MESSAGE')}>✉️ Mensaje</button>
        <button type="button" role="tab" aria-selected={tab === 'VISIT'} className={tab === 'VISIT' ? 'selected' : ''} onClick={() => setTab('VISIT')}>📅 Agendar visita</button>
      </div>
      <label>Nombre<input required minLength={2} maxLength={120} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="name" /></label>
      <label>Correo<input required type="email" maxLength={190} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="email" /></label>
      <label>Teléfono (opcional)<input type="tel" maxLength={25} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} autoComplete="tel" /></label>
      {tab === 'VISIT' && <label>Día y hora que prefieres<input required type="datetime-local" min={minVisit()} value={f.visitAt} onChange={e => setF({ ...f, visitAt: e.target.value })} /></label>}
      <label>{tab === 'VISIT' ? 'Comentarios (opcional)' : 'Mensaje'}<textarea rows={3} maxLength={2000} required={tab === 'MESSAGE'} value={f.message} onChange={e => setF({ ...f, message: e.target.value })} /></label>
      <input className="hp-field" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={e => setF({ ...f, website: e.target.value })} />
      {error && <p role="alert" className="auth-error">{error}</p>}
      <button className="button button-outline full" disabled={busy}>{busy ? 'Enviando…' : tab === 'VISIT' ? 'Solicitar visita' : 'Enviar mensaje'}</button>
      <small className="muted">El asesor recibe tu mensaje y te contacta. {tab === 'VISIT' ? 'Te confirmará la visita.' : ''}</small>
    </form>}
  </div>;
}
