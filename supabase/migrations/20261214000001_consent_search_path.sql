-- Supabase security advisor (lint 0011): pin the search_path of the last helper that had none.
-- The body only returns a literal, so behaviour is unchanged.
alter function app_private.current_consent_version() set search_path = '';
