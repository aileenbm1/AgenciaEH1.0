import { promises as dns } from 'dns';

/** Errores de dedo comunes → dominio correcto. */
const TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'hotamil.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'outloo.com': 'outlook.com', 'otlook.com': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahho.com': 'yahoo.com', 'yahoo.com.mz': 'yahoo.com.mx',
  'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com', 'icoud.com': 'icloud.com', 'live.con': 'live.com', 'prodigy.net': 'prodigy.net.mx',
};

/** Correos desechables (duran minutos): no sirven para una cuenta. */
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'tempmail.net', 'yopmail.com', 'yopmail.net',
  'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'moakt.com', 'tempail.com', 'burnermail.io', 'mailnesia.com', 'spamgourmet.com', 'tempr.email', 'discard.email']);

const withTimeout = <T>(p: Promise<T>, ms = 4000) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), ms))]);
const NOT_FOUND = ['ENOTFOUND', 'ENODATA', 'NXDOMAIN'];

/** ¿El servidor puede consultar DNS? (si no, no se rechaza a nadie por esto). Se recuerda 10 min. */
let dnsOk: { v: boolean; at: number } | null = null;
async function dnsWorks() {
  if (dnsOk && Date.now() - dnsOk.at < 600_000) return dnsOk.v;
  let v = false;
  try { v = (await withTimeout(dns.resolveMx('gmail.com'))).length > 0; } catch { v = false; }
  dnsOk = { v, at: Date.now() };
  return v;
}

/**
 * Revisa que el correo pueda existir: sin errores de dedo conocidos, que no sea desechable y que su dominio reciba correos (registro MX).
 * Devuelve el mensaje de error o null si está bien. La prueba definitiva es el enlace de confirmación que se envía después.
 */
export async function checkEmailDomain(email: string): Promise<string | null> {
  const domain = email.split('@')[1]?.toLowerCase().trim();
  if (!domain) return 'Escribe un correo electrónico válido.';
  if (TYPOS[domain]) return `¿Quisiste decir ${email.split('@')[0]}@${TYPOS[domain]}? Revisa cómo está escrito tu correo.`;
  if (DISPOSABLE.has(domain)) return 'Usa tu correo personal o de trabajo: los correos temporales no se permiten.';
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    // "MX nulo" (RFC 7505): el dominio declara que no recibe correos.
    if (!mx.length || mx.every(r => !r.exchange || r.exchange === '.')) return `El dominio "${domain}" no recibe correos. Revisa que tu correo esté bien escrito.`;
    return null;
  } catch (e: any) {
    if (!NOT_FOUND.includes(e?.code)) return null; // no se pudo consultar: se deja pasar
    // Sin MX: se acepta si el dominio existe (algunos reciben en su dirección principal).
    try { if ((await withTimeout(dns.resolve4(domain))).length) return null; } catch { /* sigue */ }
    if (!(await dnsWorks())) return null; // el servidor no tiene DNS: no se puede saber
    return `El correo no existe: el dominio "${domain}" no está registrado. Revisa que esté bien escrito.`;
  }
}
