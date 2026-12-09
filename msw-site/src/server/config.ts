import path from "node:path";

/**
 * Runtime mode.
 *  - "supabase": Supabase Postgres + Supabase Auth + private Supabase Storage.
 *  - "demo":     embedded Postgres (PGlite) running the SAME migrations and RLS
 *                policies, local password sessions and a private on-disk store.
 * Supabase mode is selected automatically when all its variables are present.
 */
export type AppMode = "supabase" | "demo";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const config = (() => {
  const supabaseUrl = env("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseAnonKey = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const databaseUrl = env("DATABASE_URL");
  const forced = env("MSW_MODE") as AppMode | undefined;
  const hasSupabase = Boolean(supabaseUrl && supabaseAnonKey && serviceRoleKey && databaseUrl);
  const mode: AppMode = forced ?? (hasSupabase ? "supabase" : "demo");

  if (mode === "supabase" && !hasSupabase) {
    throw new Error(
      "MSW_MODE=supabase requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL",
    );
  }

  // Hosted demo: a shared Postgres (e.g. Netlify Database) instead of embedded PGlite.
  const demoDatabaseUrl = env("DEMO_DATABASE_URL") ?? env("NETLIFY_DB_URL");
  const onNetlify = Boolean(env("NETLIFY") || env("NETLIFY_DB_URL") || env("SITE_ID"));

  // Real use: no demo data is ever loaded and quick sign-in is off.
  const live = env("MSW_LIVE") === "1";

  const dataDir = path.resolve(env("MSW_DATA_DIR") ?? path.join(process.cwd(), ".data"));

  return {
    mode,
    isDemo: mode === "demo",
    /** Real use: never seed demo data; on first start, wipe the demo and create just the administrator. */
    live,
    liveAdmin: { email: env("MSW_ADMIN_EMAIL"), name: env("MSW_ADMIN_NAME") ?? "Damian Pendleton", password: env("MSW_ADMIN_INITIAL_PASSWORD") },
    /** One-tap "Try it as someone else" sign-in (demo only; always off for real use). */
    quickSignIn: mode === "demo" && !live && env("MSW_QUICK_SIGNIN") !== "off",
    /** Demo account for showing people round: "Demo account" strip, Site / Manager / Office buttons, and Next never blocks. */
    demoAccount: mode === "demo" && !live && env("MSW_DEMO_ACCOUNT") === "1",
    /** Optional code asked for once before the demo buttons work, so only the owner gets in. */
    demoPasscode: env("MSW_DEMO_PASSCODE"),
    supabaseUrl,
    supabaseAnonKey,
    serviceRoleKey,
    databaseUrl,
    demoDatabaseUrl,
    hostedDemo: mode === "demo" && (Boolean(demoDatabaseUrl) || onNetlify),
    storageBucket: env("SUPABASE_STORAGE_BUCKET") ?? "msw-private",
    siteUrl: env("NEXT_PUBLIC_SITE_URL") ?? "http://localhost:3000",
    dataDir,
    pgliteDir: path.join(dataDir, "pglite"),
    storageDir: path.join(dataDir, "storage"),
    forceSecureCookies: env("MSW_SECURE_COOKIES") === "1",
    /** Phone notifications (Web Push). The private key is a secret; the public one is given to browsers. */
    // Only offered to browsers once both keys are set, so nobody switches on something that can't send.
    vapid: { publicKey: env("MSW_VAPID_PRIVATE_KEY") ? env("MSW_VAPID_PUBLIC_KEY") : undefined, privateKey: env("MSW_VAPID_PRIVATE_KEY"), subject: env("MSW_VAPID_SUBJECT") ?? "mailto:damian.pendleton@mswukltd.com" },
    maxPdfBytes: 50 * 1024 * 1024,
    maxPhotoBytes: 15 * 1024 * 1024,
    maxPhotosPerReport: 8,
  } as const;
})();
