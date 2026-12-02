import Link from 'next/link';
import { fmtValue, imageOf, ModField, PublicModule, titleOf, waLink } from '@/lib/modules';

/** Tarjeta de un registro: foto, título, datos cortos y botones de contacto. Todo como texto (sin HTML). */
export default function ModuleCard({ m, e }: { m: Pick<PublicModule, 'slug' | 'fields' | 'icon'>; e: PublicModule['entries'][number] }) {
  const d = e.data, img = imageOf(m, d);
  const short = m.fields.slice(1).filter((f: ModField) => ['select', 'date', 'price', 'number', 'text'].includes(f.type) && d[f.key] !== null && d[f.key] !== '' && d[f.key] !== undefined).slice(0, 3);
  const long = m.fields.find((f: ModField) => f.type === 'textarea' && d[f.key]);
  const phone = m.fields.find((f: ModField) => f.type === 'phone' && d[f.key]);
  const rating = m.fields.find((f: ModField) => f.type === 'number' && /calific|estrella/i.test(f.label) && d[f.key]);
  return <article className="mc">
    <Link href={`/${m.slug}/${e.id}`} className="mc-link" aria-label={titleOf(m, d)}>
      {img ? <img className="mc-img" src={img} alt="" loading="lazy" /> : <span className="mc-img mc-noimg" aria-hidden>{m.icon}</span>}
    </Link>
    <div className="mc-body">
      {rating && <span className="mc-stars" aria-label={`${d[rating.key]} de 5`}>{'★'.repeat(Math.max(0, Math.min(5, Math.round(Number(d[rating.key])))))}<i>{'★'.repeat(5 - Math.max(0, Math.min(5, Math.round(Number(d[rating.key])))))}</i></span>}
      <Link href={`/${m.slug}/${e.id}`} className="mc-title">{titleOf(m, d)}</Link>
      {short.filter(f => f !== rating).length > 0 && <small className="mc-meta">{short.filter(f => f !== rating).map(f => fmtValue(f, d[f.key])).join(' · ')}</small>}
      {long && <p className="mc-text">{String(d[long.key]).slice(0, 160)}{String(d[long.key]).length > 160 ? '…' : ''}</p>}
      {phone && <a className="cbtn wa mc-wa" href={waLink(String(d[phone.key]))} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
    </div>
  </article>;
}
