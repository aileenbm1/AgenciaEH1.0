import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { MailService } from '../mail/mail.service';
import { MEDIA_PATH_RE, removeMedia } from '../uploads/media';

/**
 * Módulos: secciones nuevas que el administrador agrega SIN programar.
 * Un módulo = nombre + campos (de tipos fijos) + dónde aparece + quién agrega registros.
 * Nadie escribe código ni HTML: cada valor se guarda como texto plano y se valida según su tipo.
 */
export const FIELD_TYPES = ['text', 'textarea', 'number', 'price', 'date', 'select', 'boolean', 'image', 'link', 'phone', 'email'] as const;
type FieldType = typeof FIELD_TYPES[number];
export type ModField = { key: string; label: string; type: FieldType; required: boolean; options: string[]; filter: boolean };
const PLACEMENTS = ['menu', 'home', 'property', 'footer'] as const;
const CONTRIB = ['AGENT', 'AGENCY', 'DEVELOPER'] as const;
const ICONS = ['🧩', '📰', '⭐', '🧰', '🏗', '🏷', '📝', '💼', '🎓', '🏦', '🛠', '📍', '📣', '🏡', '🤝', '📅'];
// Direcciones que ya usa el sitio: un módulo no puede llamarse igual.
const RESERVED = ['acceso', 'agencias', 'anunciar', 'api', 'asesores', 'como-funciona', 'comparar', 'cuenta', 'panel', 'p', 'propiedades', 'recuperar', 'restablecer-contrasena',
  'sin-conexion', 'verificar-correo', 'vista-previa', 'manifest', 'favicon', 'robots', 'sitemap', 'media', 'demo', 'admin', 'inicio', 'm', 'static', '_next'];
const LIMITS = { modules: 20, fields: 20, entriesPerModule: 500, text: 200, textarea: 5000, options: 30 };

const f = (key: string, label: string, type: FieldType, extra: Partial<ModField> = {}): ModField => ({ key, label, type, required: false, options: [], filter: false, ...extra });
export const PRESETS: Record<string, { name: string; slug: string; icon: string; description: string; fields: ModField[]; placements: string[]; contributors: string[] }> = {
  blog: { name: 'Blog', slug: 'blog', icon: '📰', description: 'Consejos para comprar, rentar y vender, y noticias de las colonias.', placements: ['menu', 'home'], contributors: [],
    fields: [f('titulo', 'Título', 'text', { required: true }), f('foto', 'Foto', 'image'), f('fecha', 'Fecha', 'date'), f('categoria', 'Categoría', 'select', { options: ['Consejos', 'Créditos', 'Colonias', 'Noticias'], filter: true }), f('resumen', 'Resumen', 'textarea'), f('contenido', 'Contenido', 'textarea', { required: true })] },
  testimonios: { name: 'Testimonios', slug: 'testimonios', icon: '⭐', description: 'Lo que opinan nuestros clientes.', placements: ['home'], contributors: ['AGENT', 'AGENCY', 'DEVELOPER'],
    fields: [f('nombre', 'Nombre del cliente', 'text', { required: true }), f('foto', 'Foto', 'image'), f('calificacion', 'Calificación (1 a 5)', 'number'), f('ciudad', 'Ciudad', 'text'), f('comentario', 'Comentario', 'textarea', { required: true })] },
  proveedores: { name: 'Proveedores recomendados', slug: 'proveedores', icon: '🧰', description: 'Notarías, mudanzas y valuadores de confianza.', placements: ['menu', 'property'], contributors: ['AGENCY', 'DEVELOPER'],
    fields: [f('nombre', 'Nombre del proveedor', 'text', { required: true }), f('servicio', 'Servicio', 'select', { options: ['Notaría', 'Mudanza', 'Avalúo', 'Crédito', 'Remodelación'], filter: true, required: true }), f('foto', 'Foto o logotipo', 'image'), f('whatsapp', 'WhatsApp', 'phone'), f('correo', 'Correo', 'email'), f('sitio', 'Sitio web', 'link'), f('descripcion', 'Descripción', 'textarea')] },
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<[^>]*>/g, '').trim().slice(0, max) : '');
const slugify = (v: string) => v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
const parse = <T>(v: any, d: T): T => { try { return v ? JSON.parse(v) : d; } catch { return d; } };

