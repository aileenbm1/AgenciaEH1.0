"use client";
import { useEffect, useState } from 'react';
import { authJson } from '@/lib/auth';

/** Tamaño máximo de los videos que se suben al sitio (cuida el espacio del plan de Hostinger). */
export default function VideoSettings() {
  const [c, setC] = useState<{ maxMb: number; hardMax: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => { authJson<{ maxMb: number; hardMax: number }>('/uploads/video-settings').then(setC).catch(() => {}); }, []);
  if (!c) return null;
  const save = async () => { setMsg(null); try { setC(await authJson('/uploads/video-settings', { method: 'PATCH', body: JSON.stringify({ maxMb: c.maxMb }) })); setMsg({ ok: true, t: 'Guardado.' }); } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : 'No se pudo guardar.' }); } };
  return <section className="adm-sec"><div className="adm-card adm-pad exp-card">
    <b>Videos subidos</b>
    <p className="muted">Los anunciantes pueden pegar un enlace de YouTube o Vimeo (no ocupa espacio) o subir un video corto. Cada video subido ocupa espacio de tu plan de Hostinger: 50 MB son unos 2–3 minutos grabados con celular.</p>
    <div className="exp-row"><label>Tamaño máximo por video<input type="number" min={5} max={c.hardMax} value={c.maxMb} onChange={e => setC({ ...c, maxMb: Number(e.target.value) })} /> MB</label><small className="muted">Entre 5 y {c.hardMax} MB.</small></div>
    <div className="exp-acts"><button type="button" className="button button-navy" onClick={save}>Guardar</button>{msg && <span className={msg.ok ? 'ok-text' : 'bad-text'} role="status">{msg.t}</span>}</div>
  </div></section>;
}
