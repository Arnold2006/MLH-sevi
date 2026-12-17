# MLH-sevi — Hjemmeside

A clean, professional website for a local handyman business, with a built-in
admin area so the owner can update everything themselves — no coding required.
All site and admin content is in Danish.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000 for the site and http://localhost:3000/admin/login
for the admin area.

**Default admin password (development only):** `changeme`
(defined in `.env.local` — change it before going live). In production the app
fails closed if `ADMIN_PASSWORD` is missing/`changeme` or if `ADMIN_SECRET` is
missing, a placeholder, or shorter than 32 characters.

Requires **Node 20 or 22 LTS** (`v24.19.0` also works).

Copy `.env.example` → `.env.local`:

```
ADMIN_PASSWORD=your-strong-password
ADMIN_SECRET=any-long-random-string
NEXT_PUBLIC_SITE_URL=https://mlh-sevi.com
# Optional - Cloudflare Turnstile for contact form
# NEXT_PUBLIC_TURNSTILE_SITE_KEY=0x4AAAA...
# TURNSTILE_SECRET_KEY=0x4AAAA...
```

## Production

```bash
npm run build
npm run start   # serves on :3000 behind HAProxy/Nginx
```

*Behind HAProxy TLS termination* the app runs as `http://:3000` internally and HAProxy handles `https` + certs. In production the session cookie is always `Secure` and uses the `__Host-handyman_admin` name over HTTPS; a forged `X-Forwarded-Proto: http` header cannot downgrade it. `NEXT_PUBLIC_SITE_URL` must be `https://...` or canonical URLs fall back to `http://localhost:3000`.

On aaPanel Node project: `Package Manager: npm` → `Run opt: start [next start]` → `Port: 3000` → `Install` → `Build` → `Restart Project`.

## Admin area

