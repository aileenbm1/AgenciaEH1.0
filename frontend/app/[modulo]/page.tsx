import { notFound } from 'next/navigation';
import { getJson } from '@/lib/api-transport';
import { PublicModule } from '@/lib/modules';
import ModuleList from '@/components/modules/module-list';
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ modulo: string }> }) {
  const { modulo } = await params;
  const { data: m } = await getJson<PublicModule>(`modules/public/${encodeURIComponent(modulo)}`);
  return m ? { title: `${m.name} · Mi Casa`, description: m.description || m.name } : {};
}

/** Página pública de un módulo creado por el administrador (ej. /blog, /proveedores). */
export default async function ModulePage({ params }: { params: Promise<{ modulo: string }> }) {
  const { modulo } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(modulo)) notFound();
  const { data: m } = await getJson<PublicModule>(`modules/public/${encodeURIComponent(modulo)}`);
  if (!m) notFound();
  return <main className="page-wrap">
    <section className="agency-hero mod-hero"><div><span className="eyebrow light">{m.icon} MI CASA</span><h1>{m.name}</h1>{m.description && <p>{m.description}</p>}</div></section>
    <ModuleList m={m} />
  </main>;
}
