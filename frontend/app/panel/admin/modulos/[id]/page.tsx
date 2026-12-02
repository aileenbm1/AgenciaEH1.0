"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ProtectedPanel from '@/components/protected-panel';
import AdminShell from '@/components/admin/admin-shell';
import ModuleEditor, { blankModule } from '@/components/modules/module-editor';
import { authJson, SessionUser } from '@/lib/auth';
import { ModuleDef } from '@/lib/modules';

function Editor({ user }: { user: SessionUser }) {
  const { id } = useParams<{ id: string }>(); const isNew = id === 'nuevo';
  const [m, setM] = useState<ModuleDef | null>(null); const [err, setErr] = useState('');
  useEffect(() => { if (!isNew) authJson<ModuleDef>(`/admin/modules/${id}`).then(setM).catch(e => setErr(e.message)); }, [id, isNew]);
  return <AdminShell user={user} active="modulos">
    <Link href="/panel/admin/modulos" className="back-link">← Módulos</Link>
    <div className="adm-top"><div><h1>{isNew ? 'Nuevo módulo' : `Editar · ${m?.name || ''}`}</h1><p className="adm-date">Define su nombre, sus campos, dónde aparece y quién puede agregar registros. No se escribe código.</p></div>
      {!isNew && m && <div className="adm-top-acts"><Link className="button button-outline" href={`/panel/admin/modulos/${id}/registros`}>Ver registros</Link></div>}</div>
    {err && <div className="notice">{err}</div>}
    {isNew ? <ModuleEditor initial={blankModule()} /> : m ? <ModuleEditor key={m.id} initial={m} id={m.id} /> : !err && <p className="muted">Cargando…</p>}
  </AdminShell>;
}
export default function Page() { return <ProtectedPanel allowed={['ADMIN']}>{user => <Editor user={user} />}</ProtectedPanel>; }
