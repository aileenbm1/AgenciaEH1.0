"use client";
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getCurrentUser, roleHome } from '@/lib/auth';

/** Ya no hay membresías: usar Mi Casa no tiene costo. La dirección vieja lleva al panel de cada quien. */
export default function Page() {
  const router = useRouter();
  useEffect(() => { getCurrentUser().then(u => router.replace(u ? roleHome[u.role] : '/acceso')).catch(() => router.replace('/acceso')); }, [router]);
  return <main className="auth-wrap"><p className="muted">Un momento…</p></main>;
}
