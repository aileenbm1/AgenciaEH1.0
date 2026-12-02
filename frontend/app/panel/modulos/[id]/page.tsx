"use client";
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ProtectedPanel from '@/components/protected-panel';
import PublisherShell from '@/components/publisher/publisher-shell';
import ModuleEntries from '@/components/modules/module-entries';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <ProtectedPanel allowed={['AGENT', 'AGENCY', 'DEVELOPER']}>{user => <PublisherShell user={user} active="modulos"><Link href="/panel/modulos" className="back-link">← Módulos</Link><ModuleEntries user={user} id={id} /></PublisherShell>}</ProtectedPanel>;
}
