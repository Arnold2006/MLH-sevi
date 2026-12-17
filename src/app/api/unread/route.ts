import { isLoggedIn } from "@/lib/auth";
import { loadMessages } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!(await isLoggedIn())) {
      return Response.json({ count: 0 }, { headers });
    }
    const messages = await loadMessages();
    const count = messages.filter((m) => !m.read).length;
    return Response.json({ count }, { headers });
  } catch {
    return Response.json({ count: 0 }, { headers });
  }
}
