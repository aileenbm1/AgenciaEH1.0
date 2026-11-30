"use client";
import ProtectedPanel from '@/components/protected-panel';
import AdminShell from '@/components/admin/admin-shell';
import PayoutForm from '@/components/payout-form';

/** Datos bancarios del administrador: los ve el interesado en las reservas de las propiedades publicadas a nombre del administrador. */
export default function Page() {
  return <ProtectedPanel allowed={['ADMIN']}>{user => <AdminShell user={user} active="pagos">
    <div className="adm-top"><div><h1>Datos para recibir pagos</h1><p className="adm-date">Para las propiedades publicadas a tu nombre: el interesado los ve en su reserva <b>cuando la apruebas</b>, con una referencia, para transferirte y subir su comprobante. Mi Casa no cobra en línea.</p></div></div>
    <p className="muted">Las propiedades de cada agente, agencia o desarrolladora usan los datos que ellos capturan en su propio panel.</p>
    <PayoutForm endpoint="/panel/payout" />
  </AdminShell>}</ProtectedPanel>;
}
