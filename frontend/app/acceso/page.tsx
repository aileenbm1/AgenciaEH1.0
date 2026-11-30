"use client";
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MailCheck } from 'lucide-react';
import PasswordInput from '@/components/password-input';
import { apiAuth, authenticate, getCurrentUser, roleHome, UserRole } from '@/lib/auth';
import { ROLES } from '@/lib/roles';

type Mode = 'login' | 'register';
type SignupRole = 'BUYER' | 'AGENT' | 'AGENCY' | 'DEVELOPER';
const SIGNUP: SignupRole[] = ['BUYER', 'AGENT', 'AGENCY', 'DEVELOPER'];
const PICK: Record<SignupRole, { title: string; who: string }> = {
  BUYER: { title: 'Comprador o inquilino', who: 'Busco casa para comprar o rentar' },
  AGENT: { title: 'Agente / asesor', who: 'Soy asesor o dueño y quiero anunciar' },
  AGENCY: { title: 'Agencia', who: 'Inmobiliaria con equipo de asesores' },
  DEVELOPER: { title: 'Desarrolladora', who: 'Fraccionamientos, torres o preventas' },
};
const NAME_LABEL: Record<SignupRole, string> = { BUYER: 'Nombre completo', AGENT: 'Nombre completo', AGENCY: 'Nombre de la agencia', DEVELOPER: 'Nombre de la desarrolladora' };

