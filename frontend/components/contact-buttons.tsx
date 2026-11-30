"use client";
import { MessageCircle, MessageSquareText, Phone } from 'lucide-react';
import EmailReply from './email-reply';

/** Número para WhatsApp: 10 dígitos de México → con 52 al inicio. */
export const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ''); return d.length === 10 ? `52${d}` : d; };
export const telNumber = (phone: string) => { const d = phone.replace(/[^\d+]/g, ''); return d.length === 10 ? `+52${d}` : d; };

/**
 * Contactar por WhatsApp, llamada, mensaje de texto (SMS) y correo.
 * En celular "Llamar" y "Mensaje" abren directo el teléfono; en computadora, la app que tenga configurada.
 */
export default function ContactButtons({ phone, email, text = '', subject = 'Mi Casa', compact = false }: { phone?: string | null; email?: string | null; text?: string; subject?: string; compact?: boolean }) {
  if (!phone && !email) return null;
  const msg = encodeURIComponent(text);
  return <div className={`cbtns${compact ? ' compact' : ''}`}>
    {phone && <>
      <a className="cbtn wa" href={`https://wa.me/${waNumber(phone)}${text ? `?text=${msg}` : ''}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden /> WhatsApp</a>
      <a className="cbtn" href={`tel:${telNumber(phone)}`}><Phone size={17} aria-hidden /> Llamar</a>
      <a className="cbtn" href={`sms:${telNumber(phone)}${text ? `?&body=${msg}` : ''}`}><MessageSquareText size={17} aria-hidden /> Mensaje</a>
    </>}
    {email && <EmailReply to={email} subject={subject} label="Correo" />}
    {phone && !compact && <small className="muted cbtn-num">Tel. {phone}</small>}
  </div>;
}
