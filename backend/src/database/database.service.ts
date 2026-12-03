import { Injectable, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { createPool, Pool, PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';

/** Variable de entorno sin espacios sobrantes (frecuentes al copiar y pegar). */
const env = (k: string) => process.env[k]?.trim() || undefined;

export type Row = RowDataPacket & Record<string, any>;
/** Conexión o transacción sobre la que se ejecutan consultas. */
export interface Queryable { query(sql: string, params?: any[]): Promise<any> }

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private pool?: Pool;
  /** Estado del esquema, visible en /api/v1/health. */
  schema: { ok: boolean; created: string[]; missing: string[]; error?: string } = { ok: false, created: [], missing: [] };
  async onModuleInit() {
    try { const c = await this.getPool().getConnection(); c.release(); }
    catch (err: any) {
      // Cierra el pool fallido: start.js reintenta y no deben acumularse conexiones.
      const pool = this.pool; this.pool = undefined; await pool?.end().catch(() => undefined);
      throw new ServiceUnavailableException(describeDbError(err));
    }
    await this.ensureSchema();
  }

  /** Cambios en tablas existentes (idempotentes). */
  private async migrate() {
    const cols = await this.query<any>("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('Users','Leads','Properties','PropertyImages','AgentProfiles','AgencyProfiles','RentalSettings','Reservations','ReservationDocuments')");
    const has = (t: string, c: string) => cols.some((r) => r.t === t && r.c === c);
    const tables = new Set(cols.map((r) => r.t));
    const changes: [string, string, string][] = [
      ['Users', 'CreatedById', 'ALTER TABLE Users ADD COLUMN CreatedById CHAR(36) NULL, ADD INDEX IX_Users_CreatedBy (CreatedById)'],
      ['Leads', 'UserId', 'ALTER TABLE Leads ADD COLUMN UserId CHAR(36) NULL'],
      ['Leads', 'Kind', "ALTER TABLE Leads ADD COLUMN Kind VARCHAR(10) NOT NULL DEFAULT 'MESSAGE'"],
      ['Leads', 'VisitAt', 'ALTER TABLE Leads ADD COLUMN VisitAt DATETIME NULL'],
      ['Leads', 'Notes', 'ALTER TABLE Leads ADD COLUMN Notes VARCHAR(1000) NULL'],
      ['Leads', 'UpdatedAt', 'ALTER TABLE Leads ADD COLUMN UpdatedAt DATETIME NULL'],
      ['Users', 'ApprovalStatus', "ALTER TABLE Users ADD COLUMN ApprovalStatus VARCHAR(10) NOT NULL DEFAULT 'APPROVED'"],
      ['Users', 'PhotoUrl', 'ALTER TABLE Users ADD COLUMN PhotoUrl VARCHAR(500) NULL'],
      ['Properties', 'RentPrice', 'ALTER TABLE Properties ADD COLUMN RentPrice DECIMAL(12,2) NULL'],
      ['Properties', 'Category', 'ALTER TABLE Properties ADD COLUMN Category VARCHAR(30) NULL'],
      ['Properties', 'Availability', "ALTER TABLE Properties ADD COLUMN Availability VARCHAR(12) NOT NULL DEFAULT 'AVAILABLE'"],
      ['Properties', 'AvailableFrom', 'ALTER TABLE Properties ADD COLUMN AvailableFrom DATE NULL'],
      ['PropertyImages', 'Label', 'ALTER TABLE PropertyImages ADD COLUMN Label VARCHAR(40) NULL'],
      ['AgentProfiles', 'Slug', 'ALTER TABLE AgentProfiles ADD COLUMN Slug VARCHAR(180) NULL, ADD CONSTRAINT UQ_AgentProfiles_Slug UNIQUE (Slug)'],
      ['AgentProfiles', 'PhotoUrl', 'ALTER TABLE AgentProfiles ADD COLUMN PhotoUrl VARCHAR(500) NULL'],
      ['AgentProfiles', 'Views', 'ALTER TABLE AgentProfiles ADD COLUMN Views INT NOT NULL DEFAULT 0'],
      ['AgencyProfiles', 'Views', 'ALTER TABLE AgencyProfiles ADD COLUMN Views INT NOT NULL DEFAULT 0'],
      ['Properties', 'Latitude', 'ALTER TABLE Properties ADD COLUMN Latitude DECIMAL(9,6) NULL, ADD COLUMN Longitude DECIMAL(9,6) NULL'],
      ['ReservationDocuments', 'ReviewedAt', 'ALTER TABLE ReservationDocuments ADD COLUMN Amount DECIMAL(12,2) NULL, ADD COLUMN ReviewedAt DATETIME NULL, ADD COLUMN ReviewedById CHAR(36) NULL'],
      ['Properties', 'ReviewNote', 'ALTER TABLE Properties ADD COLUMN ReviewNote VARCHAR(500) NULL'],
      ['Properties', 'ShowExactLocation', 'ALTER TABLE Properties ADD COLUMN ShowExactLocation TINYINT(1) NOT NULL DEFAULT 0'],
      ['RentalSettings', 'Modes', 'ALTER TABLE RentalSettings ADD COLUMN Modes VARCHAR(40) NULL, ADD COLUMN WeekPrice DECIMAL(12,2) NULL, ADD COLUMN MonthPrice DECIMAL(12,2) NULL, ADD COLUMN MinWeeks INT NOT NULL DEFAULT 1, ADD COLUMN MaxWeeks INT NULL, ADD COLUMN MinMonths INT NOT NULL DEFAULT 1, ADD COLUMN MaxMonths INT NULL'],
      ['RentalSettings', 'Rules', 'ALTER TABLE RentalSettings ADD COLUMN Rules VARCHAR(2000) NULL'],
      ['RentalSettings', 'Nearby', 'ALTER TABLE RentalSettings ADD COLUMN Nearby VARCHAR(700) NULL'],
      ['Reservations', 'PayReminderAt', 'ALTER TABLE Reservations ADD COLUMN PayReminderAt DATETIME NULL, ADD COLUMN PayDueReminderAt DATETIME NULL, ADD COLUMN OverdueNoticeAt DATETIME NULL'],
      ['Reservations', 'Weeks', 'ALTER TABLE Reservations ADD COLUMN Weeks INT NULL'],
      ['Leads', 'Source', 'ALTER TABLE Leads ADD COLUMN Source VARCHAR(40) NULL, ADD COLUMN Campaign VARCHAR(80) NULL'],
      ['Properties', 'VideoUrl', 'ALTER TABLE Properties ADD COLUMN VideoUrl VARCHAR(500) NULL'],
      ['Properties', 'PriceSuffix', 'ALTER TABLE Properties ADD COLUMN PriceSuffix VARCHAR(40) NULL'],
      ['Properties', 'PriceMode', "ALTER TABLE Properties ADD COLUMN PriceMode VARCHAR(6) NOT NULL DEFAULT 'SHOW', ADD COLUMN PauseReason VARCHAR(10) NULL, ADD COLUMN PublishAt DATETIME NULL, ADD COLUMN HideAt DATETIME NULL, ADD COLUMN ConfirmedAt DATETIME NULL, ADD COLUMN RemindedAt DATETIME NULL"],
    ];
    for (const [t, c, sql] of changes) {
      if (tables.has(t) && !has(t, c)) { await this.getPool().query(sql); console.error(`[Mi Casa] Migración: columna ${t}.${c} agregada`); }
    }
    // Estados nuevos (Programada, Pausada) y precio "a consultar": se quitan las reglas viejas de la tabla
    // (solo aceptaban los estados anteriores y precio mayor que cero). La aplicación valida ambos.
    if (tables.has('Properties')) try {
      const checks = await this.query<any>("SELECT CONSTRAINT_NAME AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='Properties' AND CONSTRAINT_TYPE='CHECK' AND CONSTRAINT_NAME IN ('CK_Properties_Status','CK_Properties_Price')");
      for (const c of checks) {
        await this.getPool().query(`ALTER TABLE Properties DROP CHECK ${c.n}`).catch(() => this.getPool().query(`ALTER TABLE Properties DROP CONSTRAINT ${c.n}`));
        console.error(`[Mi Casa] Migración: regla ${c.n} actualizada`);
      }
    } catch (e: any) { console.error('[Mi Casa] No se pudieron actualizar las reglas de Properties:', e?.message); }
    // Diseño del sitio: el valor puede pasar de 64 KB (TEXT) → MEDIUMTEXT.
    try {
      const [t] = await this.query<any>("SELECT DATA_TYPE AS d FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='SiteSettings' AND COLUMN_NAME='V'");
      if (t && String(t.d).toLowerCase() === 'text') { await this.getPool().query('ALTER TABLE SiteSettings MODIFY V MEDIUMTEXT NULL'); console.error('[Mi Casa] Migración: SiteSettings.V ahora es MEDIUMTEXT'); }
    } catch (e: any) { console.error('[Mi Casa] No se pudo ampliar SiteSettings.V:', e?.message); }
    // Cambio de nombre a "Mi Casa" (una sola vez): el diseño del sitio guardado por el administrador
    // y las plantillas de fanpage todavía decían "Agencia EH". Las iniciales "EH" dan paso al logotipo.
    if (tables.has('Users')) try {
      const [done] = await this.query<any>("SELECT 1 AS x FROM SiteSettings WHERE K='rename.micasa'");
      if (!done) {
        const swap = (col: string) => `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${col},'"name":"AGENCIA EH"','"name":"Mi Casa"'),'"mark":"EH"','"mark":""'),'PLATAFORMA INMOBILIARIA · BAJÍO','AGENCIA INMOBILIARIA'),'AGENCIA EH','MI CASA'),'Agencia EH','Mi Casa')`;
        await this.getPool().query(`UPDATE SiteSettings SET V=${swap('V')} WHERE K IN ('site.draft','site.published')`);
        await this.getPool().query(`UPDATE SiteVersions SET Config=${swap('Config')}`).catch(() => {});
        await this.getPool().query(`UPDATE FanpageTemplates SET Name=REPLACE(Name,'Agencia EH','Mi Casa'), Description=REPLACE(Description,'Agencia EH','Mi Casa'), Blocks=REPLACE(Blocks,'Agencia EH','Mi Casa')`).catch(() => {});
        await this.getPool().query("INSERT INTO SiteSettings(K,V) VALUES('rename.micasa','1')");
        console.error('[Mi Casa] Migración: nombre del sitio cambiado a "Mi Casa"');
      }
    } catch (e: any) { console.error('[Mi Casa] No se pudo cambiar el nombre guardado:', e?.message); }
    // Logotipo definitivo de Mi Casa: la frase bajo el nombre pasa a "AGENCIA INMOBILIARIA" (una sola vez).
    if (tables.has('Users')) try {
      const [done] = await this.query<any>("SELECT 1 AS x FROM SiteSettings WHERE K='rename.micasa2'");
      if (!done) {
        await this.getPool().query(`UPDATE SiteSettings SET V=REPLACE(V,'"tagline":"BIENES RAÍCES · BAJÍO"','"tagline":"AGENCIA INMOBILIARIA"') WHERE K IN ('site.draft','site.published')`);
        await this.getPool().query("INSERT INTO SiteSettings(K,V) VALUES('rename.micasa2','1')");
      }
    } catch (e: any) { console.error('[Mi Casa] No se pudo actualizar la frase del logotipo:', e?.message); }
    // Propiedades sin categoría (creadas antes de RF-01): se asigna según el tipo de inmueble.
    if (tables.has('Properties')) try {
      const r: any = await this.getPool().query(`UPDATE Properties SET Category = CASE
        WHEN PropertyType LIKE '%erreno%' OR PropertyType LIKE '%ote%' THEN 'Terreno'
        WHEN PropertyType LIKE '%odega%' OR PropertyType LIKE '%ave%' OR PropertyType LIKE '%ndustrial%' THEN 'Industrial'
        WHEN PropertyType LIKE '%ocal%' OR PropertyType LIKE '%ficina%' OR PropertyType LIKE '%omercial%' THEN 'Comercial'
        ELSE 'Residencial' END WHERE Category IS NULL`);
      const n = r?.[0]?.affectedRows; if (n) console.error(`[Mi Casa] Migración: categoría asignada a ${n} propiedad(es)`);
    } catch (e: any) { console.error('[Mi Casa] No se pudo asignar categorías:', e?.message); }
    // Renta por noche, semana y mes: las configuraciones anteriores tenían un solo modo.
    if (tables.has('RentalSettings')) try {
      await this.getPool().query(`UPDATE RentalSettings SET Modes=Mode, MinMonths=IF(Mode='MONTHLY',MinStay,1), MaxMonths=IF(Mode='MONTHLY',MaxStay,NULL),
        MinStay=IF(Mode='MONTHLY',1,MinStay), MaxStay=IF(Mode='MONTHLY',NULL,MaxStay) WHERE Modes IS NULL`);
    } catch (e: any) { console.error('[Mi Casa] No se pudieron migrar las modalidades de renta:', e?.message); }
    // Historial de pagos: los anticipos y pagos registrados antes de existir el historial se copian una sola vez.
    try {
      await this.getPool().query(`INSERT INTO ReservationPayments(Id,ReservationId,Amount,Method,Kind,Notes,CreatedAt)
        SELECT UUID(), r.Id, r.AdvanceAmount, IF(r.AdvanceMethod='TRANSFER','TRANSFER','CASH'), 'ADVANCE', 'Anticipo', COALESCE(r.AdvancePaidAt, r.UpdatedAt, r.CreatedAt)
        FROM Reservations r WHERE r.AdvanceAmount > 0 AND NOT EXISTS (SELECT 1 FROM ReservationPayments x WHERE x.ReservationId=r.Id AND x.Kind='ADVANCE')`);
      await this.getPool().query(`INSERT INTO ReservationPayments(Id,ReservationId,Amount,Method,Kind,Notes,CreatedAt)
        SELECT UUID(), r.Id, r.PaidAmount, IF(r.PaidMethod='TRANSFER','TRANSFER','CASH'), 'PAYMENT', 'Pago final', COALESCE(r.PaidAt, r.UpdatedAt, r.CreatedAt)
        FROM Reservations r WHERE r.PaidAmount > 0 AND NOT EXISTS (SELECT 1 FROM ReservationPayments x WHERE x.ReservationId=r.Id AND x.Kind='PAYMENT')`);
    } catch (e: any) { if (e?.code !== 'ER_NO_SUCH_TABLE') console.error('[Mi Casa] No se pudo migrar el historial de pagos:', e?.message); }
    // Restricciones CHECK que cambiaron: rol Desarrollador y operación "Venta y renta".
    const checks: [string, string, string, string][] = [
      ['Users', 'CK_Users_Role', 'DEVELOPER', "Role IN ('BUYER','AGENT','AGENCY','DEVELOPER','ADMIN')"],
      ['Properties', 'CK_Properties_Operation', 'BOTH', "Operation IN ('RENT','SALE','BOTH')"],
      ['Reservations', 'CK_Reservations_Kind', 'WEEKLY', "Kind IN ('NIGHTLY','WEEKLY','MONTHLY','SALE')"],
    ];
    for (const [table, name, needle, clause] of checks) {
      try {
        const [ck] = await this.query<any>('SELECT CHECK_CLAUSE AS c FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ? LIMIT 1', [name]);
        if (ck && !String(ck.c).includes(needle)) {
          await this.getPool().query(`ALTER TABLE ${table} DROP CONSTRAINT ${name}`);
          await this.getPool().query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${clause})`);
          console.error(`[Mi Casa] Migración: ${name} actualizada`);
        }
      } catch (e: any) { console.error(`[Mi Casa] No se pudo actualizar ${name}:`, e?.message); }
    }
  }

  private async tableNames(): Promise<string[]> {
    const rows = await this.query<any>('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
    return rows.map((r) => String(r.name));
  }

  /**
   * Crea las tablas que falten ejecutando database/schema.sql (todo es
   * CREATE TABLE IF NOT EXISTS: no modifica tablas existentes ni datos).
   * Así no hace falta importar el esquema a mano en phpMyAdmin.
   */
  private async ensureSchema() {
    const required = ['LeadReplies', 'SiteModules', 'SiteModuleEntries', 'MembershipReceipts', 'Users', 'AgencyProfiles', 'AgentProfiles', 'Properties', 'PropertyImages', 'Leads', 'Favorites', 'Payments', 'SavedSearches', 'CustomFields', 'PropertyCustomValues', 'RentalSettings', 'Reservations', 'ReservationMessages', 'ReservationDocuments', 'BlockedDates', 'Fanpages', 'FanpageVersions', 'FanpageTemplates', 'FanpageEvents', 'SiteSettings', 'ReservationPayments', 'SiteVersions', 'PayoutAccounts', 'MembershipNotices', 'PropertyWatches', 'WaitlistOwnerNotices', 'PropertyEvents'];
    try {
      const before = await this.tableNames();
      const missingBefore = required.filter((t) => !before.includes(t));
      if (missingBefore.length) {
        const file = [join(__dirname, '..', '..', 'database', 'schema.sql'), join(process.cwd(), 'database', 'schema.sql')].find((f) => existsSync(f));
        if (!file) throw new Error('No se encontró database/schema.sql');
        const sql = readFileSync(file, 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
        for (const statement of sql.split(/;\s*(?:\n|$)/).map((x) => x.trim()).filter(Boolean)) await this.getPool().query(statement);
      }
      await this.migrate();
      const after = await this.tableNames();
      const missing = required.filter((t) => !after.includes(t));
      // Tablas con otro uso de mayúsculas (p. ej. "users"): MySQL en Linux distingue mayúsculas.
      const wrongCase = missing.filter((t) => after.some((a) => a.toLowerCase() === t.toLowerCase()));
      this.schema = {
        ok: missing.length === 0,
        created: missingBefore.filter((t) => after.includes(t)),
        missing,
        ...(wrongCase.length ? { error: `Existen con otras mayúsculas: ${wrongCase.join(', ')}` } : {}),
      };
      if (this.schema.created.length) console.error(`[Mi Casa] Tablas creadas: ${this.schema.created.join(', ')}`);
    } catch (err: any) {
      this.schema = { ok: false, created: [], missing: required, error: `${err?.code ? err.code + ': ' : ''}${err?.sqlMessage || err?.message}` };
      console.error('[Mi Casa] No se pudo verificar/crear el esquema:', this.schema.error);
    }
  }
  async onModuleDestroy() { await this.pool?.end(); }
  private getPool(): Pool {
    if (!this.pool) {
      this.pool = createPool({
        host: env('DB_HOST') || 'localhost',
        port: Number(env('DB_PORT') || 3306),
        database: env('DB_NAME'),
        user: env('DB_USER'),
        password: env('DB_PASSWORD'),
        connectionLimit: Number(env('DB_POOL_MAX') || 5),   // hosting compartido: pocas conexiones
        maxIdle: 2,
        idleTimeout: 60000,     // cierra conexiones inactivas tras 1 min
        charset: 'utf8mb4',
        timezone: 'Z',          // fechas en UTC
        decimalNumbers: true,   // DECIMAL como number, no string
        connectTimeout: 15000,
      });
      // Todas las fechas (NOW(), CURRENT_TIMESTAMP) se guardan en UTC.
      (this.pool as any).pool.on('connection', (conn: any) => conn.query("SET time_zone = '+00:00'"));
    }
    return this.pool;
  }
  /** SELECT: devuelve las filas. */
  async query<T = Row>(text: string, params: any[] = [], conn?: Queryable): Promise<T[]> {
    const [rows] = await (conn ?? this.getPool()).query(text, params);
    return rows as T[];
  }
  /** INSERT/UPDATE/DELETE: devuelve el resultado (affectedRows, etc.). */
  async execute(text: string, params: any[] = [], conn?: Queryable): Promise<ResultSetHeader> {
    const [result] = await (conn ?? this.getPool()).query(text, params);
    return result as ResultSetHeader;
  }
  async transaction<T>(work: (tx: PoolConnection) => Promise<T>): Promise<T> {
    const conn = await this.getPool().getConnection();
    await conn.beginTransaction();
    try { const result = await work(conn); await conn.commit(); return result; }
    catch (error) { await conn.rollback(); throw error; }
    finally { conn.release(); }
  }
}

/** Mensaje de diagnóstico de conexión sin exponer la contraseña. */
function describeDbError(err: any): string {
  const code = err?.code ? ` (${err.code})` : '';
  const parts: string[] = [`No fue posible conectar con MySQL${code}.`];
  const keys = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length) parts.push(`Faltan las variables: ${missing.join(', ')}.`);
  const spaced = keys.filter((k) => process.env[k] && process.env[k] !== process.env[k]!.trim());
  if (spaced.length) parts.push(`Aviso: ${spaced.join(', ')} tenían espacios al inicio o al final (ya se ignoran).`);
  // Mensaje de MySQL (incluye usuario@host y si se envió contraseña), con el usuario parcialmente oculto.
  const sqlMessage: string | undefined = err?.sqlMessage;
  if (sqlMessage) parts.push(`MySQL: ${sqlMessage.replace(/'([^'@]+)'@/, (_m: string, u: string) => `'${u.length > 6 ? u.slice(0, 4) + '…' + u.slice(-3) : u}'@`)}`);
  parts.push(`Configuración usada: DB_HOST=${process.env.DB_HOST || 'localhost'}, DB_PORT=${process.env.DB_PORT || 3306}, DB_NAME=${process.env.DB_NAME || '(vacío)'}, DB_PASSWORD=${process.env.DB_PASSWORD ? `${process.env.DB_PASSWORD.length} caracteres` : '(vacía)'}.`);
  if (!missing.length && !spaced.length) parts.push('Revisa que DB_USER y DB_NAME incluyan el prefijo (u123456789_), que la contraseña sea la del usuario y que el usuario esté asignado a la base.');
  return parts.join(' ');
}
