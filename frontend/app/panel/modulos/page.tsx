"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import ProtectedPanel from '@/components/protected-panel';
import PublisherShell from '@/components/publisher/publisher-shell';
import { authJson, SessionUser } from '@/lib/auth';

type M = { id: string; slug: string; name: string; icon: string; description: string; mine: number; minePending: number };

/** Anunciante → Módulos: secciones donde el administrador le permite agregar registros. */
function Lista({ user }: { user: SessionUser }) {
  const [list, setList] = useState<M[] | null>(null);
  useEffect(() => { authJson<M[]>('/panel/modules').then(setList).catch(() => setList([])); }, []);
  return <PublisherShell user={user} active="modulos">
    <div className="adm-top"><div><h1>Módulos</h1><p className="adm-date">Secciones del sitio donde puedes publicar. Lo que agregues pasa por la aprobación del administrador.</p></div></div>
    {!list ? <p className="muted">Cargando…</p> : list.length === 0 ? <div className="adm-empty">Por ahora no hay secciones donde puedas publicar.</div>
      : <div className="adm-card">{list.map(m => <div key={m.id} className="mo-item"><span className="mo-noimg" aria-hidden>{m.icon}</span>
        <div className="mo-info"><b>{m.name}</b><small className="muted">{m.description || `/${m.slug}`} · {m.mine} tuyo{m.mine === 1 ? '' : 's'}{m.minePending ? ` · ${m.minePending} por aprobar` : ''}</small></div>
        <span className="mo-acts"><Link className="button button-navy btn-sm" href={`/panel/modulos/${m.id}`}>Abrir</Link></span></div>)}</div>}
  </PublisherShell>;
}
export default function Page() { return <ProtectedPanel allowed={['AGENT', 'AGENCY', 'DEVELOPER']}>{user => <Lista user={user} />}</ProtectedPanel>; }
