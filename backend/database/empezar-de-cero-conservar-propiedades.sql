-- ============================================================================
-- Mi Casa · EMPEZAR DE CERO (conserva las propiedades y las cuentas)
--
-- Borra todo lo de prueba para dejar el sitio "como nuevo":
--   1) Reservas y sus pagos, chats y documentos.
--   2) Membresías: pagos, comprobantes y avisos enviados.
--   3) Actividad: mensajes de interesados, favoritos, búsquedas guardadas,
--      "Avísame", historial de cambios y estadísticas de visitas de las fanpages.
--   4) Las propiedades que quedaron "Apartada", "Rentada" o "Vendida" por las
--      pruebas vuelven a "Disponible".
--
-- NO borra: propiedades, fotos, fanpages, cuentas (usuarios), perfiles,
-- datos bancarios, planes y precios, ni el diseño del sitio.
--
-- ANTES de correrlo: en phpMyAdmin → Exportar, descarga una copia de la base.
-- Cómo correrlo: phpMyAdmin → elige tu base → pestaña SQL → pega todo → Continuar.
-- Si algo falla, no se borra nada (todo va dentro de una transacción).
-- ============================================================================
SET NAMES utf8mb4;
START TRANSACTION;

-- 1) Reservas y sus pagos
DELETE FROM ReservationPayments;
DELETE FROM ReservationDocuments;
DELETE FROM ReservationMessages;
DELETE FROM Reservations;

-- 2) Membresías
DELETE FROM MembershipReceipts;
DELETE FROM MembershipNotices;
DELETE FROM Payments;

-- 3) Actividad de prueba
DELETE FROM Leads;
DELETE FROM Favorites;
DELETE FROM SavedSearches;
DELETE FROM WaitlistOwnerNotices;
DELETE FROM PropertyWatches;
DELETE FROM PropertyEvents;
DELETE FROM FanpageEvents;

-- 4) Propiedades marcadas por las pruebas vuelven a "Disponible"
UPDATE Properties SET Availability = 'AVAILABLE', AvailableFrom = NULL, UpdatedAt = UTC_TIMESTAMP()
 WHERE Availability IN ('RESERVED', 'RENTED', 'SOLD');

COMMIT;

-- Resumen: así queda la base
SELECT
  (SELECT COUNT(*) FROM Properties)   AS propiedades,
  (SELECT COUNT(*) FROM Users)        AS cuentas,
  (SELECT COUNT(*) FROM Reservations) AS reservas,
  (SELECT COUNT(*) FROM Payments)     AS pagos_membresia,
  (SELECT COUNT(*) FROM Leads)        AS mensajes;
