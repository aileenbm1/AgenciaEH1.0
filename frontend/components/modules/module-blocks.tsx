"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NavItem, Placement, PublicModule } from '@/lib/modules';
import ModuleCard from './module-card';

let navCache: Promise<NavItem[]> | null = null;
/** Módulos activos (una sola consulta para menú y pie). */
export function useModulesNav(place: Placement) {
  const [items, setItems] = useState<NavItem[]>([]);
  useEffect(() => {
    navCache ||= fetch('/api/v1/modules/nav').then(r => (r.ok ? r.json() : [])).catch(() => []);
    navCache.then(l => setItems((l as NavItem[]).filter(x => x.placements.includes(place))));
  }, [place]);
  return items;
}
export function ModuleNavLinks({ place, className }: { place: Placement; className?: string }) {
  const items = useModulesNav(place);
  return <>{items.map(m => <Link key={m.slug} href={`/${m.slug}`} className={className}>{m.name}</Link>)}</>;
}

/** Bloques de módulos en el Inicio o en la ficha: últimos registros con "Ver todos". */
export default function ModuleBlocks({ place }: { place: 'home' | 'property' }) {
  const [list, setList] = useState<PublicModule[]>([]);
  useEffect(() => { fetch(`/api/v1/modules/blocks?place=${place}`).then(r => (r.ok ? r.json() : [])).then(setList).catch(() => setList([])); }, [place]);
  if (!list.length) return null;
  return <>{list.map(m => <section key={m.slug} className={`mod-block mod-block-${place}`}>
    <div className={place === 'home' ? 'container' : ''}>
      <div className="mod-block-h"><h2>{m.icon} {m.name}</h2><Link className="inline-link" href={`/${m.slug}`}>Ver todos →</Link></div>
      {m.description && place === 'home' && <p className="muted">{m.description}</p>}
      <div className="mc-grid">{m.entries.map(e => <ModuleCard key={e.id} m={m} e={e} />)}</div>
    </div>
  </section>)}</>;
}
