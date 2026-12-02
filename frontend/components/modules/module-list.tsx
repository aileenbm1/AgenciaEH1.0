"use client";
import { useMemo, useState } from 'react';
import { PublicModule } from '@/lib/modules';
import ModuleCard from './module-card';

/** Lista pública de un módulo con filtros (los campos de lista marcados como filtro). */
export default function ModuleList({ m }: { m: PublicModule }) {
  const filters = m.fields.filter(f => f.type === 'select' && f.filter);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const list = useMemo(() => m.entries.filter(e => filters.every(f => !sel[f.key] || e.data[f.key] === sel[f.key])
    && (!q.trim() || JSON.stringify(Object.values(e.data)).toLowerCase().includes(q.trim().toLowerCase()))), [m.entries, filters, sel, q]);
  return <>
    {(filters.length > 0 || m.entries.length > 6) && <div className="ml-filters">
      {filters.map(f => <div key={f.key} className="ml-chips" role="group" aria-label={f.label}>
        <button type="button" className={!sel[f.key] ? 'on' : ''} onClick={() => setSel({ ...sel, [f.key]: '' })}>Todos</button>
        {f.options.map(o => <button key={o} type="button" className={sel[f.key] === o ? 'on' : ''} onClick={() => setSel({ ...sel, [f.key]: o })}>{o}</button>)}
      </div>)}
      {m.entries.length > 6 && <input className="ml-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar…" aria-label="Buscar" />}
    </div>}
    {list.length === 0 ? <p className="muted">{m.entries.length ? 'No hay resultados con ese filtro.' : 'Pronto habrá información aquí.'}</p>
      : <div className="mc-grid">{list.map(e => <ModuleCard key={e.id} m={m} e={e} />)}</div>}
  </>;
}
