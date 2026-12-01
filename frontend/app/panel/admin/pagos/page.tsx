"use client";
import { useEffect, useState } from 'react';
import { BadgeDollarSign } from 'lucide-react';
import ProtectedPanel from '@/components/protected-panel';
import AdminShell from '@/components/admin/admin-shell';
import AdminPayments from '@/components/admin/admin-payments';
import AdminMetrics from '@/components/admin/admin-metrics';
import RegisterPayment from '@/components/admin/register-payment';
import PayoutForm from '@/components/payout-form';
import PlansEditor from '@/components/membership/plans-editor';
import ReceiptsReview from '@/components/membership/receipts-review';
import { refreshPending } from '@/components/admin/use-pending';
import { SessionUser } from '@/lib/auth';

function Pagos({ user }: { user: SessionUser }) {
  const [key, setKey] = useState(0); const [reg, setReg] = useState(false);
  useEffect(() => { if (new URLSearchParams(location.search).get('registrar')) setReg(true); }, []);
  return <AdminShell user={user} active="membresias">
    <div className="adm-top"><div><h1>Membresías</h1><p className="adm-date">Lo que pagan agentes, agencias y desarrolladoras por publicar. Se paga por transferencia o en efectivo: apruebas su comprobante o registras el pago. Si vence, sus propiedades se ocultan.</p></div>
      <div className="adm-top-acts"><button type="button" className="button button-navy" onClick={() => setReg(true)}><BadgeDollarSign size={16} aria-hidden /> Registrar pago</button></div></div>
    <AdminMetrics refreshKey={key} />
    <ReceiptsReview onChange={() => setKey(k => k + 1)} />
    <section className="adm-sec"><div className="adm-sec-h"><h2>Planes y precios</h2></div><PlansEditor /></section>
    <AdminPayments refreshKey={key} />
    <section className="adm-sec"><div className="adm-sec-h"><h2>Datos para cobrar membresías</h2></div>
      <p className="muted" style={{ marginTop: -6 }}>Los ven los agentes, agencias y desarrolladoras en “Mi membresía”, con botones para copiarlos, y en los avisos de vencimiento (30 y 7 días antes y el día que vence).</p>
      <PayoutForm endpoint="/admin/membership-payinfo" membership /></section>
    {reg && <RegisterPayment onClose={() => setReg(false)} onSaved={() => { setKey(k => k + 1); refreshPending(); }} />}
  </AdminShell>;
}
export default function Page() { return <ProtectedPanel allowed={['ADMIN']}>{user => <Pagos user={user} />}</ProtectedPanel>; }