@Injectable()
export class ModulosService {
  constructor(private readonly db: DatabaseService, private readonly mail: MailService) {}

  private shape(r: any, withFields = true) {
    return { id: r.Id, slug: r.Slug, name: r.Name, icon: r.Icon || '🧩', description: r.Description || '', preset: r.Preset || null, enabled: !!r.Enabled,
      placements: parse<string[]>(r.Placements, []), contributors: parse<string[]>(r.Contributors, []), ...(withFields ? { fields: parse<ModField[]>(r.Fields, []) } : {}) };
  }

  /** Valida la definición del módulo: solo nombres, tipos fijos y opciones (sin código). */
  private cleanDef(d: any) {
    const name = clean(d?.name, 80); if (name.length < 2) throw new BadRequestException('Escribe el nombre del módulo.');
    const slug = slugify(clean(d?.slug, 60) || name); if (slug.length < 2) throw new BadRequestException('La dirección web no es válida.');
    if (RESERVED.includes(slug)) throw new BadRequestException(`La dirección "/${slug}" ya la usa el sitio. Elige otra.`);
    const icon = ICONS.includes(d?.icon) ? d.icon : '🧩';
    const raw = Array.isArray(d?.fields) ? d.fields.slice(0, LIMITS.fields) : [];
    const keys = new Set<string>();
    const fields: ModField[] = raw.map((x: any, i: number) => {
      const label = clean(x?.label, 60); if (!label) throw new BadRequestException(`Ponle nombre al campo ${i + 1}.`);
      const type = (FIELD_TYPES as readonly string[]).includes(x?.type) ? x.type as FieldType : 'text';
      let key = slugify(clean(x?.key, 40) || label).replace(/-/g, '_') || `campo_${i + 1}`;
      while (keys.has(key)) key = `${key}_${i + 1}`; keys.add(key);
      const options = type === 'select' ? (Array.isArray(x?.options) ? x.options : String(x?.options || '').split(',')).map((o: any) => clean(o, 40)).filter(Boolean).slice(0, LIMITS.options) : [];
      if (type === 'select' && !options.length) throw new BadRequestException(`Escribe las opciones de la lista "${label}" (separadas por comas).`);
      return { key, label, type, required: !!x?.required, options, filter: type === 'select' && !!x?.filter };
    });
    if (!fields.length) throw new BadRequestException('Agrega al menos un campo.');
    if (!['text', 'textarea'].includes(fields[0].type)) throw new BadRequestException('El primer campo debe ser de texto: se usa como título de cada registro.');
    const placements = (Array.isArray(d?.placements) ? d.placements : []).filter((p: string) => (PLACEMENTS as readonly string[]).includes(p));
    const contributors = (Array.isArray(d?.contributors) ? d.contributors : []).filter((p: string) => (CONTRIB as readonly string[]).includes(p));
    return { name, slug, icon, description: clean(d?.description, 300), fields, placements, contributors, enabled: d?.enabled !== false };
  }

