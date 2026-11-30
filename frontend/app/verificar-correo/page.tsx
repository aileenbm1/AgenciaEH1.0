"use client";
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MailCheck, MailX } from 'lucide-react';
import { apiAuth } from '@/lib/auth';

/** Abre el enlace del correo: confirma la cuenta. Los anunciantes quedan en espera de la aprobación del admin. */
function VerifyEmail() {
  const q = useSearchParams();
  const [st, setSt] = useState<{ ok: boolean | null; msg: string; pending?: boolean }>({ ok: null, msg: 'Confirmando tu correo…' });
  useEffect(() => {
    const token = q.get('token');
    if (!token) { setSt({ ok: false, msg: 'El enlace está incompleto. Ábrelo directamente desde el correo o pide uno nuevo.' }); return; }
    apiAuth('verify-email', { token }).then(d => setSt({ ok: true, msg: d.message, pending: !!d.pending })).catch(e => setSt({ ok: false, msg: e.message }));
  }, [q]);
  return <main className="auth-wrap"><section className="auth-card">
    {st.ok !== null && <span className={`auth-done-ico${st.ok ? '' : ' bad'}`} aria-hidden>{st.ok ? <MailCheck size={30} strokeWidth={1.75} /> : <MailX size={30} strokeWidth={1.75} />}</span>}
    <h1>{st.ok === null ? 'Un momento…' : st.ok ? 'Correo confirmado' : 'No se pudo confirmar'}</h1>
    <p className="lead" role="status">{st.msg}</p>
    {st.ok && st.pending && <ol className="auth-steps">
      <li className="on"><b>Cuenta creada</b></li>
      <li className="on"><b>Correo confirmado</b></li>
      <li><b>El administrador aprueba tu cuenta</b><small>Te avisaremos por correo. Normalmente toma menos de un día hábil.</small></li>
    </ol>}
    {st.ok === false && <p className="muted small">Ve a <b>Ingresar</b>, escribe tu correo y contraseña, y usa “Enviarme otro enlace de confirmación”.</p>}
    {st.ok !== null && <a className="button button-navy" href={st.ok && st.pending ? '/' : '/acceso'}>{st.ok && st.pending ? 'Volver al inicio' : 'Ir a ingresar'}</a>}
  </section></main>;
}

export default function Page() {
  return <Suspense fallback={<main className="auth-wrap"><section className="auth-card"><p className="muted">Cargando…</p></section></main>}><VerifyEmail /></Suspense>;
}
