"use client";
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ProtectedPanel from '@/components/protected-panel';
import AdminShell from '@/components/admin/admin-shell';
import ModuleEntries from '@/components/modules/module-entries';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <ProtectedPanel allowed={['ADMIN']}>{user => <AdminShell user={user} active="modulos"><Link href="/panel/admin/modulos" className="back-link">← Módulos</Link><ModuleEntries user={user} id={id} /></AdminShell>}</ProtectedPanel>;
}