  // ───────────── Administrador: módulos ─────────────
  async adminList() {
    const rows = await this.db.query<any>(`SELECT m.*, (SELECT COUNT(*) FROM SiteModuleEntries e WHERE e.ModuleId=m.Id AND e.Status='PUBLISHED') AS Pub,
      (SELECT COUNT(*) FROM SiteModuleEntries e WHERE e.ModuleId=m.Id AND e.Status='PENDING') AS Pend FROM SiteModules m ORDER BY m.Position, m.CreatedAt`);
    return { modules: rows.map((r: any) => ({ ...this.shape(r), published: Number(r.Pub), pending: Number(r.Pend) })),
      presets: Object.entries(PRESETS).map(([k, p]) => ({ key: k, name: p.name, icon: p.icon, description: p.description, active: rows.some((r: any) => r.Preset === k && r.Enabled) , created: rows.some((r: any) => r.Preset === k) })),
      icons: ICONS, fieldTypes: FIELD_TYPES };
  }
  async adminGet(id: string) {
    const [r] = await this.db.query<any>('SELECT * FROM SiteModules WHERE Id=?', [id]); if (!r) throw new NotFoundException('Módulo no encontrado.');
    return this.shape(r) as ReturnType<ModulosService['shape']> & { fields: ModField[] };
  }
  async create(d: any) {
    const [c] = await this.db.query<any>('SELECT COUNT(*) AS n FROM SiteModules'); if (Number(c.n) >= LIMITS.modules) throw new BadRequestException(`Máximo ${LIMITS.modules} módulos.`);
    const preset = d?.preset && PRESETS[d.preset] ? d.preset : null;
    if (preset) { const [ex] = await this.db.query<any>('SELECT Id FROM SiteModules WHERE Preset=?', [preset]); if (ex) { await this.db.execute('UPDATE SiteModules SET Enabled=1, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?', [ex.Id]); return this.adminGet(ex.Id); } }
    const def = this.cleanDef(preset ? PRESETS[preset] : d);
    const [dup] = await this.db.query<any>('SELECT Id FROM SiteModules WHERE Slug=?', [def.slug]); if (dup) throw new BadRequestException(`Ya hay un módulo en "/${def.slug}". Elige otra dirección.`);
    const id = randomUUID();
    await this.db.execute('INSERT INTO SiteModules(Id,Slug,Name,Icon,Description,Preset,Fields,Placements,Contributors,Enabled,Position) VALUES(?,?,?,?,?,?,?,?,?,?,(SELECT IFNULL(MAX(x.Position),0)+1 FROM SiteModules x))',
      [id, def.slug, def.name, def.icon, def.description, preset, JSON.stringify(def.fields), JSON.stringify(def.placements), JSON.stringify(def.contributors), def.enabled ? 1 : 0]);
    return this.adminGet(id);
  }
  async update(id: string, d: any) {
    const cur = await this.adminGet(id);
    if (Object.keys(d || {}).length === 1 && d.enabled !== undefined) { await this.db.execute('UPDATE SiteModules SET Enabled=?, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?', [d.enabled ? 1 : 0, id]); return this.adminGet(id); }
    const def = this.cleanDef({ ...cur, ...d });
    const [dup] = await this.db.query<any>('SELECT Id FROM SiteModules WHERE Slug=? AND Id<>?', [def.slug, id]); if (dup) throw new BadRequestException(`Ya hay un módulo en "/${def.slug}".`);
    await this.db.execute('UPDATE SiteModules SET Slug=?, Name=?, Icon=?, Description=?, Fields=?, Placements=?, Contributors=?, Enabled=?, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?',
      [def.slug, def.name, def.icon, def.description, JSON.stringify(def.fields), JSON.stringify(def.placements), JSON.stringify(def.contributors), def.enabled ? 1 : 0, id]);
    return this.adminGet(id);
  }
  async remove(id: string) {
    const m = await this.adminGet(id);
    const entries = await this.db.query<any>('SELECT Data FROM SiteModuleEntries WHERE ModuleId=?', [id]);
    await this.db.execute('DELETE FROM SiteModules WHERE Id=?', [id]);
    this.dropImages(m.fields, entries.map((e: any) => parse<Record<string, any>>(e.Data, {})));
    return { ok: true };
  }
  private dropImages(fields: ModField[], datas: Record<string, any>[]) {
    const urls = datas.flatMap(d => fields.filter(x => x.type === 'image').map(x => d[x.key]).filter((u: any) => typeof u === 'string' && MEDIA_PATH_RE.test(u)));
    if (urls.length) removeMedia(urls);
  }

