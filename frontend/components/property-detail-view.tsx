import { reviewProperty } from '@/lib/reservations';
import ModuleBlocks from '@/components/modules/module-blocks';
import Link from 'next/link';
import { ApiProperty, OPERATION_LABEL, toCard } from '@/lib/properties';
import { AVAILABILITY } from '@/lib/roles';
import { mxn, suffixOf } from '@/lib/data';
import PropertyContact from '@/components/property-contact';
import PropertyTools from '@/components/property-tools';
import ShareButtons from '@/components/share-buttons';
import PropertyGallery from '@/components/property-gallery';
import ReservationWidget from '@/components/reservation-widget';
import PropertyMap from '@/components/property-map';
import FanpageEditLink from '@/components/fanpage-edit-link';
import WatchBox from '@/components/watch-box';
import VideoPlayer from '@/components/video-player';

const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

/** Ficha de la propiedad. preview = vista previa del anunciante: sin formularios reales (no envía mensajes ni reservas). */
export default function PropertyDetailView({ raw, preview = false }: { raw: ApiProperty; preview?: boolean }) {
  const p = toCard(raw);
  const images = raw.images || [];
  const plans = images.filter(i => i.label === 'Plano');
  const av = raw.availability || 'AVAILABLE';
  const closed = av === 'RENTED' || av === 'SOLD';
  const isRent = raw.operation === 'RENT', both = raw.operation === 'BOTH';
  const showFrom = (isRent || both) && raw.availableFrom && raw.availableFrom > new Date().toISOString().slice(0, 10);
  const yes = (v: string) => v === '1' ? 'Sí' : v === '0' ? 'No' : v;
  const custom = (raw.customFields || []).filter(f => raw.custom?.[f.key]).map(f => ({ label: f.label, value: f.type === 'BOOLEAN' ? yes(raw.custom![f.key]) : raw.custom![f.key] }));
  const facts: [string, string][] = [
    ['Operación', OPERATION_LABEL[raw.operation]], ['Categoría', raw.category || '—'], ['Tipo', raw.propertyType],
    ['Recámaras', String(raw.bedrooms ?? '—')], ['Baños', String(raw.bathrooms ?? '—')],
    ['Construcción', raw.builtArea ? `${Number(raw.builtArea)} m²` : '—'], ['Terreno', raw.landArea ? `${Number(raw.landArea)} m²` : '—'],
    ...(showFrom ? [['Disponible a partir de', fmtDate(raw.availableFrom!)] as [string, string]] : []),
  ];
  return <main className="page-wrap">
    {!preview && <Link href="/propiedades" className="back-link">← Volver a propiedades</Link>}
    {closed && <div className="notice" role="status"><b>Esta propiedad ya no está disponible</b> ({AVAILABILITY[av].label.toLowerCase()}). <Link className="inline-link" href="/propiedades">Ver propiedades disponibles</Link>.</div>}
    <div className="detail-grid">
      <div>
        <PropertyGallery images={images} title={p.title} />
        {raw.videoUrl && <section className="detail-section detail-video"><h3>Video</h3><VideoPlayer url={raw.videoUrl} title={`Video de ${p.title}`} poster={images[0]?.url} /></section>}
        <header className="detail-head">
          <span className="eyebrow">{OPERATION_LABEL[raw.operation].toUpperCase()} · {p.city.toUpperCase()}{av === 'RESERVED' ? ' · APARTADA' : ''}</span>
          <h1>{p.title}</h1>
          <p className="muted">{p.neighborhood}, {p.city}</p>
          <div className="property-stats large"><span>{p.beds} recámaras</span><span>{p.baths} baños</span><span>{p.area} m²</span></div>
        </header>
        <section className="detail-section"><h3>Descripción</h3><p className="detail-text">{raw.description || 'Solicita más información sobre esta propiedad.'}</p></section>
        <section className="detail-section"><h3>Ficha técnica</h3>
          <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
        {custom.length > 0 && <section className="detail-section"><h3>Características</h3>
          <dl className="facts">{custom.map(c => <div key={c.label}><dt>{c.label}</dt><dd>{c.value}</dd></div>)}</dl></section>}
        {!closed && <ReservationWidget propertyId={raw.id} slug={raw.slug} operation={raw.operation} property={reviewProperty(raw)} demo={preview} />}
        {raw.latitude != null && raw.longitude != null && <section className="detail-section"><h3>Ubicación</h3>
          <PropertyMap lat={Number(raw.latitude)} lng={Number(raw.longitude)} title={p.title} exact={!!raw.showExactLocation} /></section>}
        {plans.length > 0 && <section className="detail-section"><h3>Plano de planta</h3>
          {plans.map((pl, k) => <figure key={pl.url + k} className="floor-plan"><img src={pl.url} alt={`Plano de ${p.title}`} />
            <figcaption>{[raw.builtArea ? `${Number(raw.builtArea)} m² de construcción` : '', raw.landArea ? `${Number(raw.landArea)} m² de terreno` : '', raw.bedrooms ? `${raw.bedrooms} recámaras` : '', raw.bathrooms ? `${raw.bathrooms} baños` : ''].filter(Boolean).join(' · ')}</figcaption></figure>)}
        </section>}
        <ModuleBlocks place="property" />
      </div>
      <aside className="detail-aside">
        {raw.priceMode === 'HIDE' || !(p.price > 0) ? <div className="detail-price ask">Precio a consultar{!preview && !closed && <a className="button button-gold" href="#contacto">Pídeme el precio</a>}</div>
          : <div className="detail-price">{raw.priceMode === 'FROM' && <small className="price-from">Desde </small>}{mxn(p.price)} {suffixOf(isRent, raw.priceSuffix) && <small>{suffixOf(isRent, raw.priceSuffix)}</small>}</div>}
        {raw.priceMode !== 'HIDE' && both && p.rentPrice ? <div className="detail-price rent">o renta {mxn(p.rentPrice)} <small>/ mes</small></div> : null}
        {(closed || av === 'RESERVED' || showFrom) && <div className="watch-state"><b>{av === 'RESERVED' ? 'Apartada por ahora' : closed ? `${AVAILABILITY[av].label} por ahora` : 'Disponible más adelante'}</b>
          {raw.availableFrom && raw.availableFrom > new Date().toISOString().slice(0, 10) ? <>Se libera aproximadamente el <b className="inline">{fmtDate(raw.availableFrom)}</b>.</> : av === 'RESERVED' ? 'Aún puedes escribir al asesor por si se libera.' : 'Te avisamos si vuelve a estar disponible.'}</div>}
        {!closed && <a className="button button-navy full" href="#reservar">{raw.operation === 'SALE' ? 'Apartar en línea' : 'Reservar en línea'}</a>}
        {preview ? <div className="fp-form-placeholder">Aquí aparecen los botones de guardar en favoritos y comparar, el formulario para escribirte y los botones para compartir.</div> : <>
          {(closed || av === 'RESERVED' || showFrom) && <WatchBox propertyId={raw.id} mode="unavailable" ownerName={raw.owner?.fullName} />}
          <PropertyTools propertyId={raw.id} slug={raw.slug} />
          {!(closed || av === 'RESERVED' || showFrom) && <WatchBox propertyId={raw.id} mode="price" />}
          {!closed && <div id="contacto"><PropertyContact propertyId={raw.id} title={p.title} owner={raw.owner} /></div>}
          <ShareButtons path={`/propiedades/${raw.slug}`} title={p.title} />
          <p className="fp-links"><Link className="small-link" href={`/propiedades/${raw.slug}/fanpage`}>Ver fanpage de la propiedad →</Link> <FanpageEditLink propertyId={raw.id} /></p>
        </>}
      </aside>
    </div>
  </main>;
}
