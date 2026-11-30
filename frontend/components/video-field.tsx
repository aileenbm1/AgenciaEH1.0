"use client";
import { useEffect, useRef, useState } from 'react';
import { Link2, Trash2, Upload } from 'lucide-react';
import { authJson, uploadVideo } from '@/lib/auth';
import VideoPlayer, { videoEmbedSrc } from './video-player';

let limitCache: number | null = null;

/**
 * Campo de video: pegar un enlace de YouTube/Vimeo o subir un video corto (MP4, MOV o WebM).
 * value: el enlace o la ruta del video subido ('' = sin video).
 */
export default function VideoField({ value, onChange, label = 'Video' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const uploaded = /^\/api\/v1\/media\/videos\//.test(value || '');
  const [mode, setMode] = useState<'link' | 'file'>(uploaded ? 'file' : 'link');
  const [link, setLink] = useState(uploaded ? '' : value || '');
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [maxMb, setMaxMb] = useState<number | null>(limitCache);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (limitCache === null) authJson<{ maxMb: number }>('/uploads/video-limit').then(d => { limitCache = d.maxMb; setMaxMb(d.maxMb); }).catch(() => setMaxMb(50)); }, []);
  useEffect(() => { if (!uploaded && value !== link && mode === 'link') setLink(value || ''); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (f?: File) => {
    setError(''); if (!f) return;
    const max = (maxMb || 50) * 1024 * 1024;
    if (f.size > max) { setError(`El video pesa ${Math.ceil(f.size / 1048576)} MB y el máximo es ${maxMb || 50} MB. Recórtalo en tu celular o súbelo a YouTube y pega el enlace.`); return; }
    setPct(0);
    try { onChange(await uploadVideo(f, setPct)); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir el video.'); } finally { setPct(null); if (input.current) input.current.value = ''; }
  };
  const setL = (v: string) => { setLink(v); setError(''); onChange(v.trim()); };
  const linkBad = mode === 'link' && link.trim() && !videoEmbedSrc(link);

  return <div className="vf">
    <b className="small">{label}</b>
    <div className="vf-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'link'} className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}><Link2 size={15} aria-hidden /> Enlace de YouTube o Vimeo</button>
      <button type="button" role="tab" aria-selected={mode === 'file'} className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')}><Upload size={15} aria-hidden /> Subir video</button>
    </div>
    {mode === 'link' ? <>
      <input maxLength={300} value={link} onChange={e => setL(e.target.value)} placeholder="https://youtu.be/… o https://vimeo.com/…" aria-label="Enlace del video" />
      {linkBad ? <small className="bad-text">Ese enlace no es de YouTube ni de Vimeo.</small> : <small className="muted">Consejo: en YouTube súbelo como “No listado” para que solo lo vea quien tenga el enlace.</small>}
    </> : <>
      <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" hidden onChange={e => pick(e.target.files?.[0])} />
      {pct !== null ? <div className="vf-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /><span>Subiendo… {pct}%</span></div>
        : <button type="button" className="button button-outline" onClick={() => input.current?.click()}><Upload size={15} aria-hidden /> {uploaded ? 'Cambiar video' : 'Elegir video'}</button>}
      <small className="muted">MP4, MOV (iPhone) o WebM · hasta {maxMb ?? 50} MB (alrededor de {Math.max(1, Math.round((maxMb ?? 50) / 20))} min grabado con celular).</small>
    </>}
    {error && <small className="bad-text" role="alert">{error}</small>}
    {value && !linkBad && <div className="vf-preview"><VideoPlayer url={value} title={label} />
      <button type="button" className="inline-link red" onClick={() => { onChange(''); setLink(''); }}><Trash2 size={14} aria-hidden /> Quitar video</button></div>}
  </div>;
}