export default function Access() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  // El registro público solo se muestra si la API lo permite (PUBLIC_SIGNUP).
  const [signupOpen, setSignupOpen] = useState(false);
  const [closedNotice, setClosedNotice] = useState(false);
  const [role, setRole] = useState<SignupRole>('BUYER');
  const [fullName, setFullName] = useState(''); const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [errCode, setErrCode] = useState('');
  const [next, setNext] = useState<string | null>(null);
  // Registro hecho: falta confirmar el correo (y, si es anunciante, la aprobación del admin).
  const [done, setDone] = useState<{ email: string; needsApproval: boolean } | null>(null);
  const [resent, setResent] = useState('');

  // Lee ?registro=1&rol=AGENT&next=/ruta sin depender de Suspense.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get('rol') as SignupRole | null;
    if (r && SIGNUP.includes(r)) setRole(r);
    const n = q.get('next'); if (n && /^\/(?![\/\\])/.test(n)) setNext(n); // solo rutas del sitio (no //otro-sitio.com)
    fetch('/api/v1/auth/config').then(r => r.json()).then(c => {
      const open = !!c.publicSignup; setSignupOpen(open);
      if (q.get('registro') || (r && r !== 'BUYER')) { if (open) setMode('register'); else setClosedNotice(true); }
    }).catch(() => {});
    // Si ya hay sesión, no tiene sentido mostrar este formulario.
    getCurrentUser().then(u => { if (u) router.replace(roleHome[u.role]); }).catch(() => {});
  }, [router]);

  function switchMode(m: Mode) { setMode(m); setError(''); setErrCode(''); setResent(''); }

  async function resend(to = done?.email || email) {
    setResent('');
    try { const d = await apiAuth('resend-verification', { email: to }); setResent(d.message); } catch (e) { setResent(e instanceof Error ? e.message : 'No se pudo reenviar.'); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setErrCode(''); setResent('');
    try {
      if (mode === 'register') {
        const d = await apiAuth('register', { fullName, email, password, role, ...(role !== 'BUYER' ? { phone } : {}) });
        setDone({ email: d.email || email, needsApproval: !!d.needsApproval }); setPassword('');
        return;
      }
      const result = await authenticate('login', { email, password });
      router.push(next || roleHome[result.user.role as UserRole]);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error. Intenta nuevamente.');
      setErrCode((e as { code?: string })?.code || '');
    } finally { setBusy(false); }
  }

  const advertiser = role !== 'BUYER';
  const selected = ROLES[role];

  if (done) return <main className="auth-wrap"><section className="auth-card">
    <span className="auth-done-ico" aria-hidden><MailCheck size={30} strokeWidth={1.75} /></span>
    <h1>Revisa tu correo</h1>
    <p className="lead">Te enviamos un enlace a <b>{done.email}</b>. Ábrelo para confirmar que el correo es tuyo{done.needsApproval ? '.' : ' y activar tu cuenta.'}</p>
    <ol className="auth-steps">
      <li className="on"><b>Cuenta creada</b><small>Ya registramos tus datos.</small></li>
      <li><b>Confirma tu correo</b><small>Con el enlace que te enviamos (vence en 24 horas).</small></li>
      {done.needsApproval
        ? <li><b>El administrador aprueba tu cuenta</b><small>Te avisamos por correo y ya puedes entrar a publicar.</small></li>
        : <li><b>Ingresa</b><small>Con tu correo y tu contraseña.</small></li>}
    </ol>
    <p className="muted small">¿No te llegó? Revisa la carpeta de spam o correo no deseado.</p>
    <div className="auth-done-acts">
      <button type="button" className="button button-outline" onClick={() => resend()}>Reenviar correo</button>
      <button type="button" className="inline-link" onClick={() => { setDone(null); setResent(''); }}>Me equivoqué de correo</button>
    </div>
    {resent && <p className="notice" role="status">{resent}</p>}
    <Link className="small-link" href="/acceso" onClick={() => { setDone(null); switchMode('login'); }}>Ir a ingresar</Link>
  </section></main>;

  return <main className="auth-wrap"><section className={`auth-card${mode === 'register' ? ' wide' : ''}`}>
    <span className="eyebrow">BIENVENIDO A MI CASA</span>
    <h1>{mode === 'login' ? 'Qué gusto tenerte de vuelta.' : 'Crea tu cuenta'}</h1>
    <p className="muted lead">{mode === 'login'
      ? 'Ingresa y te llevaremos directo a tu panel según tu tipo de cuenta.'
      : 'Elige tu tipo de cuenta. Todas se activan confirmando tu correo.'}</p>

    {closedNotice && <div className="notice" role="status">El registro público está cerrado. Tu cuenta la crea el administrador de Mi Casa: pídele tu enlace de activación.</div>}
    <div className="auth-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'selected' : ''} onClick={() => switchMode('login')}>Ingresar</button>
      {signupOpen && <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'selected' : ''} onClick={() => switchMode('register')}>Crear cuenta</button>}
    </div>

    <form onSubmit={submit}>
      {mode === 'register' && <>
        <fieldset className="role-pick">
          <legend>¿Qué tipo de cuenta quieres?</legend>
          {SIGNUP.map(r => <label key={r} className={role === r ? 'on' : ''}>
            <input type="radio" name="role" value={r} checked={role === r} onChange={() => { setRole(r); setError(''); }} />
            <b>{PICK[r].title}</b><small>{PICK[r].who}</small>
          </label>)}
        </fieldset>
        <div className="role-explain">
          <p><b>{selected.label}</b>: {selected.summary}</p>
          {advertiser
            ? <p className="small"><b>Cómo se activa:</b> 1) confirmas tu correo, 2) el administrador de Mi Casa revisa y aprueba tu cuenta, 3) te avisamos por correo y empiezas a publicar.</p>
            : <p className="small">Al confirmar tu correo ya puedes guardar favoritos, rentar o apartar en línea y dar seguimiento a tus solicitudes.</p>}
        </div>
      </>}

      {mode === 'register' && <label>{NAME_LABEL[role]}<input value={fullName} onChange={e => setFullName(e.target.value)} required minLength={2} maxLength={100} autoComplete={role === 'AGENCY' || role === 'DEVELOPER' ? 'organization' : 'name'} placeholder={role === 'AGENCY' ? 'Ej. Inmobiliaria del Bajío' : role === 'DEVELOPER' ? 'Ej. Desarrollos Mirador' : 'Tu nombre'} /></label>}
      {mode === 'register' && advertiser && <label>Teléfono<input type="tel" value={phone} onChange={e => setPhone(e.target.value)} required pattern="[0-9+()\s\-]{10,20}" title="10 dígitos" autoComplete="tel" placeholder="10 dígitos" /><small className="muted">El administrador lo usa para confirmar tu cuenta.</small></label>}
      <label>Correo electrónico<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="nombre@correo.com" />{mode === 'register' && <small className="muted">Usa un correo real: te enviaremos un enlace para confirmarlo.</small>}</label>
      <label>Contraseña<PasswordInput value={password} onChange={e => setPassword(e.target.value)} required minLength={mode === 'register' ? 10 : 1} maxLength={72} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'register' ? 'Mínimo 10 caracteres' : 'Tu contraseña'} /></label>
      {mode === 'login' && <Link className="small-link" href="/recuperar">¿Olvidaste tu contraseña?</Link>}
      {error && (errCode === 'ACCOUNT_PENDING'
        ? <p role="status" className="notice">{error}</p>
        : <p role="alert" className="auth-error">{error}</p>)}
      {errCode === 'EMAIL_NOT_VERIFIED' && <button type="button" className="button button-outline full" onClick={() => resend(email)}>Enviarme otro enlace de confirmación</button>}
      {resent && <p className="notice" role="status">{resent}</p>}
      <button className="button button-navy full" type="submit" disabled={busy}>
        {busy ? 'Procesando…' : mode === 'login' ? 'Ingresar' : advertiser ? 'Solicitar mi cuenta' : 'Crear mi cuenta'}
      </button>
    </form>
    <small className="muted">{mode === 'login'
      ? signupOpen ? <>¿No tienes cuenta? <button type="button" className="inline-link" onClick={() => switchMode('register')}>Crea una aquí</button>. ¿Quieres anunciar? <button type="button" className="inline-link" onClick={() => { setRole('AGENT'); switchMode('register'); }}>Regístrate como anunciante</button>.</>
        : <>¿No tienes cuenta? Las cuentas las crea el administrador de Mi Casa. <Link className="inline-link" href="/anunciar">Solicítala aquí</Link>.</>
      : 'Te enviaremos un correo para confirmar tu cuenta.'}</small>
  </section></main>;
}
