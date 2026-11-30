"use client";
import Link from 'next/link';
import { FormEvent, useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import UserAvatar from '@/components/user-avatar';
import ProtectedPanel from '@/components/protected-panel';
import { updateProfile, roleHome, SessionUser, uploadImage } from '@/lib/auth';
import { ROLES } from '@/lib/roles';

function Profile({ initial }: { initial: SessionUser }) {
  const [u, setU] = useState(initial);
  const [name, setName] = useState(initial.fullName); const [phone, setPhone] = useState(initial.phone || '');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [busyPhoto, setBusyPhoto] = useState(false); const file = useRef<HTMLInputElement>(null);
  // Foto de perfil: se recorta al centro en cuadrado de 512 px y se guarda al instante.
  async function pickPhoto(f?: File) {
    setMsg(''); setErr(''); if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setErr('Usa una foto JPG, PNG o WebP.'); return; }
    setBusyPhoto(true);
    try {
      const img = await createImageBitmap(f); const side = Math.min(img.width, img.height), out = Math.min(512, side);
      const c = document.createElement('canvas'); c.width = c.height = out;
      c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.86)); if (!blob) throw new Error('No se pudo leer la foto.');
      const url = await uploadImage(blob, 'perfil.jpg');
      setU(await updateProfile({ photoUrl: url })); setMsg('Foto actualizada. Ya se ve en tu menú.');
    } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo subir la foto.'); }
    finally { setBusyPhoto(false); if (file.current) file.current.value = ''; }
  }
  async function removePhoto() { setMsg(''); setErr(''); try { setU(await updateProfile({ photoUrl: '' })); setMsg('Quitamos tu foto.'); } catch (x) { setErr(x instanceof Error ? x.message : 'No se pudo quitar.'); } }
  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(''); setErr('');
    try { setU(await updateProfile({ fullName: name, phone })); setMsg('Tus datos se actualizaron correctamente.'); }
    catch (x) { setErr(x instanceof Error ? x.message : 'No fue posible guardar.'); }
  }
  const role = ROLES[u.role];
  return <main className="auth-wrap"><section className="auth-card">
    <Link href={roleHome[u.role]} className="back-link">← Volver a mi panel</Link>
    <span className="eyebrow" style={{ display: 'block', marginTop: 18 }}>MI CUENTA</span>
    <h1>Tu perfil</h1>
    <span className="role-badge">{role.label}</span>
    <p className="muted lead">{u.email} · {u.emailVerified ? 'Correo verificado' : 'Correo pendiente de verificación'}</p>
    {u.role !== 'BUYER' && <div className="me-photo">
      <UserAvatar className="me-av" name={u.fullName} photoUrl={u.photoUrl} />
      <div>
        <b>Foto de perfil</b>
        <small className="muted">Se ve en tu menú y en el panel. Usa una foto clara de tu cara o el logotipo de tu empresa.</small>
        <div className="me-photo-acts">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => pickPhoto(e.target.files?.[0])} />
          <button type="button" className="button button-outline btn-sm" disabled={busyPhoto} onClick={() => file.current?.click()}><Camera size={15} aria-hidden /> {busyPhoto ? 'Subiendo…' : u.photoUrl ? 'Cambiar foto' : 'Subir foto'}</button>
          {u.photoUrl && <button type="button" className="inline-link red" onClick={removePhoto}><Trash2 size={14} aria-hidden /> Quitar</button>}
        </div>
      </div>
    </div>}
    <form onSubmit={save}>
      <label>Nombre completo<input value={name} onChange={e => setName(e.target.value)} required minLength={2} /></label>
      <label>Teléfono y WhatsApp<input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={25} placeholder="10 dígitos, ej. 4771234567" /><small className="muted">Con este número te contactan por WhatsApp, llamada o mensaje en tus reservas y propiedades.</small></label>
      {err && <p role="alert" className="auth-error">{err}</p>}
      {msg && <p className="notice ok" role="status">{msg}</p>}
      <button className="button button-navy full">Guardar cambios</button>
    </form>
    <small className="muted">Tu tipo de cuenta no se puede cambiar desde aquí. Si lo necesitas, contacta al administrador.</small>
  </section></main>;
}

export default function Cuenta() {
  return <ProtectedPanel allowed={['BUYER', 'AGENT', 'AGENCY', 'DEVELOPER', 'ADMIN']}>{u => <Profile initial={u} />}</ProtectedPanel>;
}
