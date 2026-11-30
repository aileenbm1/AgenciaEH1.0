"use client";
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, ExternalLink, KeyRound, Landmark, LogOut, MessageCircle, UserRound } from 'lucide-react';
import { authJson, SessionUser, signOut } from '@/lib/auth';
import UserAvatar from './user-avatar';

/**
 * Tarjeta de la cuenta en el menú lateral (admin y anunciantes).
 * Al pasar el ratón (o tocarla en celular) se despliega lo que no está en el menú:
 * Mi cuenta, WhatsApp, contraseña, datos para recibir pagos, ver sitio y salir.
 * Un punto en la foto avisa si falta el WhatsApp o los datos de pago.
 */
export default function AccountCard({ user, roleName, payoutHref, onNavigate }: { user: SessionUser; roleName: string; payoutHref: string; onNavigate?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [payout, setPayout] = useState<boolean | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pid = useId();
  const first = user.fullName.trim().split(' ')[0];
  useEffect(() => { authJson<{ clabe: string | null }>('/panel/payout').then(d => setPayout(!!d?.clabe)).catch(() => setPayout(null)); }, []);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  const missing = !user.phone || payout === false;
  const go = () => { setOpen(false); onNavigate?.(); };

  return <div className={`acc${open ? ' open' : ''}`} ref={box} onPointerEnter={e => { if (e.pointerType === 'mouse') setOpen(true); }} onPointerLeave={e => { if (e.pointerType === 'mouse') setOpen(false); }}>
    <button type="button" className="adm-who acc-btn" aria-expanded={open} aria-controls={pid} onClick={() => setOpen(v => !v)}>
      <UserAvatar name={first} photoUrl={user.photoUrl}>{missing && <i className="acc-dot" title="Falta completar tu cuenta" />}</UserAvatar>
      <div><b>{first}</b><small>{roleName}</small></div>
      <ChevronDown size={16} className="acc-chev" aria-hidden />
    </button>
    {open && <div className="acc-panel" id={pid}>
      <small className="acc-mail">{user.email}</small>
      <Link href="/cuenta" onClick={go} className={!user.phone ? 'warn' : ''}><MessageCircle size={16} aria-hidden />
        <span>{user.phone ? <>WhatsApp <em>{user.phone}</em></> : <>Agrega tu WhatsApp <em>Los interesados no pueden llamarte</em></>}</span></Link>
      <Link href={payoutHref} onClick={go} className={payout === false ? 'warn' : ''}><Landmark size={16} aria-hidden />
        <span>Datos para recibir pagos {payout === true ? <em>✓ Capturados</em> : payout === false ? <em>Faltan: el interesado no ve a dónde pagarte</em> : null}</span></Link>
      <Link href="/cuenta" onClick={go}><UserRound size={16} aria-hidden /><span>Mi cuenta <em>{user.photoUrl ? 'Nombre, foto y teléfono' : 'Agrega tu foto, nombre y teléfono'}</em></span></Link>
      <Link href={`/recuperar?email=${encodeURIComponent(user.email)}`} onClick={go}><KeyRound size={16} aria-hidden /><span>Cambiar contraseña <em>Te enviamos un enlace a tu correo</em></span></Link>
      <Link href="/" target="_blank" onClick={go}><ExternalLink size={16} aria-hidden /><span>Ver sitio público</span></Link>
      <button type="button" onClick={async () => { await signOut(); router.push('/'); router.refresh(); }}><LogOut size={16} aria-hidden /><span>Salir</span></button>
    </div>}
  </div>;
}
