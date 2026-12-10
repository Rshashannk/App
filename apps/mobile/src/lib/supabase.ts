import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';
import { createAlertApi, createApi, createReminderApi } from '@family-checkin/core';
import type { Database } from '@family-checkin/db-types';
import { env } from './env';

// Sessions persist in SQLite-backed localStorage (no size limit, unlike SecureStore's 2 KB).
export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseKey, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // PKCE: Google sign-in returns a one-time code on our deep link, exchanged for a session here.
    flowType: 'pkce',
  },
});

export const api = createApi(supabase);
export const alertApi = createAlertApi(supabase);
export const reminderApi = createReminderApi(supabase);
