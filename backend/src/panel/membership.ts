/**
 * Membresía de los anunciantes (agentes, agencias y desarrolladoras).
 * El fin de la membresía es el último PeriodEnd de sus pagos; un asesor ligado a una agencia, si no tiene pagos propios, usa los de su agencia.
 * Sin pagos registrados no se bloquea (cuenta nueva). Con membresía vencida: sus propiedades no se muestran al público y su panel solo deja renovar.
 */
export const PLAN_KEYS = ['MONTHLY', 'SEMIANNUAL', 'ANNUAL'] as const;
export type PlanKey = typeof PLAN_KEYS[number];
export const PLAN_INFO: Record<PlanKey, { label: string; months: number }> = {
  MONTHLY: { label: 'Mensual', months: 1 }, SEMIANNUAL: { label: 'Semestral', months: 6 }, ANNUAL: { label: 'Anual', months: 12 },
};

/** SQL: fecha en que termina la membresía del usuario de la columna indicada (NULL = sin pagos). */
export const membershipEndSql = (col: string) => `COALESCE(
  (SELECT MAX(pm.PeriodEnd) FROM Payments pm WHERE pm.UserId=${col}),
  (SELECT MAX(pa.PeriodEnd) FROM AgentProfiles ap_m JOIN AgencyProfiles ag_m ON ag_m.Id=ap_m.AgencyId JOIN Payments pa ON pa.UserId=ag_m.UserId WHERE ap_m.UserId=${col}))`;

/** SQL: el dueño de la propiedad tiene la membresía al corriente (o no aplica). Para listados públicos. */
export const ownerActiveSql = (ownerCol = 'p.OwnerId') => `COALESCE(${membershipEndSql(ownerCol)}, '9999-12-31') >= UTC_DATE()`;
