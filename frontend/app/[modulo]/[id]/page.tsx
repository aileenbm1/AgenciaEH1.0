import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getJson } from '@/lib/api-transport';
import { fmtValue, imageOf, PublicModule, titleOf, waLink } from '@/lib/modules';
export const dynamic = 'force-dynamic';

async function load(modulo: string, id: string) {
  if (!/^[a-z0-9-]{2,60}$/.test(modulo)) return null;
  const { data: m } = await getJson<PublicModule>(`modules/public/${encodeURIComponent(modulo)}`);
  const e = m?.entries.find(x => x.id === id);
  return m && e ? { m, e } : null;
}
export async function generateMetadata({ params }: { params: Promise<{ modulo: string; id: string }> }) {
  const { modulo, id } = await params; const r = await load(modulo, id);
  return r ? { title: `${titleOf(r.m, r.e.data)} · ${r.m.name} · Mi Casa` } : {};
}

/** Detalle de un registro de un módulo: todos sus campos como texto, con botones de contacto. */
export default async function ModuleEntry({ params }: { params: Promise<{ modulo: string; id: string }> }) {
  const { modulo, id } = await params; const r = await load(modulo, id);
  if (!r) notFound();
  const { m, e } = r, d = e.data, img = imageOf(m, d);
  const rest = m.fields.slice(1).filter(f => f.type !== 'image' && d[f.key] !== null && d[f.key] !== '' && d[f.key] !== undefined);
  return <main className="page-wrap md-wrap">
    <Link href={`/${m.slug}`} className="back-link">← {m.name}</Link>
    <article className="md">
      {img && <img className="md-img" src={img} alt="" />}
      <h1>{titleOf(m, d)}</h1>
      <dl className="md-facts">{rest.filter(f => f.type !== 'textarea').map(f => <div key={f.key}><dt>{f.label}</dt><dd>
        {f.type === 'phone' ? <a className="cbtn wa" href={waLink(String(d[f.key]))} target="_blank" rel="noopener noreferrer">WhatsApp {String(d[f.key])}</a>
          : f.type === 'email' ? <a className="inline-link" href={`mailto:${d[f.key]}`}>{String(d[f.key])}</a>
          : f.type === 'link' ? <a className="inline-link" href={String(d[f.key])} target="_blank" rel="noopener noreferrer nofollow">{String(d[f.key]).replace(/^https?:\/\//, '')}</a>
          : fmtValue(f, d[f.key])}</dd></div>)}</dl>
      {rest.filter(f => f.type === 'textarea').map(f => <section key={f.key} className="md-text"><h3>{f.label}</h3><p>{String(d[f.key])}</p></section>)}
    </article>
  </main>;
}
