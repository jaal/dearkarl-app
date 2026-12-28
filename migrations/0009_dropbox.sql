-- phase 2: Dropbox as a third storage provider (see worker/dropbox/*).
-- `users.storage` is a plain TEXT column (no CHECK, added in 0007), so
-- 'dropbox' is valid as-is. The Dropbox account identity and the user's own
-- tokens live in dedicated dbx_* columns, NOT the Google access_token /
-- refresh_token columns: getValidToken, updateUserTokens and the account
-- deletion revoke are all Google-shaped, and reusing those columns would fire
-- Google revoke/refresh helpers at a Dropbox credential.
ALTER TABLE users ADD COLUMN dbx_account_id TEXT;
ALTER TABLE users ADD COLUMN dbx_access_token TEXT;
ALTER TABLE users ADD COLUMN dbx_access_expires INTEGER;
ALTER TABLE users ADD COLUMN dbx_refresh_token TEXT;
ALTER TABLE users ADD COLUMN dbx_refresh_expires INTEGER;
