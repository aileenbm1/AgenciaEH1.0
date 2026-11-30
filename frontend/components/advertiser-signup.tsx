"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';

/** Tarjeta fija de /anunciar: registro de anunciantes (se activa al confirmar el correo y con la aprobación del admin). */
export default function AdvertiserSignup() {
  const [open, setOpen] = useState(false);
  useEffect(() => { fetch('/api/v1/auth/config').then(r => r.json()).then(c => setOpen(!!c.publicSignup)).catch(() => {}); }, []);
  if (!open) return null;
  return <section className="adv-signup"><div className="container">
    <div className="adv-card">
      <div>
        <span className="eyebrow">ANUNCIA CON MI CASA</span>
        <h2>Crea tu cuenta de anunciante</h2>
        <p className="muted">Regístrate en un minuto. Confirmas tu correo, el equipo de Mi Casa revisa tu cuenta y te avisamos por correo en cuanto puedas publicar.</p>
        <ol className="adv-steps"><li>Regístrate</li><li>Confirma tu correo</li><li>Te aprobamos y publicas</li></ol>
      </div>
      <div className="adv-btns">
        <Link className="button button-navy" href="/acceso?registro=1&rol=AGENT">Soy agente / asesor</Link>
        <Link className="button button-outline" href="/acceso?registro=1&rol=AGENCY">Soy agencia</Link>
        <Link className="button button-outline" href="/acceso?registro=1&rol=DEVELOPER">Soy desarrolladora</Link>
      </div>
    </div>
  </div></section>;
}
