-- Microsoft (OneDrive via Microsoft Graph) as a fourth storage provider
-- (see worker/microsoft/*). `users.storage` is a plain TEXT column (no CHECK,
-- added in 0007), so 'microsoft' is valid as-is. The Microsoft account identity
-- and the user's own tokens live in dedicated msft_* columns, NOT the Google
-- access_token / refresh_token columns: getValidToken, updateUserTokens and the
-- account deletion revoke are all Google-shaped, and reusing those columns
-- would fire Google revoke/refresh helpers at a Microsoft credential (same
-- reasoning as 0009_dropbox.sql).
ALTER TABLE users ADD COLUMN msft_account_id TEXT;
ALTER TABLE users ADD COLUMN msft_access_token TEXT;
ALTER TABLE users ADD COLUMN msft_access_expires INTEGER;
ALTER TABLE users ADD COLUMN msft_refresh_token TEXT;
ALTER TABLE users ADD COLUMN msft_refresh_expires INTEGER;