  // ───────────── Registros (admin y anunciantes permitidos) ─────────────
  private async moduleFor(userId: string, role: string, id: string) {
    const m = await this.adminGet(id);
    if (role !== 'ADMIN' && !m.contributors.includes(role)) throw new ForbiddenException('No puedes agregar registros en este módulo.');
    return m;
  }
  /** Módulos donde el usuario puede agregar registros (para su panel). */
  async mine(userId: string, role: string) {
    const rows = await this.db.query<any>('SELECT * FROM SiteModules WHERE Enabled=1 ORDER BY Position, CreatedAt');
    const list = rows.map((r: any) => this.shape(r, false)).filter((m: any) => role === 'ADMIN' || m.contributors.includes(role));
    const counts = await this.db.query<any>('SELECT ModuleId, COUNT(*) AS n, SUM(Status=\'PENDING\') AS p FROM SiteModuleEntries WHERE OwnerId=? GROUP BY ModuleId', [userId]);
    return list.map((m: any) => { const c = counts.find((x: any) => x.ModuleId === m.id); return { ...m, mine: Number(c?.n || 0), minePending: Number(c?.p || 0) }; });
  }
  async entries(userId: string, role: string, id: string) {
    const m = await this.moduleFor(userId, role, id);
    const rows = await this.db.query<any>(`SELECT e.*, u.FullName FROM SiteModuleEntries e JOIN Users u ON u.Id=e.OwnerId WHERE e.ModuleId=? ${role === 'ADMIN' ? '' : 'AND e.OwnerId=?'}
      ORDER BY (e.Status='PENDING') DESC, e.CreatedAt DESC LIMIT 500`, role === 'ADMIN' ? [id] : [id, userId]);
    return { module: m, entries: rows.map((r: any) => ({ id: r.Id, data: parse(r.Data, {}), status: r.Status, reviewNote: r.ReviewNote, owner: r.FullName, mine: r.OwnerId === userId, createdAt: r.CreatedAt, updatedAt: r.UpdatedAt })) };
  }
  /** Valida cada valor según el tipo de su campo. Todo queda como texto plano. */
  private cleanData(fields: ModField[], d: any) {
    const out: Record<string, any> = {};
    for (const x of fields) {
      const v = d?.[x.key];
      let val: any = null;
      switch (x.type) {
        case 'text': val = clean(v, LIMITS.text) || null; break;
        case 'textarea': val = clean(v, LIMITS.textarea) || null; break;
        case 'number': case 'price': { const n = v === '' || v == null ? null : Number(v); if (n != null && (!isFinite(n) || Math.abs(n) > 1e10)) throw new BadRequestException(`"${x.label}" debe ser un número.`); val = n; break; }
        case 'date': { const s = clean(v, 10); if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new BadRequestException(`"${x.label}" no es una fecha válida.`); val = s || null; break; }
        case 'select': { const s = clean(v, 40); if (s && !x.options.includes(s)) throw new BadRequestException(`Elige una opción válida en "${x.label}".`); val = s || null; break; }
        case 'boolean': val = v === true || v === 'true' || v === 1 || v === '1'; break;
        case 'image': { const s = clean(v, 300); if (s && !MEDIA_PATH_RE.test(s)) throw new BadRequestException(`Sube de nuevo la imagen de "${x.label}".`); val = s || null; break; }
        case 'link': { const s = clean(v, 300); if (s && !/^https?:\/\/[^\s"'<>]+$/i.test(s)) throw new BadRequestException(`"${x.label}" debe empezar con https://`); val = s || null; break; }
        case 'phone': { const s = clean(v, 25).replace(/[^\d+\s()-]/g, ''); if (s && s.replace(/\D/g, '').length < 10) throw new BadRequestException(`"${x.label}" debe tener 10 dígitos.`); val = s || null; break; }
        case 'email': { const s = clean(v, 190).toLowerCase(); if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new BadRequestException(`"${x.label}" no es un correo válido.`); val = s || null; break; }
      }
      if (x.required && (val === null || val === '')) throw new BadRequestException(`Llena "${x.label}".`);
      out[x.key] = val;
    }
    return out;
  }
  async createEntry(userId: string, role: string, id: string, d: any) {
    const m = await this.moduleFor(userId, role, id);
    const [c] = await this.db.query<any>('SELECT COUNT(*) AS n FROM SiteModuleEntries WHERE ModuleId=?', [id]); if (Number(c.n) >= LIMITS.entriesPerModule) throw new BadRequestException('Este módulo llegó al máximo de registros.');
    const data = this.cleanData(m.fields, d?.data);
    const status = role === 'ADMIN' ? 'PUBLISHED' : 'PENDING';
    const eid = randomUUID();
    await this.db.execute('INSERT INTO SiteModuleEntries(Id,ModuleId,OwnerId,Data,Status) VALUES(?,?,?,?,?)', [eid, id, userId, JSON.stringify(data), status]);
    if (status === 'PENDING') this.notifyAdmins(m.name, String(data[m.fields[0].key] || ''), userId);
    return { id: eid, status };
  }
  async updateEntry(userId: string, role: string, id: string, eid: string, d: any) {
    const m = await this.moduleFor(userId, role, id);
    const [e] = await this.db.query<any>('SELECT * FROM SiteModuleEntries WHERE Id=? AND ModuleId=?', [eid, id]); if (!e) throw new NotFoundException('Registro no encontrado.');
    if (role !== 'ADMIN' && e.OwnerId !== userId) throw new ForbiddenException('Solo puedes editar tus registros.');
    const data = this.cleanData(m.fields, d?.data);
    const old = parse<Record<string, any>>(e.Data, {});
    // Lo que edita un anunciante vuelve a revisión.
    const status = role === 'ADMIN' ? (e.Status === 'REJECTED' ? 'PUBLISHED' : e.Status) : 'PENDING';
    await this.db.execute('UPDATE SiteModuleEntries SET Data=?, Status=?, ReviewNote=NULL, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?', [JSON.stringify(data), status, eid]);
    this.dropImages(m.fields.filter(x => x.type === 'image' && old[x.key] !== data[x.key]), [old]);
    if (status === 'PENDING' && role !== 'ADMIN') this.notifyAdmins(m.name, String(data[m.fields[0].key] || ''), userId);
    return { id: eid, status };
  }
  async deleteEntry(userId: string, role: string, id: string, eid: string) {
    const m = await this.moduleFor(userId, role, id);
    const [e] = await this.db.query<any>('SELECT * FROM SiteModuleEntries WHERE Id=? AND ModuleId=?', [eid, id]); if (!e) throw new NotFoundException('Registro no encontrado.');
    if (role !== 'ADMIN' && e.OwnerId !== userId) throw new ForbiddenException('Solo puedes borrar tus registros.');
    await this.db.execute('DELETE FROM SiteModuleEntries WHERE Id=?', [eid]);
    this.dropImages(m.fields, [parse(e.Data, {})]);
    return { ok: true };
  }
  async review(id: string, eid: string, d: { action?: string; note?: string }) {
    const [e] = await this.db.query<any>('SELECT e.*, u.Email, u.FullName, m.Name AS ModName, m.Fields FROM SiteModuleEntries e JOIN Users u ON u.Id=e.OwnerId JOIN SiteModules m ON m.Id=e.ModuleId WHERE e.Id=? AND e.ModuleId=?', [eid, id]);
    if (!e) throw new NotFoundException('Registro no encontrado.');
    const approve = d.action === 'approve'; if (!approve && d.action !== 'reject') throw new BadRequestException('Acción no válida.');
    const note = approve ? null : clean(d.note, 300) || 'Revisa la información y vuelve a enviarlo.';
    await this.db.execute('UPDATE SiteModuleEntries SET Status=?, ReviewNote=?, UpdatedAt=UTC_TIMESTAMP() WHERE Id=?', [approve ? 'PUBLISHED' : 'REJECTED', note, eid]);
    const title = String(parse<Record<string, any>>(e.Data, {})[parse<ModField[]>(e.Fields, [])[0]?.key] || '');
    this.mail.notify(e.Email, approve ? `Publicado en ${e.ModName} · Mi Casa` : `Revisa tu registro en ${e.ModName} · Mi Casa`, approve ? '¡Ya está publicado!' : 'Tu registro necesita cambios',
      approve ? `"${title}" ya se muestra en ${e.ModName}.` : `"${title}" no se publicó: ${note}`, 'Ir a mi panel', '/panel/modulos', 'Recibes este aviso porque agregaste un registro en Mi Casa.');
    return { ok: true };
  }
  async pendingCount() { const [r] = await this.db.query<any>("SELECT COUNT(*) AS n FROM SiteModuleEntries e JOIN SiteModules m ON m.Id=e.ModuleId WHERE e.Status='PENDING'"); return Number(r?.n || 0); }
  private async notifyAdmins(mod: string, title: string, userId: string) {
    try {
      const [u] = await this.db.query<any>('SELECT FullName FROM Users WHERE Id=?', [userId]);
      for (const a of await this.db.query<any>("SELECT Email FROM Users WHERE Role='ADMIN' AND IsActive=1"))
        this.mail.notify(a.Email, `Por aprobar en ${mod} · ${u?.FullName || ''}`, 'Hay un registro por aprobar', `${u?.FullName || 'Un anunciante'} agregó "${title}" en ${mod}. Revísalo y apruébalo para que se publique.`, 'Revisar', '/panel/admin/modulos', 'Recibes este aviso porque eres administrador de Mi Casa.');
    } catch { /* el aviso no detiene el guardado */ }
  }

  // ───────────── Público ─────────────
  async nav() {
    const rows = await this.db.query<any>('SELECT Id, Slug, Name, Icon, Placements FROM SiteModules WHERE Enabled=1 ORDER BY Position, CreatedAt');
    return rows.map((r: any) => ({ slug: r.Slug, name: r.Name, icon: r.Icon || '🧩', placements: parse<string[]>(r.Placements, []) }));
  }
  async publicModule(slug: string, limit = 200) {
    const [r] = await this.db.query<any>('SELECT * FROM SiteModules WHERE Slug=? AND Enabled=1', [String(slug).slice(0, 60)]);
    if (!r) throw new NotFoundException('Esta sección no existe.');
    const m = this.shape(r);
    const rows = await this.db.query<any>("SELECT Id, Data, CreatedAt FROM SiteModuleEntries WHERE ModuleId=? AND Status='PUBLISHED' ORDER BY CreatedAt DESC LIMIT ?", [r.Id, Math.min(Math.max(1, limit), 200)]);
    const { contributors, ...pub } = m as any;
    return { ...pub, entries: rows.map((e: any) => ({ id: e.Id, data: parse(e.Data, {}), createdAt: e.CreatedAt })) };
  }
  /** Bloques para el Inicio o la ficha de propiedad: los módulos con ese lugar y sus últimos registros. */
  async blocks(placement: string) {
    if (!['home', 'property', 'footer'].includes(placement)) return [];
    const rows = await this.db.query<any>('SELECT Slug, Placements FROM SiteModules WHERE Enabled=1 ORDER BY Position, CreatedAt');
    const out: any[] = [];
    for (const r of rows) if (parse<string[]>(r.Placements, []).includes(placement)) { const m = await this.publicModule(r.Slug, placement === 'home' ? 6 : 3); if (m.entries.length) out.push(m); }
    return out;
  }
}
