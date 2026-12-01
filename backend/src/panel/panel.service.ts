import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { privateRoot } from '../uploads/media';
import { membershipEndSql, PLAN_INFO, PLAN_KEYS, PlanKey } from './membership';
import { DatabaseService } from '../database/database.service';
import { MailService } from '../mail/mail.service';

const todayMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const dateOnly = (v: any) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : null);
const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 864e5);
const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const n = (v: any) => Number(v || 0);
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
export type PayInfo = { bank: string | null; clabe: string | null; holder: string | null; notes: string | null };
export type Plans = Record<PlanKey, { enabled: boolean; price: number; label: string; months: number }>;
const addMonths = (d: string, m: number) => { const x = new Date(d + 'T00:00:00Z'); const day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + m); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x.toISOString().slice(0, 10); };
const fmtMoney = (v: number) => `$${v.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;

/** Panel del anunciante (agente, agencia, desarrolladora): pendientes, datos de pago, membresía y equipo. */
@Injectable()
export class PanelService implements OnModuleInit {
  constructor(private readonly db: DatabaseService, private readonly mail: MailService) {}

  /** Avisos de membresía por vencer (30 y 7 días antes), revisados cada hora. */
  onModuleInit() {
    const run = () => this.membershipReminders().catch((e) => console.error('[Mi Casa] Avisos de membresía:', e?.message));
    setTimeout(run, 20000).unref?.();
    setInterval(run, 3600000).unref?.();
  }

  /** Usuarios cuyo trabajo ve este usuario: él mismo y, si es agencia o desarrolladora, sus asesores. */
  private scope(userId: string, role: string) {
    return role === 'AGENCY' || role === 'DEVELOPER'
      ? { sql: '(SELECT ? UNION SELECT ap.UserId FROM AgentProfiles ap JOIN AgencyProfiles ag ON ag.Id=ap.AgencyId WHERE ag.UserId=?)', params: [userId, userId] }
      : { sql: '(?)', params: [userId] };
  }

  // ───────────── Datos de pago ─────────────
  private validPay(d: any): PayInfo {
    const clabe = clean(d?.clabe, 25).replace(/\D/g, '');
    if (clabe && clabe.length !== 18) throw new BadRequestException('La CLABE debe tener 18 dígitos.');
    return { bank: clean(d?.bank, 80) || null, clabe: clabe || null, holder: clean(d?.holder, 120) || null, notes: clean(d?.notes, 300) || null };
  }
  async getPayout(userId: string): Promise<PayInfo> {
    const [r] = await this.db.query<any>('SELECT Bank, Clabe, Holder, Notes FROM PayoutAccounts WHERE UserId=?', [userId]);
    if (!r?.Clabe) {
      // El administrador que capturó sus datos en la página vieja de membresías los ve aquí ya llenos (al guardar quedan en su cuenta).
      const [u] = await this.db.query<any>('SELECT Role FROM Users WHERE Id=?', [userId]);
      if (u?.Role === 'ADMIN') { const m = await this.membershipPayInfo(); if (m.clabe) return { bank: m.bank, clabe: m.clabe, holder: m.holder, notes: m.notes }; }
    }
    return { bank: r?.Bank ?? null, clabe: r?.Clabe ?? null, holder: r?.Holder ?? null, notes: r?.Notes ?? null };
  }
  async savePayout(userId: string, d: any) {
    const p = this.validPay(d);
    await this.db.execute(`INSERT INTO PayoutAccounts(UserId,Bank,Clabe,Holder,Notes,UpdatedAt) VALUES(?,?,?,?,?,UTC_TIMESTAMP())
      ON DUPLICATE KEY UPDATE Bank=VALUES(Bank),Clabe=VALUES(Clabe),Holder=VALUES(Holder),Notes=VALUES(Notes),UpdatedAt=UTC_TIMESTAMP()`, [userId, p.bank, p.clabe, p.holder, p.notes]);
    return this.getPayout(userId);
  }
  /** Datos para pagar las membresías (los captura el administrador). */
  async membershipPayInfo(): Promise<PayInfo & { amount: string | null; whatsapp: string | null }> {
    const [r] = await this.db.query<any>("SELECT V FROM SiteSettings WHERE K='membership.payinfo'");
    let v: any = {}; try { v = r?.V ? JSON.parse(r.V) : {}; } catch { v = {}; }
    return { bank: v.bank ?? null, clabe: v.clabe ?? null, holder: v.holder ?? null, notes: v.notes ?? null, amount: v.amount ?? null, whatsapp: v.whatsapp ?? null };
  }
  async saveMembershipPayInfo(d: any) {
    const p = { ...this.validPay(d), amount: clean(d?.amount, 80) || null, whatsapp: clean(d?.whatsapp, 25).replace(/[^\d+]/g, '') || null };
    await this.db.execute("INSERT INTO SiteSettings(K,V) VALUES('membership.payinfo',?) ON DUPLICATE KEY UPDATE V=VALUES(V)", [JSON.stringify(p)]);
    return this.membershipPayInfo();
  }

  // ───────────── Membresía ─────────────
  async membershipPlans(): Promise<Plans> {
    const [r] = await this.db.query<any>("SELECT V FROM SiteSettings WHERE K='membership.plans'");
    let v: any = {}; try { v = r?.V ? JSON.parse(r.V) : {}; } catch { v = {}; }
    return Object.fromEntries(PLAN_KEYS.map(k => [k, { enabled: v[k]?.enabled !== false, price: Math.max(0, Number(v[k]?.price) || 0), ...PLAN_INFO[k] }])) as Plans;
  }
  async saveMembershipPlans(d: any) {
    const out: any = {};
    for (const k of PLAN_KEYS) {
      const price = Number(d?.[k]?.price);
      if (d?.[k]?.price !== undefined && (!isFinite(price) || price < 0 || price > 1_000_000)) throw new BadRequestException(`Revisa el precio del plan ${PLAN_INFO[k].label.toLowerCase()}.`);
      out[k] = { enabled: d?.[k]?.enabled !== false, price: Math.round((price || 0) * 100) / 100 };
    }
    if (!PLAN_KEYS.some(k => out[k].enabled)) throw new BadRequestException('Deja al menos un plan activo.');
    await this.db.execute("INSERT INTO SiteSettings(K,V) VALUES('membership.plans',?) ON DUPLICATE KEY UPDATE V=VALUES(V)", [JSON.stringify(out)]);
    return this.membershipPlans();
  }

  async membership(userId: string) {
    let rows = await this.db.query<any>('SELECT Plan, Amount, Method, PaidAt, PeriodStart, PeriodEnd FROM Payments WHERE UserId=? ORDER BY PeriodEnd DESC LIMIT 12', [userId]);
    // Asesor de una agencia sin pagos propios: usa la membresía de su agencia.
    let viaAgency: string | null = null;
    if (!rows.length) {
      const [ag] = await this.db.query<any>('SELECT ag.UserId, ag.Name FROM AgentProfiles ap JOIN AgencyProfiles ag ON ag.Id=ap.AgencyId WHERE ap.UserId=?', [userId]);
      if (ag) { const r2 = await this.db.query<any>('SELECT Plan, Amount, Method, PaidAt, PeriodStart, PeriodEnd FROM Payments WHERE UserId=? ORDER BY PeriodEnd DESC LIMIT 1', [ag.UserId]); if (r2.length) { rows = []; viaAgency = ag.Name; const end = dateOnly(r2[0].PeriodEnd)!; const left = daysBetween(todayMx(), end);
        return { status: left < 0 ? 'expired' : left <= 30 ? 'expiring' : 'active', blocked: left < 0, viaAgency, plan: r2[0].Plan, periodEnd: end, daysLeft: left, history: [], receipts: [], plans: await this.membershipPlans(), payInfo: await this.membershipPayInfo(), reference: '' }; } }
    }
    const last = rows[0];
    const today = todayMx();
    const end = last ? dateOnly(last.PeriodEnd)! : null;
    const daysLeft = end ? daysBetween(today, end) : null;
    const status = !end ? 'none' : daysLeft! < 0 ? 'expired' : daysLeft! <= 30 ? 'expiring' : 'active';
    const receipts = await this.db.query<any>('SELECT Id, Plan, Amount, Status, Note, CreatedAt, ReviewedAt FROM MembershipReceipts WHERE UserId=? ORDER BY CreatedAt DESC LIMIT 5', [userId]);
    return {
      status, blocked: status === 'expired', viaAgency, plan: last?.Plan ?? null, periodEnd: end, daysLeft,
      history: rows.map((r: any) => ({ plan: r.Plan, amount: n(r.Amount), method: r.Method, paidAt: dateOnly(r.PaidAt), periodStart: dateOnly(r.PeriodStart), periodEnd: dateOnly(r.PeriodEnd) })),
      receipts: receipts.map((r: any) => ({ id: r.Id, plan: r.Plan, planLabel: PLAN_INFO[r.Plan as PlanKey]?.label || r.Plan, amount: n(r.Amount), status: r.Status, note: r.Note, createdAt: r.CreatedAt, reviewedAt: r.ReviewedAt })),
      plans: await this.membershipPlans(), payInfo: await this.membershipPayInfo(),
      reference: `MEM-${String(userId).slice(0, 6).toUpperCase()}`,
    };
  }

  /** El anunciante sube su comprobante de pago de membresía (PDF, JPG o PNG). */
  async uploadMembershipReceipt(userId: string, file: Express.Multer.File | undefined, plan: string, amount: string) {
    if (!PLAN_KEYS.includes(plan as PlanKey)) throw new BadRequestException('Elige un plan.');
    const plans = await this.membershipPlans();
    if (!plans[plan as PlanKey].enabled) throw new BadRequestException('Ese plan no está disponible.');
    const amt = Number(amount);
    if (!(amt > 0) || amt > 1_000_000) throw new BadRequestException('Indica el monto que pagaste.');
    if (!file?.buffer?.length) throw new BadRequestException('Elige la foto o el PDF de tu comprobante.');
    const b = file.buffer;
    const type = b.subarray(0, 4).toString('ascii') === '%PDF' ? ['pdf', 'application/pdf']
      : b[0] === 0xff && b[1] === 0xd8 ? ['jpg', 'image/jpeg']
      : b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? ['png', 'image/png'] : null;
    if (!type) throw new BadRequestException('Formato no permitido. Sube PDF, JPG o PNG.');
    const [p] = await this.db.query<any>("SELECT COUNT(*) AS n FROM MembershipReceipts WHERE UserId=? AND Status='PENDING'", [userId]);
    if (n(p?.n) >= 3) throw new BadRequestException('Ya tienes comprobantes en revisión. Espera a que el administrador los revise.');
    const stored = `mem-${randomUUID()}.${type[0]}`;
    writeFileSync(join(privateRoot(), stored), b, { mode: 0o600 });
    await this.db.execute('INSERT INTO MembershipReceipts(Id,UserId,Plan,Amount,StoredName,Mime) VALUES(?,?,?,?,?,?)', [randomUUID(), userId, plan, Math.round(amt * 100) / 100, stored, type[1]]);
    const [u] = await this.db.query<any>('SELECT FullName FROM Users WHERE Id=?', [userId]);
    const admins = await this.db.query<any>("SELECT Email FROM Users WHERE Role='ADMIN' AND IsActive=1");
    for (const a of admins) this.mail.notify(a.Email, `Comprobante de membresía · ${u?.FullName || ''}`, 'Llegó un comprobante de membresía', `${u?.FullName || 'Un anunciante'} subió su comprobante del plan ${PLAN_INFO[plan as PlanKey].label.toLowerCase()} por ${fmtMoney(amt)}. Revísalo y apruébalo para activar su membresía.`, 'Revisar', '/panel/admin/pagos', 'Recibes este aviso porque eres administrador de Mi Casa.');
    return this.membership(userId);
  }

  async membershipReceipts() {
    const rows = await this.db.query<any>(`SELECT r.Id, r.UserId, r.Plan, r.Amount, r.Status, r.Mime, r.CreatedAt, u.FullName, u.Email, u.Role FROM MembershipReceipts r JOIN Users u ON u.Id=r.UserId
      WHERE r.Status='PENDING' ORDER BY r.CreatedAt LIMIT 100`);
    return rows.map((r: any) => ({ id: r.Id, userId: r.UserId, fullName: r.FullName, email: r.Email, role: r.Role, plan: r.Plan, planLabel: PLAN_INFO[r.Plan as PlanKey]?.label || r.Plan, amount: n(r.Amount), mime: r.Mime, createdAt: r.CreatedAt }));
  }
  async membershipReceiptFile(id: string) {
    const [r] = await this.db.query<any>('SELECT StoredName, Mime FROM MembershipReceipts WHERE Id=?', [id]);
    if (!r) throw new NotFoundException('Comprobante no encontrado.');
    return { buffer: readFileSync(join(privateRoot(), r.StoredName)), mime: r.Mime, name: r.StoredName };
  }
  /** Aprobar: registra el pago y extiende la membresía desde que termina la actual (o desde hoy si ya venció). Rechazar: avisa al anunciante el motivo. */
  async reviewMembershipReceipt(adminId: string, id: string, d: { action?: string; reason?: string; amount?: number; plan?: string }) {
    const [r] = await this.db.query<any>("SELECT r.*, u.Email, u.FullName FROM MembershipReceipts r JOIN Users u ON u.Id=r.UserId WHERE r.Id=? AND r.Status='PENDING'", [id]);
    if (!r) throw new NotFoundException('Ese comprobante ya se revisó.');
    if (d.action === 'reject') {
      const note = clean(d.reason, 300) || 'El monto o la cuenta no coinciden.';
      await this.db.execute("UPDATE MembershipReceipts SET Status='REJECTED', Note=?, ReviewedById=?, ReviewedAt=UTC_TIMESTAMP() WHERE Id=?", [note, adminId, id]);
      this.mail.notify(r.Email, 'Tu comprobante de membresía · Mi Casa', 'Revisa tu comprobante', `Hola ${String(r.FullName).split(' ')[0]}, no pudimos validar tu comprobante: ${note} Súbelo de nuevo desde "Mi membresía".`, 'Ir a Mi membresía', '/panel/membresia', 'Recibes este aviso porque subiste un comprobante en Mi Casa.');
      return { ok: true };
    }
    if (d.action !== 'approve') throw new BadRequestException('Acción no válida.');
    const plan = (PLAN_KEYS.includes(d.plan as PlanKey) ? d.plan : r.Plan) as PlanKey;
    const amount = d.amount && d.amount > 0 ? Math.round(d.amount * 100) / 100 : n(r.Amount);
    const [e] = await this.db.query<any>(`SELECT ${membershipEndSql('?')} AS endAt`, [r.UserId, r.UserId]);
    const today = todayMx(), cur = dateOnly(e?.endAt);
    const start = cur && cur >= today ? addDays(cur, 1) : today;
    const end = addDays(addMonths(start, PLAN_INFO[plan].months), -1);
    const pid = randomUUID();
    await this.db.transaction(async tx => {
      await this.db.execute(`INSERT INTO Payments(Id,UserId,Plan,Amount,Method,Reference,PaidAt,PeriodStart,PeriodEnd,Notes,RecordedById) VALUES(?,?,?,?,'TRANSFER',?,?,?,?,?,?)`,
        [pid, r.UserId, PLAN_INFO[plan].label, amount, `MEM-${String(r.UserId).slice(0, 6).toUpperCase()}`, today, start, end, 'Comprobante aprobado', adminId], tx);
      await this.db.execute("UPDATE MembershipReceipts SET Status='APPROVED', PaymentId=?, ReviewedById=?, ReviewedAt=UTC_TIMESTAMP() WHERE Id=?", [pid, adminId, id], tx);
    });
    this.mail.notify(r.Email, 'Tu membresía está activa · Mi Casa', '¡Tu membresía está activa!', `Hola ${String(r.FullName).split(' ')[0]}, aprobamos tu pago del plan ${PLAN_INFO[plan].label.toLowerCase()}. Tu membresía está activa hasta el ${fmtDay(end)} y tus propiedades se muestran en el catálogo.`, 'Ir a mi panel', '/panel/membresia', 'Gracias por anunciar en Mi Casa.');
    return { ok: true, periodStart: start, periodEnd: end };
  }

  async membershipReminders() {
    const today = todayMx();
    for (const days of [30, 7, -1]) {
      const target = addDays(today, days);
      const rows = await this.db.query<any>(`SELECT u.Id, u.Email, u.FullName, t.MaxEnd FROM (SELECT UserId, MAX(PeriodEnd) AS MaxEnd FROM Payments GROUP BY UserId) t
        JOIN Users u ON u.Id=t.UserId WHERE t.MaxEnd=? AND u.IsActive=1 AND u.Role IN ('AGENT','AGENCY','DEVELOPER')
        AND NOT EXISTS (SELECT 1 FROM MembershipNotices m WHERE m.UserId=u.Id AND m.PeriodEnd=t.MaxEnd AND m.Days=?)`, [target, days]);
      if (!rows.length) continue;
      const pay = await this.membershipPayInfo();
      const how = pay.clabe ? ` Puedes pagar por transferencia a ${pay.bank ? `${pay.bank}, ` : ''}CLABE ${pay.clabe}${pay.holder ? ` a nombre de ${pay.holder}` : ''}, o en efectivo.` : ' Puedes pagar por transferencia o en efectivo.';
      for (const r of rows) {
        await this.db.execute('INSERT IGNORE INTO MembershipNotices(UserId,PeriodEnd,Days) VALUES(?,?,?)', [r.Id, target, days]);
        if (days < 0) { this.mail.notify(r.Email, 'Tu membresía venció · Mi Casa', 'Tu membresía venció', `Hola ${String(r.FullName).split(' ')[0]}, tu membresía de Mi Casa venció el ${fmtDay(target)}. Tus propiedades ya no se muestran en el catálogo. Renuévala desde "Mi membresía" y vuelven a salir en cuanto aprobemos tu pago.${how}`, 'Renovar mi membresía', '/panel/membresia', 'Recibes este aviso porque tu membresía de Mi Casa venció.'); continue; }
        this.mail.notify(r.Email, `Tu membresía vence en ${days} días · Mi Casa`, days === 7 ? 'Tu membresía vence en una semana' : 'Tu membresía vence pronto',
          `Hola ${String(r.FullName).split(' ')[0]}, tu membresía de Mi Casa vence el ${fmtDay(target)}. Renuévala para que tus propiedades sigan publicadas y no se bloquee tu panel.${how}`,
          'Ver mi membresía', '/panel/membresia', 'Recibes este aviso porque tienes una membresía activa en Mi Casa.');
      }
    }
  }

  // ───────────── Equipo (agencia / desarrolladora) ─────────────
  async team(userId: string) {
    const rows = await this.db.query<any>(`SELECT u.Id, u.FullName, u.Email, u.Phone, u.IsActive, ap.Slug, ap.PhotoUrl,
        (SELECT COUNT(*) FROM Properties p WHERE p.OwnerId=u.Id AND p.Status='PUBLISHED') AS Published,
        (SELECT COUNT(*) FROM Properties p WHERE p.OwnerId=u.Id) AS Props,
        (SELECT COUNT(*) FROM Leads l WHERE l.AssignedToId=u.Id AND l.CreatedAt >= UTC_TIMESTAMP() - INTERVAL 30 DAY) AS Leads30,
        (SELECT COUNT(*) FROM Leads l WHERE l.AssignedToId=u.Id AND l.Status='NEW') AS LeadsNew,
        (SELECT COUNT(*) FROM Reservations r WHERE r.OwnerId=u.Id AND r.Status IN ('PENDING','APPROVED','DEPOSIT_PAID')) AS Res,
        (SELECT MAX(PeriodEnd) FROM Payments pay WHERE pay.UserId=u.Id) AS MemberEnd
      FROM AgentProfiles ap JOIN AgencyProfiles ag ON ag.Id=ap.AgencyId JOIN Users u ON u.Id=ap.UserId WHERE ag.UserId=? ORDER BY u.FullName`, [userId]);
    const [ag] = await this.db.query<any>('SELECT Name FROM AgencyProfiles WHERE UserId=?', [userId]);
    const today = todayMx();
    return {
      agency: ag?.Name ?? null,
      members: rows.map((r: any) => ({ id: r.Id, fullName: r.FullName, email: r.Email, phone: r.Phone, active: !!r.IsActive, slug: r.Slug, photoUrl: r.PhotoUrl,
        published: n(r.Published), properties: n(r.Props), leads30: n(r.Leads30), leadsNew: n(r.LeadsNew), reservations: n(r.Res),
        membershipEnd: dateOnly(r.MemberEnd), membershipActive: !!r.MemberEnd && dateOnly(r.MemberEnd)! >= today })),
    };
  }

  // ───────────── Pendientes de hoy ─────────────
  async pending(userId: string, role: string) {
    const sc = this.scope(userId, role);
    const today = todayMx();
    const payDue = await this.db.query<any>(`SELECT r.Id, r.CheckIn, p.Title, g.FullName AS Guest,
        r.Total - COALESCE((SELECT SUM(x.Amount) FROM ReservationPayments x WHERE x.ReservationId=r.Id AND x.VoidedAt IS NULL),0) AS Remaining
      FROM Reservations r JOIN Properties p ON p.Id=r.PropertyId JOIN Users g ON g.Id=r.GuestId
      WHERE r.OwnerId IN ${sc.sql} AND r.Kind IN ('NIGHTLY','WEEKLY') AND r.Status IN ('APPROVED','DEPOSIT_PAID')
        AND r.CheckIn >= DATE_SUB(?, INTERVAL 1 DAY) AND r.CheckIn <= DATE_ADD(?, INTERVAL 3 DAY)
      HAVING Remaining > 0 ORDER BY r.CheckIn LIMIT 5`, [...sc.params, today, today]);
    const receipts = await this.db.query<any>(`SELECT d.Id, d.Amount, d.CreatedAt, r.Id AS ResId, p.Title, g.FullName AS Guest FROM ReservationDocuments d
      JOIN Reservations r ON r.Id=d.ReservationId JOIN Properties p ON p.Id=r.PropertyId JOIN Users g ON g.Id=r.GuestId
      WHERE d.Kind='COMPROBANTE' AND d.ReviewedAt IS NULL AND r.Status IN ('APPROVED','DEPOSIT_PAID') AND r.OwnerId IN ${sc.sql} ORDER BY d.CreatedAt LIMIT 5`, sc.params);
    const resv = await this.db.query<any>(`SELECT r.Id, r.Kind, r.CheckIn, r.CheckOut, r.Guests, r.Total, p.Title, g.FullName AS Guest FROM Reservations r
      JOIN Properties p ON p.Id=r.PropertyId JOIN Users g ON g.Id=r.GuestId WHERE r.Status='PENDING' AND r.OwnerId IN ${sc.sql} ORDER BY r.CreatedAt LIMIT 5`, sc.params);
    const leads = await this.db.query<any>(`SELECT l.Id, l.Kind, l.Name, l.VisitAt, p.Title FROM Leads l LEFT JOIN Properties p ON p.Id=l.PropertyId
      WHERE l.Status='NEW' AND l.AssignedToId IN ${sc.sql} ORDER BY l.CreatedAt DESC LIMIT 20`, sc.params);
    const props = await this.db.query<any>(`SELECT p.Id, p.Title, p.Status, p.Description, p.Price, p.PriceMode, p.ReviewNote, p.OwnerId,
        (SELECT COUNT(*) FROM PropertyImages i WHERE i.PropertyId=p.Id) AS Photos FROM Properties p WHERE p.OwnerId IN ${sc.sql} AND p.Status IN ('DRAFT','REJECTED') ORDER BY p.UpdatedAt DESC LIMIT 10`, sc.params);
    const missing = (p: any) => [n(p.Photos) < 3 ? `${3 - n(p.Photos)} foto${3 - n(p.Photos) === 1 ? '' : 's'} más` : '', String(p.Description || '').trim().length < 40 ? 'descripción' : '', ''].filter(Boolean);
    const membership = await this.membership(userId);
    // Primeros pasos (cuenta nueva): perfil, primera publicación, reservas en línea, datos de pago y compartir.
    const isOrg = role === 'AGENCY' || role === 'DEVELOPER';
    const [prof] = isOrg
      ? await this.db.query<any>('SELECT Description AS Bio, Phone, NULL AS PhotoUrl, Views, Slug FROM AgencyProfiles WHERE UserId=?', [userId])
      : await this.db.query<any>('SELECT Bio, Phone, PhotoUrl, Views, Slug FROM AgentProfiles WHERE UserId=?', [userId]);
    const [counts] = await this.db.query<any>(`SELECT SUM(Status='PUBLISHED') AS pub, SUM(Status='DRAFT') AS draft, SUM(Status='REVIEW') AS rev, COUNT(*) AS total,
        (SELECT COUNT(*) FROM RentalSettings rs JOIN Properties q ON q.Id=rs.PropertyId WHERE rs.Enabled=1 AND q.OwnerId=?) AS rentals
      FROM Properties WHERE OwnerId IN ${sc.sql}`, [userId, ...sc.params]);
    const [pay] = await this.db.query<any>('SELECT Clabe FROM PayoutAccounts WHERE UserId=?', [userId]);
    const [money] = await this.db.query<any>(`SELECT COALESCE(SUM(x.Amount),0) AS m FROM ReservationPayments x JOIN Reservations r ON r.Id=x.ReservationId
      WHERE x.VoidedAt IS NULL AND r.OwnerId IN ${sc.sql} AND x.CreatedAt >= DATE_FORMAT(UTC_DATE(),'%Y-%m-01')`, sc.params);
    const [act] = await this.db.query<any>(`SELECT COUNT(*) AS n FROM Reservations WHERE OwnerId IN ${sc.sql} AND Status IN ('APPROVED','DEPOSIT_PAID')`, sc.params);
    const [l30] = await this.db.query<any>(`SELECT COUNT(*) AS n, SUM(Kind='VISIT') AS v FROM Leads WHERE AssignedToId IN ${sc.sql} AND CreatedAt >= UTC_TIMESTAMP() - INTERVAL 30 DAY`, sc.params);
    const views = isOrg ? n((await this.db.query<any>(`SELECT COALESCE((SELECT Views FROM AgencyProfiles WHERE UserId=?),0) + COALESCE((SELECT SUM(ap.Views) FROM AgentProfiles ap JOIN AgencyProfiles ag ON ag.Id=ap.AgencyId WHERE ag.UserId=?),0) AS v`, [userId, userId]))[0]?.v) : n(prof?.Views);
    // Lista de espera: propiedades con gente esperando (las que se liberan en 14 días o menos van primero).
    const wait = await this.db.query<any>(`SELECT p.Id, p.Title, p.Availability, p.AvailableFrom, COUNT(w.UserId) AS n, SUM(w.ShareContact) AS shared
      FROM Properties p JOIN PropertyWatches w ON w.PropertyId=p.Id WHERE p.OwnerId IN ${sc.sql} AND p.Status='PUBLISHED'
      GROUP BY p.Id, p.Title, p.Availability, p.AvailableFrom ORDER BY (p.AvailableFrom IS NULL), p.AvailableFrom`, sc.params);
    // Vigencia: anuncios a los que ya se les preguntó "¿sigue disponible?" y los pausados por inactividad o por fecha.
    const stale = await this.db.query<any>(`SELECT p.Id, p.Title, p.Status, p.PauseReason FROM Properties p WHERE p.OwnerId IN ${sc.sql}
      AND ((p.Status='PUBLISHED' AND p.RemindedAt IS NOT NULL) OR (p.Status='PAUSED' AND p.PauseReason IN ('inactive','schedule'))) ORDER BY p.UpdatedAt LIMIT 10`, sc.params);
    const steps = [
      { key: 'perfil', done: !!(prof?.Phone && (isOrg ? String(prof?.Bio || '').length > 10 : prof?.PhotoUrl)), label: isOrg ? 'Completa el perfil: descripción y WhatsApp' : 'Sube tu foto y tu WhatsApp', href: '/panel/perfil-publico' },
      { key: 'publica', done: n(counts?.pub) > 0, label: 'Publica tu primera propiedad', href: '/panel/agente/propiedades#nueva' },
      { key: 'reservas', done: n(counts?.rentals) > 0, label: 'Activa las reservas en línea en una propiedad en renta', href: '/panel/agente/propiedades' },
      { key: 'pagos', done: !!pay?.Clabe, label: 'Captura tus datos para recibir pagos', href: '/panel/datos-de-pago' },
      { key: 'comparte', done: views > 0, label: 'Comparte tu perfil en redes', href: prof?.Slug ? `/${isOrg ? 'agencias' : 'asesores'}/${prof.Slug}` : '/panel/perfil-publico' },
    ];
    return {
      today,
      payDue: payDue.map((r: any) => ({ id: r.Id, checkIn: dateOnly(r.CheckIn), payBy: addDays(dateOnly(r.CheckIn)!, -1), title: r.Title, guest: r.Guest, remaining: n(r.Remaining) })),
      receipts: receipts.map((r: any) => ({ id: r.Id, reservationId: r.ResId, amount: n(r.Amount), title: r.Title, guest: r.Guest, createdAt: r.CreatedAt })),
      reservations: resv.map((r: any) => ({ id: r.Id, kind: r.Kind, checkIn: dateOnly(r.CheckIn), checkOut: dateOnly(r.CheckOut), guests: r.Guests, total: n(r.Total), title: r.Title, guest: r.Guest })),
      messages: leads.map((l: any) => ({ id: l.Id, name: l.Name, title: l.Title })),
      visits: [] as { id: string; name: string; title: string | null; visitAt: string | null }[], // ya no hay visitas: todo llega como mensaje
      drafts: props.filter((p: any) => p.Status === 'DRAFT').map((p: any) => ({ id: p.Id, title: p.Title, missing: missing(p) })),
      rejected: props.filter((p: any) => p.Status === 'REJECTED').map((p: any) => ({ id: p.Id, title: p.Title, note: p.ReviewNote || null })),
      stale: stale.map((r: any) => ({ id: r.Id, title: r.Title, paused: r.Status === 'PAUSED', reason: r.PauseReason || null })),
      waitlist: wait.map((w: any) => { const from = dateOnly(w.AvailableFrom); const days = from ? Math.round((Date.parse(from) - Date.parse(today)) / 86400000) : null;
        return { id: w.Id, title: w.Title, availability: w.Availability, availableFrom: from, daysLeft: days, watchers: n(w.n), shared: n(w.shared),
          soon: w.Availability !== 'AVAILABLE' && days !== null && days >= 0 && days <= 14 }; }),
      membership: { status: membership.status, periodEnd: membership.periodEnd, daysLeft: membership.daysLeft, plan: membership.plan },
      steps: steps.every((s) => s.done) ? null : steps,
      kpis: { profileViews: views, published: n(counts?.pub), drafts: n(counts?.draft), review: n(counts?.rev), leads30: n(l30?.n), visits30: n(l30?.v), activeReservations: n(act?.n), collectedMonth: n(money?.m) },
    };
  }
}
