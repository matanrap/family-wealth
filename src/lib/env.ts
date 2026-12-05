/** Public (browser-safe) configuration. The anon key is designed to be public; RLS protects data. */
export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

export const isSupabaseConfigured = () => !!publicEnv.supabaseUrl && !!publicEnv.supabaseAnonKey;
