-- decisions/0015: when an account was made, which terms it accepted, a random
-- id, and a trace without the address once it is deleted (kept two years).

-- Random, not derived from the email: a hash of an address can be reversed
-- by guessing addresses. Accounts made before this migration get one now;
-- their created_at and terms_* stay NULL, since we never recorded them.
ALTER TABLE users ADD COLUMN user_id TEXT;
ALTER TABLE users ADD COLUMN created_at INTEGER;
ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER;
ALTER TABLE users ADD COLUMN terms_version TEXT;
UPDATE users SET user_id = lower(hex(randomblob(16))) WHERE user_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_user_id ON users (user_id);

-- What is left of a deleted account: no email, no Karl address, and days
-- rather than timestamps. Pseudonymous, not anonymous: with few sign-ups a
-- day could still be matched to the "New account" mail, hence the two years.
CREATE TABLE IF NOT EXISTS deleted_accounts (
    user_id    TEXT PRIMARY KEY NOT NULL,
    created_on TEXT,
    deleted_on TEXT NOT NULL
);

-- One row per live account, with its build-notes consent, for ad-hoc queries.
CREATE VIEW IF NOT EXISTS accounts AS
SELECT u.user_id,
       u.email,
       u.login,
       u.created_at,
       u.terms_accepted_at,
       u.terms_version,
       b.consented_at AS build_notes_since,
       b.source       AS build_notes_source
FROM users u
LEFT JOIN build_notes b ON b.email = u.email;
