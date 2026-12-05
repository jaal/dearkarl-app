-- Who asked for build notes (decisions 0011). A list, kept apart from the
-- account: unticked means no row. consented_at and source are the proof of
-- consent GDPR art. 7(1) asks for. Deleting the account deletes the row.
CREATE TABLE IF NOT EXISTS build_notes (
    email        TEXT PRIMARY KEY NOT NULL,
    consented_at INTEGER NOT NULL,
    source       TEXT NOT NULL
);
