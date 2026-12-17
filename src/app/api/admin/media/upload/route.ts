import { revalidatePath } from "next/cache";
import { isLoggedIn } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import {
  checkUploadThrottle,
  registerUploadHit,
} from "@/lib/throttle-store";
import {
  MAX_UPLOAD_FILES,
  processMediaUpload,
} from "@/lib/media-upload";

export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 6 * 1024 * 1024;
const MAX_TOTAL_BYTES = MAX_UPLOAD_FILES * MAX_FILE_BYTES + 2 * 1024 * 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: Request): Promise<Response> {
  // Tjek login før request-body læses, så store uploads ikke kan misbruges uden login.
  if (!(await isLoggedIn())) {
    return json({ error: "Du er ikke logget ind. Log ind igen." }, 401);
  }

  const ip = await getClientIp();
  const wait = await checkUploadThrottle(ip);
  if (wait > 0) {
    const res = json(
      {
        error: `For mange uploads lige nu. Prøv igen om ${Math.ceil(wait / 60)} min.`,
      },
      429
    );
    res.headers.set("Retry-After", String(wait));
    return res;
  }

  const rawLength = req.headers.get("content-length");
  const contentLength = rawLength === null ? NaN : Number(rawLength);
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return json({ error: "Upload mangler størrelsesangivelse." }, 411);
  }
  if (contentLength > MAX_TOTAL_BYTES) {
    return json(
      { error: "Upload er for stor. Prøv færre eller mindre billeder." },
      413
    );
  }

  await registerUploadHit(ip);

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return json({ error: "Upload kunne ikke læses. Prøv igen." }, 400);
  }

  const files = formData
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_UPLOAD_FILES) {
    return json({ error: `Maks ${MAX_UPLOAD_FILES} billeder ad gangen.` }, 400);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) {
    return json(
      { error: "Upload er for stor. Prøv færre eller mindre billeder." },
      413
    );
  }

  const folderId = String(formData.get("folderId") ?? "").trim().slice(0, 80);
  const res = await processMediaUpload(files, folderId);
  if (res.ok) {
    revalidatePath("/admin/media", "page");
    revalidatePath("/admin/services", "page");
    revalidatePath("/admin/settings", "page");
  }
  return json(res, res.ok ? 200 : 400);
}
