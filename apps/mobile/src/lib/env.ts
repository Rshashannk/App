// Public configuration baked into the bundle at build time. Only the publishable key ships in the
// app: row level security is what protects data. See .env.example.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY must be set (see apps/mobile/.env.example).',
  );
}

export const env = { supabaseUrl: url, supabaseKey: key } as const;
