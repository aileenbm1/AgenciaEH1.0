import { redirect } from 'next/navigation';

/** Ya no hay membresías: usar Mi Casa no tiene costo. La dirección vieja lleva al Inicio del administrador. */
export default function Page() { redirect('/panel/admin'); }
