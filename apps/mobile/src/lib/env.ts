// Public configuration baked into the bundle at build time. Only the publishable key ships in the
// app: row level security is what protects data. See .env.example.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY must be set (see apps/mobile/.env.example).',
  );
}

// Privacy contact (grievance officer) and the published policy. Required for store releases
// (docs/operations/privacy.md); optional in development builds.
const privacyEmail = process.env.EXPO_PUBLIC_PRIVACY_EMAIL ?? null;
const privacyUrl = process.env.EXPO_PUBLIC_PRIVACY_URL ?? null;

export const env = {
  supabaseUrl: url,
  supabaseKey: key,
  privacyEmail: privacyEmail || null,
  privacyUrl: privacyUrl || null,
} as const;
