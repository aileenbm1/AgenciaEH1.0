/** Módulos (secciones que crea el administrador sin programar): tipos y formato de valores. */
export type FieldType = 'text' | 'textarea' | 'number' | 'price' | 'date' | 'select' | 'boolean' | 'image' | 'link' | 'phone' | 'email';
export type ModField = { key: string; label: string; type: FieldType; required: boolean; options: string[]; filter: boolean };
export type Placement = 'menu' | 'home' | 'property' | 'footer';
export type ModuleDef = { id: string; slug: string; name: string; icon: string; description: string; preset: string | null; enabled: boolean; placements: Placement[]; contributors: string[]; fields: ModField[] };
export type PublicModule = Omit<ModuleDef, 'contributors' | 'id'> & { entries: { id: string; data: Record<string, any>; createdAt: string }[] };
export type NavItem = { slug: string; name: string; icon: string; placements: Placement[] };

export const FIELD_LABEL: Record<FieldType, string> = {
  text: 'Texto corto', textarea: 'Texto largo', number: 'Número', price: 'Precio', date: 'Fecha', select: 'Lista de opciones',
  boolean: 'Sí / No', image: 'Imagen', link: 'Enlace (sitio web)', phone: 'Teléfono / WhatsApp', email: 'Correo',
};
export const PLACEMENT_LABEL: Record<Placement, string> = { menu: 'Menú superior', home: 'Bloque en el Inicio', property: 'En la ficha de cada propiedad', footer: 'Pie de página' };
export const CONTRIB_LABEL: Record<string, string> = { AGENT: 'Asesores', AGENCY: 'Agencias', DEVELOPER: 'Desarrolladoras' };

const mxn = (n: number) => `$${n.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
export const waLink = (p: string) => { const d = p.replace(/\D/g, ''); return `https://wa.me/${d.length === 10 ? '52' + d : d}`; };
export function fmtValue(f: ModField, v: any): string {
  if (v === null || v === undefined || v === '') return '';
  if (f.type === 'price') return mxn(Number(v));
  if (f.type === 'number') return Number(v).toLocaleString('es-MX');
  if (f.type === 'date') return new Date(String(v) + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  if (f.type === 'boolean') return v ? 'Sí' : 'No';
  return String(v);
}
/** Primer campo de texto = título; primera imagen = foto de la tarjeta. */
export const titleOf = (m: { fields: ModField[] }, d: Record<string, any>) => String(d[m.fields[0]?.key] || '');
export const imageOf = (m: { fields: ModField[] }, d: Record<string, any>) => { const f = m.fields.find(x => x.type === 'image' && d[x.key]); return f ? String(d[f.key]) : null; };
