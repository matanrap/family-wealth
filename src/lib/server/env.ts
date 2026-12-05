import "server-only";

/** Server-only secrets. Never import this file from client components. */
export const serverEnv = {
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  twelveDataKey: process.env.TWELVE_DATA_API_KEY ?? "",
  cronSecret: process.env.CRON_SECRET ?? "",
  appUrl: process.env.APP_URL ?? "",
};
