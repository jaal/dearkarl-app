-- GDPR art. 21: an account holder's objection to the service events
-- (worker/analytics.ts, privacy notice §9 and §11). NULL means no objection,
-- so every existing account keeps today's behaviour. The time is kept as the
-- record of when the objection was made; unticking the box clears it.
-- Deleting the account deletes the row, and with it this column.
ALTER TABLE users ADD COLUMN analytics_objected_at INTEGER;
