import { db } from "@/db/client";
import { safeEqual } from "@/lib/crypto";
import { requireEnv } from "@/lib/env";

// Called twice a week by GitHub Actions (.github/workflows/supabase-keep-alive.yml)
// as a second keep-alive next to the nightly cron's heartbeat, so the free
// Supabase project doesn't pause even if the Vercel cron stops firing.
// Same "Authorization: Bearer $CRON_SECRET" guard as the nightly route.
// Reads a real table so it counts as database activity; does nothing else.
export async function GET(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${requireEnv("CRON_SECRET")}`)) {
    return new Response("unauthorized", { status: 401 });
  }

  try {
    const [row] = await db()`select count(*)::int as members from members`;
    return Response.json({ alive: true, members: row.members });
  } catch (e) {
    return Response.json(
      { alive: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