Visit `/admin/login` (there's also an "Ejer-login" link in the site footer — with a matte red badge `src/components/site/EjerLoginBadge.tsx` showing unread messages via `GET /api/unread`, polling every 3s). `/api/unread` requires a valid admin session and returns `{ "count": 0 }` to visitors, so the unread count is not public.

From the dashboard the owner can:

| Section | What it controls |
|---|---|
| **Ydelser** | Add, edit, reorder, or delete services, prices, a main image and a gallery of up to 12 completed-work images. Each service gets its own page at `/services/[id]` |
| **Medier** | Central media library (`src/lib/media.ts`, `src/app/admin/(dashboard)/media/page.tsx`): bulk upload up to 20 (optionally directly into a folder), organize images into folders stored in `data/media.json` (create, rename, delete folder → images return to *Uden mappe*; move one image or selected images in bulk; images keep their `/uploads/*` path so existing links never break), folder filter and direct upload in the modal media picker under Ydelser and Indstillinger (image fields only open the Mediebibliotek modal — no separate upload button), list all `public/uploads/*` with *I brug / Forældreløs* detection (checks `site.heroImage`/`aboutImage` and every service's main image and gallery), copy path (with fallback on insecure HTTP), delete single, **Slet alle forældreløse** — re-checks each file before deletion and also removes orphan variants |
| **Indstillinger** | Business name & tagline, phone/email, service area, hours, hero text + image (with drag + sliders for `objectPosition` → `heroImagePosition` `src/components/admin/ImageField.tsx`), about story + photo (same position control), **Forside — "Hvorfor vælge os"** (`homeWhyTitle` + `homeWhyBullets` one per line — replaces the hardcoded trust-bar title "Professionel og omhyggelig" + 4 green bullets `src/app/(site)/page.tsx:186`), stats, bottom CTA |
| **Beskeder** | Read, mark read/unread, delete contact-form submissions — marking updates the `Ejer-login` badge immediately (`GET /api/unread` polling + `revalidatePath("/", "layout")`) |
| **Backup** | One-click download of all data + images as `mlh-sevi-backup-YYYY-MM-DD.zip` via `GET /api/backup` (`jszip` `src/app/api/backup/route.ts`) — files are streamed into the zip with `createReadStream` and the zip is streamed out with `generateNodeStream`, containing `data/*.json` plus `.corrupt`/`.tmp` evidence (excluding operational `sessions.json`/`throttles.json`), `uploads/*` and `README.txt`. Requires login (`401` otherwise), max 500 MB, rate-limited to 1 download per minute per IP (`429` with `Retry-After`), linked from Admin → Backup |
| **Adgangskode** | Change the **ejer-login** password inside admin (`src/app/admin/(dashboard)/password/page.tsx`, `src/components/admin/PasswordForm.tsx`). Saved as `data/password.json` with a salted **scrypt** hash (legacy unsalted SHA-256 hashes are migrated on the next successful login). The **server-admin** password from `ADMIN_PASSWORD` in `.env.local` **always still works** alongside the ejer code — so you never lock yourself out. Changing the password revokes all existing sessions and starts a new one. Delete `data/password.json` to revert to `.env` only. |

## Contact form — spam protection

`src/app/(site)/contact/actions.ts` + `src/lib/contact-throttle.ts`:

* 2 honeypots (`company` + `website` off-screen)
* Time trap: ≥3s and ≤2h (`startedAt`)
* IP rate-limit: 3 messages / 10 min, persisted in `data/throttles.json` (survives restarts; uses the last proxy-added `X-Forwarded-For` entry via `src/lib/client-ip.ts`)
* Link spam: >2 `http://`/`www.` blocked
* Optional **Cloudflare Turnstile** — set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` to enable `cf-turnstile` widget (`src/components/site/ContactForm.tsx:13`); without keys it falls back to honeypots alone.

## Changing the admin password

**New (inside admin):** `Admin → Adgangskode` — enter current + new (≥8 chars) → saved atomically to `data/password.json` as a salted scrypt hash. Both the new **ejer** code **and** the server code (`ADMIN_PASSWORD` from `.env.local`) are accepted at `/admin/login`. All other sessions are revoked immediately.

**Still supported (via file):**

```
ADMIN_PASSWORD=your-new-password
ADMIN_SECRET=any-long-random-string
```

Changing the `.env` file requires a restart. The file-based ejer code overrides but does not replace the env code.

## How data is stored

* Site content lives in human-readable JSON files inside `data/` (`site.json`, `services.json`, `messages.json`, `password.json` if ejer code changed). Writes use a unique temp file + `fsync` + rename (`src/lib/atomic-write.ts`), and read-modify-write operations are serialized per file with `withDataLock()` in `src/lib/db.ts`. Corrupt JSON is preserved as `<name>.<timestamp>.corrupt` before a fallback is written; disk errors are surfaced instead of swallowed. Back these up to back up the whole site — or use **Admin → Backup** to get a ready-made zip.
* Operational files `data/sessions.json` (server-side session IDs for revocation) and `data/throttles.json` (persistent rate limits) are created on demand, excluded from backups, and safe to delete (forces re-login / resets limits).
* Uploaded images are saved to `public/uploads/` (served at `/uploads/*` via `src/app/uploads/[...path]/route.ts:1` **and** the static `public/` folder — works behind any Nginx/HAProxy that might otherwise bypass Next).
* On upload, images are auto-oriented and scaled with Sharp (`src/lib/storage.ts`): the main file is at most **2048 px** on the longest side (JPG/WebP quality 82, PNG compressed), and smaller variants with **1280, 800 and 480 px width** are generated when the image is wide enough. `sharp` has an explicit `limitInputPixels` of 50 million pixels, and the byte length is checked after reading. Variants are hidden from the Media library list, deleted together with the main image, and included in backups. The site pages use `srcset`/`sizes` with the real pixel widths (`src/lib/image-srcset.ts`, `src/lib/image-variants.ts`) so the browser picks the right size. Uploads go through `POST /api/admin/media/upload` (`src/app/api/admin/media/upload/route.ts`), which checks login before reading the body, requires a valid `Content-Length` (`411` if missing), rejects oversized requests (`413`), rate-limits uploads to 20 per 10 minutes per IP (`429`), and allows up to 20 × 6 MB per upload.
* Existing images can get the smaller variants without changing the originals: `npm run images:backfill` (add `-- --force` to rebuild variants, e.g. after changing sizes). Existing originals larger than 2048 px are left as they are.
* Media folders live in `data/media.json` (folder list + image-to-folder assignments). Folder organization is virtual: image files stay in `public/uploads/` so URLs never change. Deleting a folder moves its images back to *Uden mappe*. Folders are included in **Admin → Backup** automatically because the whole `data/` folder is zipped.
* Orphan detection (`src/lib/media.ts` `getUsedPaths()`) fails closed: if `site.json` or `services.json` cannot be read or has an invalid shape, the media list errors instead of marking images as orphans. Filename validation uses the shared `IMAGE_FILENAME_RE` from `src/lib/image-variants.ts` in both the media library and the `/uploads/[...path]` route. Orphan deletion holds locks on `site.json` and `services.json` while checking and unlinking, so an image cannot be taken into use in the middle; orphan variants without a main file are cleaned up too.
* Placeholder artwork lives in `public/images/` (safe to keep; the admin uploads simply override what's shown).

## Tech

* Next.js 15 (App Router) + TypeScript + React 19
* Tailwind CSS v4
* Server Actions for all admin mutations
* HMAC-signed session cookie with server-side session store (`src/lib/auth.ts`, `src/lib/session-store.ts` — 24-hour expiry, `jti` revocation on logout/password change, `__Host-handyman_admin` over HTTPS, `Secure` always on in production)
* Salted scrypt password hashing (`N=16384, r=8, p=1`) with legacy SHA-256 migration; fail-closed env checks in production
* Persistent file-backed throttles (`src/lib/throttle-store.ts`) for login, contact, upload and backup, with pruning and a 5000-key cap per bucket; client IP uses the rightmost `X-Forwarded-For` entry (`src/lib/client-ip.ts`)
* `jszip` for streamed backup zips (`generateNodeStream`), `crypto.randomUUID` for IDs
* Zero database — JSON + filesystem with atomic unique-temp + `fsync` + rename writes (`src/lib/atomic-write.ts`) and per-file locks (`src/lib/db.ts`)
* Nonce-based `Content-Security-Policy` in `src/middleware.ts` (per-request nonce on Next.js scripts, no `'unsafe-inline'` for scripts, Turnstile domains allowed, `style-src 'unsafe-inline'` for Next.js styles) plus `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` in `next.config.ts`
