import { isLoggedIn } from "@/lib/auth";
import { countUnreadMessages, loadMessages } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!(await isLoggedIn())) {
      return Response.json({ count: 0 }, { headers });
    }
    const messages = await loadMessages();
    const count = countUnreadMessages(messages);
    return Response.json({ count }, { headers });
  } catch {
    return Response.json({ count: 0 }, { headers });
  }
}
