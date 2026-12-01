"use client";
import { ROLES, PROPERTY_STATUS } from '@/lib/roles';

/** Guía interna de roles y flujos (solo administradores). */
export default function HowItWorksContent() {
  const roles = Object.values(ROLES);
  return <main className="page-wrap">
    <div className="page-heading">
      <span className="eyebrow">CÓMO FUNCIONA · SOLO ADMINISTRADORES</span>
      <h1>Una plataforma, cinco tipos de cuenta</h1>
      <p>Quien anuncia registra la propiedad, Mi Casa la revisa y, al aprobarla, cualquier persona puede encontrarla y contactar al asesor.</p>
    </div>

    <section className="flow big">
      <h2 className="panel-subtitle">El recorrido de una propiedad</h2>
      <ol className="flow-steps">
        <li><span className="step-num">1</span><div><b>El agente o agencia la registra</b><p>Captura datos y fotos. Queda como <i className="status-pill neutral">{PROPERTY_STATUS.DRAFT.label}</i></p></div></li>
        <li><span className="step-num">2</span><div><b>La envía a revisión</b><p>Pasa a <i className="status-pill warn">{PROPERTY_STATUS.REVIEW.label}</i> y deja de poder editarse mientras tanto.</p></div></li>
        <li><span className="step-num">3</span><div><b>Un administrador decide</b><p>La aprueba → <i className="status-pill ok">{PROPERTY_STATUS.PUBLISHED.label}</i>, o la rechaza → <i className="status-pill bad">{PROPERTY_STATUS.REJECTED.label}</i> para que se corrija.</p></div></li>
        <li><span className="step-num">4</span><div><b>El comprador la encuentra</b><p>Aparece en el catálogo; el interesado contacta al asesor por WhatsApp o correo.</p></div></li>
      </ol>
    </section>

    <h2 className="panel-subtitle">¿Qué puede hacer cada cuenta?</h2>
    <div className="role-grid">
      {roles.map(r => <article key={r.id} className="role-card">
        <span className="role-badge">{r.label}</span>
        <p className="role-who">{r.who}</p>
        <p>{r.summary}</p>
        <h4>Puede</h4>
        <ul>{r.can.map(c => <li key={c}>{c}</li>)}</ul>
        {r.soon?.length ? <><h4>Próximamente</h4><ul className="soon">{r.soon.map(c => <li key={c}>{c}</li>)}</ul></> : null}
        <p className="muted"><b>¿Quién crea esta cuenta?</b> {r.accountBy}</p>
      </article>)}
    </div>

    <section className="faq">
      <h2 className="panel-subtitle">Preguntas frecuentes</h2>
      <details><summary>¿Cuál es la diferencia entre agente y agencia?</summary><p>Ambos publican con el mismo flujo. La agencia (y la desarrolladora) representa a una empresa: ve los prospectos y acepta las reservas de todo su equipo. El administrador crea todas estas cuentas y liga a cada agente con su agencia.</p></details>
      <details><summary>¿Por qué mi propiedad no aparece en el catálogo?</summary><p>Solo se muestran las propiedades aprobadas. Revisa su estado en “Mis propiedades”: si está en borrador, envíala a revisión; si fue rechazada, corrígela y reenvíala.</p></details>
      <details><summary>¿Necesito cuenta para buscar propiedades?</summary><p>No. El catálogo, compartir y escribir al asesor son públicos. Para guardar favoritos, búsquedas y reservar sí se necesita cuenta.</p></details>
      <details><summary>¿Quién crea las cuentas?</summary><p>Todos se registran solos y confirman su correo. Las cuentas de agentes, agencias y desarrolladoras además necesitan la aprobación del administrador. El administrador también puede crear cuentas.</p></details>
      <details><summary>¿Cómo funciona rentar o apartar?</summary><p>Todo es en línea: solicitud, aprobación, chat y documentos. Solo el pago es fuera de la plataforma, por transferencia o en persona; el agente, la agencia o el administrador acepta la solicitud y registra el pago.</p></details>
      <details><summary>¿Cuánto cuesta anunciar?</summary><p>Agentes, agencias y desarrolladoras pagan una membresía (mensual, semestral o anual) por transferencia o en efectivo. Desde “Mi membresía” ven el precio, copian los datos para pagar y suben su comprobante; el administrador lo aprueba y la membresía se activa. Si vence, sus propiedades se ocultan hasta renovarla.</p></details>
    </section>
  </main>;
}
