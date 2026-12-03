"use client";
import { useEffect, useMemo, useState } from 'react';
import { ApiImage } from '@/lib/properties';
import { IMAGE_LABELS } from '@/lib/roles';

const OTHER = 'Otras';
/** Orden de las etiquetas: el de la lista de etiquetas; las que no tienen etiqueta van al final como "Otras". */
const rank = (l: string) => { const i = IMAGE_LABELS.indexOf(l); return l === OTHER ? 999 : i < 0 ? 500 : i; };

/**
 * Galería de la ficha organizada por etiquetas: botones para ver solo "Cocina", "Recámaras", etc.,
 * foto grande y miniaturas agrupadas por etiqueta. La portada sigue siendo la primera en "Todas".
 */
export default function PropertyGallery({ images, title }: { images: ApiImage[]; title: string }) {
  const photos = images.length ? images : [{ url: '/placeholder-property.svg', label: null, position: 0 }];
  const labelOf = (p: { label?: string | null }) => (p.label || '').trim() || OTHER;
  // Grupos por etiqueta (solo se muestran los botones si hay al menos 2 etiquetas distintas).
  const groups = useMemo(() => {
    const m = new Map<string, number>(); photos.forEach(p => m.set(labelOf(p), (m.get(labelOf(p)) || 0) + 1));
    return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [photos]);
  const useTabs = groups.length >= 2;
  const [tab, setTab] = useState('');
  // "Todas": portada primero y luego el resto agrupado por etiqueta.
  const list = useMemo(() => {
    if (tab) return photos.filter(p => labelOf(p) === tab);
    if (!useTabs) return photos;
    const [cover, ...rest] = photos;
    return [cover, ...rest.map((p, k) => ({ p, k })).sort((a, b) => rank(labelOf(a.p)) - rank(labelOf(b.p)) || a.k - b.k).map(x => x.p)];
  }, [photos, tab, useTabs]);
  const [i, setI] = useState(0);
  useEffect(() => { const n = Number(new URLSearchParams(window.location.search).get('foto')); if (n >= 1 && n <= photos.length) setI(Math.max(0, list.indexOf(photos[n - 1]))); }, [photos.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t: string) => { setTab(t); setI(0); };
  const cur = list[Math.min(i, list.length - 1)];
  return <div className="gallery">
    {useTabs && <div className="gallery-tabs" role="tablist" aria-label="Fotos por espacio">
      <button type="button" role="tab" aria-selected={!tab} className={!tab ? 'on' : ''} onClick={() => pick('')}>Todas <i>{photos.length}</i></button>
      {groups.map(([g, n]) => <button key={g} type="button" role="tab" aria-selected={tab === g} className={tab === g ? 'on' : ''} onClick={() => pick(g)}>{g} <i>{n}</i></button>)}
    </div>}
    <div className="detail-image" style={{ backgroundImage: `url(${cur.url})` }} role="img" aria-label={cur.label || title}>
      {cur.label && <span className="gallery-label">{cur.label}</span>}
      <span className="gallery-count">{i + 1} / {list.length}</span>
      {list.length > 1 && <>
        <button type="button" className="gallery-nav prev" onClick={() => setI((i - 1 + list.length) % list.length)} aria-label="Foto anterior">‹</button>
        <button type="button" className="gallery-nav next" onClick={() => setI((i + 1) % list.length)} aria-label="Foto siguiente">›</button>
      </>}
    </div>
    {list.length > 1 && <ul className="gallery-thumbs">{list.map((p, k) => <li key={p.url + k}>
      <button type="button" className={k === i ? 'is-on' : ''} onClick={() => setI(k)} style={{ backgroundImage: `url(${p.url})` }} aria-label={`${k + 1}. ${p.label || 'Foto'}`}>
        <span>{k + 1}{p.label ? ` · ${p.label}` : ''}</span>
      </button>
    </li>)}</ul>}
  </div>;
}
