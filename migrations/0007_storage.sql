-- decisions/0016: where an account's mail is saved. 'gdrive' for every
-- account made before this migration, so nothing changes for them.
-- GitHub: the DearKarl App installation and the one repo it writes to. The
-- repo name is kept so the account page can say which repo holds the mail
-- (NN 2.3); the id is what the token is scoped to. No GitHub token is stored.
ALTER TABLE users ADD COLUMN storage TEXT NOT NULL DEFAULT 'gdrive';
ALTER TABLE users ADD COLUMN gh_installation_id INTEGER;
ALTER TABLE users ADD COLUMN gh_repo_id INTEGER;
ALTER TABLE users ADD COLUMN gh_repo TEXT;
