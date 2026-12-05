import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PUBLIC = [/^\/login/, /^\/auth\//, /^\/api\/health/, /^\/api\/cron\//, /^\/api\/market\/boi/, /^\/demo/];

/**
 * Route protection. Unauthenticated users never reach app pages; API routes
 * additionally verify membership server-side and the database enforces RLS.
 * Demo mode (cookie) shows only fictitious local data and grants no data access.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  const isApi = pathname.startsWith("/api/");
  if (!isApi && req.cookies.get("fw_demo")?.value === "1") return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    if (isApi) return NextResponse.json({ error: "Supabase אינו מוגדר" }, { status: 503 });
    return NextResponse.redirect(new URL("/login", req.url));
  }
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) {
    if (isApi) return NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 });
    const to = new URL("/login", req.url);
    if (pathname !== "/") to.searchParams.set("next", pathname);
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpg|svg|webp|woff2?)$).*)"],
};
