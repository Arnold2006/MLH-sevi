# Project Audit — 17 December 2026 — Full project (security, data, correctness, quality)

**Date:** 17 December 2026
**Scope:** Full project audit of the current `master`: auth/session, password handling, throttling, contact form, JSON persistence, media library/folders, uploads and image variants, backup, admin/public UI correctness, accessibility basics, build/lint, repository hygiene, and live server/data inspection.
**Commit:** `3b01787` (master, after services pages, media library with folders/variants, hero aspect ratio, and backup button) — `src/lib/auth.ts`, `src/lib/db.ts`, `src/lib/storage.ts`, `src/lib/media.ts`, `src/lib/media-folders.ts`, `src/lib/media-upload.ts`, `src/lib/image-srcset.ts`, `src/lib/image-variants.ts`, `src/app/admin/actions.ts`, `src/app/api/admin/media/upload/route.ts`, `src/app/api/backup/route.ts`, `src/app/uploads/[...path]/route.ts`, `src/app/(site)/contact/actions.ts`, `next.config.ts`
**Method:** Static review of all source files in scope, greps for auth coverage/secrets/debug code, `npm run lint` + `npm run build` on the server, HTTP probes (public, admin, API, uploads, traversal, headers), authenticated admin/API probes, live `data/` + `public/uploads/` inspection (counts and anomalies only; no message contents or secrets printed), and git hygiene checks. `npm audit` could not run because the server registry mirror does not implement the audit endpoint (see I2).

---

## Executive summary

The project is in **good shape for its single-owner, single-instance deployment**: lint and production build pass cleanly (21 routes), all 12 sitemap URLs return 200 (including every service detail page), admin pages are guarded (307 without session, 200 with session), backup and upload APIs reject unauthenticated requests (401), upload validation uses magic bytes and rejects invalid files without writing anything, media folders are validated and serialized, and live data has no missing references or stray upload files. Live credentials are no longer defaults: `.env.local` is mode 600, the server-admin password is not `changeme`, and `ADMIN_SECRET` is a 64-character value.

The main residual risks are the same operational ones from the August audit plus new media/backup scale concerns: in-memory throttles with spoofable `X-Forwarded-For` (H1), a stateless 7-day session with unsalted SHA-256 and an always-valid env fallback (H2), lost-update races on `site.json`/`services.json`/`messages.json` (H3), non-atomic image/password writes (M1), orphan detection that can fail open and bulk-delete used images (M2), and a memory-buffered backup that is now about **155 MB** with no rate limit (M3). The media library also holds **224 orphan main images out of 282** (79%), which bloats disk and backup size (I1).

Severity counts: **0 critical · 3 high · 6 medium · 6 low · 2 informational.**

**Remediation (17 December 2026):** H1–H3 and M1–M6 are fixed in the follow-up commit; L1, L2 and L4 are also fixed, and L3's filename regex is aligned. See the remediation log below for details and verification. Remaining operational items: live `ADMIN_PASSWORD` is still short (<12 chars), the browser still buffers the downloaded backup blob, direct `:3000` access should stay firewalled (rightmost `X-Forwarded-For` is trusted behind the proxy), and L5/L6/I1/I2 remain as noted.

---

## Remediation log — 17 December 2026

| ID | Status | Fix |
|---|---|---|
| H1 | ✅ Fixed | New persistent throttle store `src/lib/throttle-store.ts` (`data/throttles.json`) for login, contact, upload and backup, with expiry pruning and a 5000-key cap per bucket. Buckets use null-prototype maps, so keys like `__proto__` cannot bypass counters. New `src/lib/client-ip.ts` validates the last (proxy-added) `X-Forwarded-For` entry with `net.isIP`, then `X-Real-IP`, else `lokal`. Login/contact/upload/backup callers await the async store. Direct `:3000` access should remain firewalled; the app trusts the proxy-added XFF entry. |
| H2 | ✅ Fixed | `src/lib/auth.ts` now uses salted scrypt (`N=16384, r=8, p=1`, 64-byte key) with legacy SHA-256 verification + automatic migration on successful login. Sessions are 24h, carry a random UUID `jti`, and are stored in `data/sessions.json` (`src/lib/session-store.ts`); logout and password change revoke them. Production fails closed when `ADMIN_PASSWORD` is missing/`changeme` or `ADMIN_SECRET` is missing/a placeholder/shorter than 32 chars. Corrupt `password.json` now throws instead of silently falling back. Env recovery password remains documented; live `ADMIN_PASSWORD` is still short (<12 chars) and should be lengthened. |
| H3 | ✅ Fixed | New `withDataLock(name, fn)` per-file queue in `src/lib/db.ts`; used by `saveSettings`, `upsertService`, `deleteService`, `moveService`, `setMessageRead`, `deleteMessage`, `submitContact` and `updateMediaLibrary`. All JSON writes use `writeFileAtomic` with a unique temp name, `fsync` and rename. |
| M1 | ✅ Fixed | New `src/lib/atomic-write.ts` (`writeFileAtomic`) used for JSON, password hash, sessions, throttles and upload outputs. `deleteMedia` removes the folder assignment before unlinking; `deleteOrphanMedia` holds `site.json` + `services.json` locks while checking and deleting (closing the app-level TOCTOU window); `deleteStoredImage` surfaces non-ENOENT unlink errors; upload rollback catches cleanup errors. |
| M2 | ✅ Fixed | `getUsedPaths()` no longer swallows `loadSite`/`loadServices` errors (fail closed). `loadSite`/`loadServices`/`loadMessages` validate shapes. Shared `IMAGE_FILENAME_RE` in `src/lib/image-variants.ts` is used by media, storage, actions and the `/uploads/[...path]` route. `deleteOrphanVariants()` removes variants whose main file is gone and surfaces readdir/access/unlink errors. |
| M3 | ✅ Fixed | `GET /api/backup` streams each file into the zip with `createReadStream` and streams the zip out with `generateNodeStream` + `Readable.toWeb`; readdir/stat errors fail the request instead of returning an incomplete 200. Enforces a 500 MB cap (`BACKUP_MAX_BYTES` override), rate-limits to 1/min/IP (`429` + `Retry-After`), includes `.corrupt`/`.tmp` evidence, and excludes `sessions.json`/`throttles.json`. Backup page text/count updated; `BackupDownloadButton` shows 429/413 messages. Client still buffers the downloaded blob (browser download). |
| M4 | ✅ Fixed | New `src/middleware.ts` sets a per-request nonce CSP (`script-src 'self' 'nonce-…' https://challenges.cloudflare.com`, no `'unsafe-inline'` for scripts; `style-src 'unsafe-inline'` for Next.js styles; `object-src 'none'`, `frame-ancestors 'none'`). Next.js applies the nonce to its scripts (verified in HTML and browser console). `/api/unread` requires login and returns `{count:0}` otherwise; `SiteLayout` only computes unread count when logged in. |
| M5 | ✅ Fixed | Upload route requires a positive `Content-Length` (`411`), rejects over-limit (`413`), rate-limits uploads to 20/10 min/IP (`429` + `Retry-After`), and registers the hit before parsing. `sharp` uses explicit `limitInputPixels: 50_000_000`; `saveUpload` checks `bytes.length` after reading. |
| M6 | ✅ Fixed | Production always sets `Secure` and uses `__Host-handyman_admin` (path `/`, no Domain); forged `X-Forwarded-Proto: http` can no longer downgrade it. Dev still uses `X-Forwarded-Proto` for local HTTP. Logout clears both cookie names with matching attributes. |
| L1 | ✅ Fixed | Removed unused server actions `getPasswordStatus` and `uploadMedia` (plus `filesFrom`/`MediaState` re-export). |
| L2 | ✅ Fixed | Corrupt JSON is renamed to `<name>.<timestamp>.corrupt`; fallback/seed writes are atomic; rename/write errors surface; shapes are validated for site/services/messages. |
| L3 | ◐ Partly fixed | Shared `IMAGE_FILENAME_RE` now aligns media/storage/actions with the `/uploads/[...path]` route; the static-vs-route cache-header policy is unchanged. |
| L4 | ✅ Fixed | `MediaManagerClient.handleCopy` checks `navigator.clipboard?.writeText`, awaits/catches, falls back to a hidden textarea + `execCommand`, and shows an error instead of false success. |
| L5, L6, I1, I2 | Open | Out of scope for this fix round (legacy `gallery.json`/seed defaults, optional Turnstile/time-trap hardening, dependency audit mirror, eslint-config-next major alignment). |

**Verification after remediation (17 Dec 2026):** `npm run lint` exit 0; `npm run build` exit 0 (21 routes + middleware); live service restarted. HTTP probes: nonce CSP + security headers present (nonce on Next.js script tags; browser console clean); `/api/unread` unauth `{count:0}`; `/api/backup` unauth 401, auth 200 streamed zip (154,646,200 bytes, 541 entries, `unzip -t` OK, `data/` + `uploads/` + README, no sessions/throttles), immediate second request 429; upload unauth 401, empty body 411, invalid image 400 with no new files; old/forged cookie 307; `/uploads/my_photo.v2.jpg` and traversal return 404. Browser login with a temporary scrypt test hash succeeded, wrong password showed the Danish error, logout revoked the session; test password/session/throttle files removed afterwards. Live `site.json`, `services.json`, `media.json`, `messages.json`, `gallery.json` hashes matched the pre-test snapshot; `public/uploads` stayed at 533 files. Snapshot kept at `/tmp/mlh-live-snapshot-20261217-102219.tar.gz` on the server.

---

## Findings — Security

### HIGH

#### H1 — In-memory throttles and spoofable `X-Forwarded-For` (carried)
`src/lib/login-throttle.ts:7` and `src/lib/contact-throttle.ts:3` keep counters in process memory; both are lost on restart and not shared across workers. Both read the first `X-Forwarded-For` entry (`src/app/admin/actions.ts:44`, `src/app/(site)/contact/actions.ts:22`), which a client can spoof unless the reverse proxy overwrites the header. Neither map prunes stale keys, so many distinct IP values grow memory without bound. The live server is reached on the private LAN address `192.168.1.61:3000`; risk rises if exposed publicly.
**Fix:** Enforce login/contact limits at HAProxy/fail2ban or persist them; use the last proxy-added `X-Forwarded-For` entry (or trusted proxy IP); prune expired map entries.

#### H2 — Stateless 7-day session, no revocation, unsalted SHA-256, env fallback (carried)
`src/lib/auth.ts:8` sets `SESSION_MS = 7 days`; `src/lib/auth.ts:68-75` signs only the expiry timestamp with HMAC-SHA256 (`:73` creates the expiry). There is no server-side session ID/revocation: `endSession()` only deletes the browser cookie, so a stolen token stays valid until expiry. `src/lib/auth.ts:39` hashes passwords with a single unsalted SHA-256 (`hashOf`), which is fast to brute-force offline if a backup leaks. The env password (`ADMIN_PASSWORD`) is always accepted alongside a stored owner hash (`src/lib/auth.ts:50`), by design for recovery. Code defaults are fail-open: `src/lib/auth.ts:12,19` fall back to hardcoded `"changeme"` and `"summit-dev-secret"` when env vars are missing, and `loadStoredHash()` (`src/lib/auth.ts:23-31`) catches all errors and silently falls back to the env password. Live check: `data/password.json` is absent, so only the env password is active; it is short (under 12 characters), while `ADMIN_SECRET` is a 64-character non-placeholder value and `.env.local` is present.
**Fix:** Use a longer admin passphrase (12+ characters) and/or set an owner password; shorten sessions and rotate on activity; add a server-side session/jti store for revocation; migrate stored hashes to `argon2`/`bcrypt` with salt; require env secrets in production (fail closed instead of hardcoded defaults) and surface `password.json` read errors; keep the env fallback documented as a recovery backdoor.

---

## Findings — Data

### HIGH

#### H3 — Lost-update race on `site.json`, `services.json`, `messages.json`; fixed `.tmp` name (carried, partly improved)
`src/lib/db.ts:43-49` writes to a fixed `target + ".tmp"` and renames, but callers still do `load → modify → save` without a lock: `upsertService`/`deleteService`/`moveService` (`src/app/admin/actions.ts`), `saveSettings`, `setMessageRead`/`deleteMessage`, and `submitContact` (`src/app/(site)/contact/actions.ts:92-105`). Two concurrent writers can overwrite each other, and two concurrent `save()` calls on the same file can collide on the same `.tmp` path. `data/media.json` is now serialized by an in-process queue (`src/lib/media-folders.ts:28-42`), which fixes that file only.
**Fix:** Use one shared per-file mutex/queue for all JSON stores (or optimistic version/etag); use unique temp filenames; keep the media queue and extend it to site/services/messages.

### MEDIUM

#### M1 — Non-atomic image/password writes and DB/file ordering (carried, partly mitigated)
`src/lib/storage.ts:145` writes the main image and each variant directly with `writeFile` (no `tmp→rename`, no `fsync`); rollback on error was added (`src/lib/storage.ts:149`), but a crash can still leave partial files. `src/lib/auth.ts:34-37` writes `data/password.json` directly. `deleteMedia` deletes the file before `forgetMediaPaths` (`src/app/admin/actions.ts:323-333`), so a failed media.json update leaves a stale assignment. `deleteStoredImage` swallows unlink errors (`src/lib/storage.ts:172-180`). `deleteOrphanMedia` still snapshots orphans and deletes them in a loop without re-checking `used` (`src/app/admin/actions.ts:335-345`).
**Fix:** Write all files via `tmp→rename` + `fsync`; save metadata before unlinking; re-check `used` per file immediately before delete; surface write/unlink errors.

#### M2 — Orphan detection can fail open and bulk-delete used images (carried, partly improved)
`getUsedPaths()` (`src/lib/media.ts:57-77`) wraps `loadSite()` and `loadServices()` in separate `try/catch` blocks and returns whatever it collected. If `services.json` is valid JSON but not an array (or a read fails), `loadServices()` throws, the catch swallows it, and all service/gallery images are marked orphaned; `deleteOrphanMedia` then deletes them without re-checking. `loadMessages`/`loadServices` do not validate parsed shapes (`src/lib/db.ts:64-78,143-148`). The media list regex allows `[\w.-]` (`src/lib/media.ts:26`) while the uploads route allows only `[\w-]` (`src/app/uploads/[...path]/route.ts:24`); live data has zero such names, so this is latent. Variants are hidden from the library (`src/lib/media.ts:25`), so an orphan variant without its main file is never listed or cleaned. Live check: 0 missing references, 0 orphan variants, 0 stale/invalid folder assignments.
**Fix:** Fail closed (do not report orphans) if used paths cannot be fully computed; validate JSON shapes; align the filename regexes; re-check `used` per file before delete; add a cleanup path for orphan variants.

#### M3 — Backup is memory-buffered, has no rate limit/size cap, and is an incomplete snapshot (carried)
`src/app/api/backup/route.ts:19,34` reads flat `data/` and `uploads/` directories; `:50` builds the whole zip in memory with `zip.generateAsync`, then returns it as one buffer. There is no rate limit or size cap. The live backup is about **155 MB** (533 upload entries: 282 main images + 251 variants). The client `BackupDownloadButton` (`src/components/admin/BackupDownloadButton.tsx:22-38`) also fetches the whole zip into browser memory before saving. The zip includes `data/password.json` if present (by design; currently absent), excludes `.corrupt`/`.tmp` evidence files, and ignores nested directories. `Cache-Control: no-store` is set correctly.
**Fix:** Stream the zip (`generateNodeStream`), add a size cap and rate limit, include `.corrupt`/`.tmp` evidence, document encrypted at-rest storage for backups, and consider a direct/streaming download if the archive keeps growing.

#### M4 — No `Content-Security-Policy`; unauthenticated unread-count endpoint (carried)
`next.config.ts:3-14` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and HSTS, but no CSP. `src/app/api/unread/route.ts:5-12` returns `{ count }` without auth (`Cache-Control: no-store` is correct); this is intentional for the public `EjerLoginBadge` poll (`src/components/site/EjerLoginBadge.tsx`), but it exposes unread volume and is polled every 3 seconds by every visitor.
**Fix:** Add a CSP compatible with Next.js inline scripts (nonce/hash); document the count leak or return only a boolean/require a session for the badge.

#### M5 — Upload API buffers the whole body when `Content-Length` is missing; no upload rate limit (new)
`src/app/api/admin/media/upload/route.ts:28-52` checks login before reading the body (good) and pre-checks `Content-Length`, but if the header is missing or chunked, `req.formData()` buffers the entire multipart body before the total-size check. The limit is 20 × 6 MB + 2 MB (~122 MB). There is no rate limit on uploads, and `sharp` uses its default pixel limit (`src/lib/storage.ts:117` checks `file.size` before reading). Auth is required, so this is an authenticated memory/CPU risk, not an anonymous one.
**Fix:** Enforce body limits at the proxy/streaming layer, reject missing/oversized `Content-Length` for multipart uploads, add an upload rate limit, and set `sharp` `limitInputPixels` explicitly.

#### M6 — `Secure` cookie flag trusts `X-Forwarded-Proto` unconditionally (carried)
`src/lib/auth.ts:98-104` overrides the production default with the first `X-Forwarded-Proto`/`X-Forwarded-Protocol` value. Correct behind HAProxy that sets `https` on `:443`, but a direct request to `:3000` with a forged `X-Forwarded-Proto: http` header (or a non-production environment) can clear the `Secure` flag; a stripped header keeps the production default `Secure=true`. The cookie name has no `__Host-` prefix.
**Fix:** Block direct `:3000` access from untrusted networks; consider `__Host-` cookie naming with `path=/` and no `Domain`.

---

## Findings — Low / quality

#### L1 — Dead/unauthenticated server actions
`getPasswordStatus` (`src/app/admin/actions.ts:90-92`) is exported from a `"use server"` module without `requireAdmin()` and is unused; it is present in `.next/server/server-reference-manifest.json`, so it is a callable server action that leaks whether a stored owner password exists. `uploadMedia` (`src/app/admin/actions.ts:311-321`) is also unused now that the UI uses `POST /api/admin/media/upload`; it is admin-guarded but still exposed, and its Server Action body limit is 8 MB (`next.config.ts:21`) versus ~122 MB for the API route.
**Fix:** Remove both dead actions (or add `requireAdmin()` to `getPasswordStatus`); keep one upload path.

#### L2 — Corrupt JSON handling and shape validation gaps (carried)
`src/lib/db.ts:23-40` renames a corrupt file to a single `.corrupt` name (overwriting any previous evidence), swallows rename/write errors, and writes the fallback directly without `tmp→rename` or `fsync`. `loadMessages` (`:143-148`) and `loadServices` (`:64-78`) assume array shapes; valid JSON of the wrong shape throws at call sites. `normalizeMediaLibrary` (`:84-129`) is the good counter-example.
**Fix:** Timestamp `.corrupt` backups, surface disk errors, use atomic writes for fallback/seed files, and validate shapes for all stores.

#### L3 — Uploads route/media regex mismatch and cache-header inconsistency (carried)
`src/lib/media.ts:26` accepts dots/underscores in filenames; `src/app/uploads/[...path]/route.ts:24` rejects them. Live data currently has zero such names. Also, an existing upload (`/uploads/mxq1ainq-medier-mntxn0.jpg`) was served with `Cache-Control: public, max-age=0` (Next static public handler) rather than the route handler's `public, max-age=31536000, immutable` (`src/app/uploads/[...path]/route.ts:36`), so caching depends on whether the file existed at build time.
**Fix:** Align the regexes and choose one serving/caching policy for uploads.

#### L4 — Clipboard copy fails silently on HTTP/insecure context
`MediaManagerClient.handleCopy` (`src/components/admin/MediaManagerClient.tsx:198-201`) calls `navigator.clipboard.writeText(path)` without checking availability or catching rejection, then always shows “Kopieret!”. On plain HTTP LAN access (`http://192.168.1.61:3000`) the Clipboard API is unavailable, so the button throws and gives false feedback.
**Fix:** Check `navigator.clipboard?.writeText`, await/catch, and show an error or fallback copy method.

#### L5 — Legacy data and stale seed defaults
Live `data/gallery.json` (985 bytes) is no longer read by the code (gallery moved into `services.json`) but is still included in backups and counted as a JSON file. `src/lib/seed.ts:4-19` still uses the old “Summit Håndværkerservice” brand and placeholder contact details; if `data/site.json` is lost, the site falls back to that old content.
**Fix:** Remove/archive the legacy file and update seed defaults to the current brand (or make seeding explicit).

#### L6 — Contact spam controls depend on optional Turnstile; time trap can be skipped
Live `.env.local` has no Turnstile keys, so the contact form relies on two honeypots, the time trap, link blocking, and the in-memory IP throttle. The time trap only runs when `startedAt` is present (`src/app/(site)/contact/actions.ts:35-51`), so a bot that omits it bypasses that check. Throttle maps are unbounded (see H1).
**Fix:** Configure Turnstile if the site is public, require a valid `startedAt` (or treat missing as suspicious), and prune throttle maps.

---

## Informational

#### I1 — Live data snapshot and hygiene
`data/` (mode 700): `site.json` 2,025 B, `services.json` 5,697 B, `media.json` 435 B, `messages.json` 2 B, legacy `gallery.json` 985 B; no `.corrupt`/`.tmp` files; `data/password.json` absent. Content: 8 services (7 with gallery, 53 gallery images), 1 media folder, 3 assignments, 0 messages. `public/uploads/` (mode 700): 533 entries = 282 main images + 251 variants; 0 non-image/stray files, 0 nested folders, 0 filenames outside the uploads-route regex, 0 orphan variants, 0 stale/invalid assignments, 0 missing referenced files. **224 of 282 main images are orphans** (not referenced by site/services), which explains much of the ~155 MB backup size. `.env.local` is mode 600; server-admin password is non-default (short, see H2); `ADMIN_SECRET` is 64 chars and not a placeholder; `NEXT_PUBLIC_SITE_URL` is set; Turnstile is not configured.
**Recommendation:** Review and delete unused images in Admin → Medier to reduce disk/backup size; keep `data/` and `public/uploads/` out of git (already ignored).

#### I2 — Dependency audit unavailable; version alignment
`npm audit --omit=dev` fails on the server because the configured registry mirror (`registry.npmmirror.com`) returns `[NOT_IMPLEMENTED]` for the audit endpoint. Installed build stack: Next.js 15.5.23, React 19, sharp 0.34.5; `eslint-config-next` is 16.3.2 while Next is 15.x (lint passes, but majors differ).
**Recommendation:** Run `npm audit` against the public npm registry or in CI, and align `eslint-config-next` with the Next major version.

---

## Verified working (with evidence)

| Area | Check | Result |
|---|---|---|
| Build | `npm run lint` + `npm run build` on server | ✓ Lint exit 0; build exit 0; 21 routes; service restarted; `HOME=200` |
| Public routes | All 12 URLs in `/sitemap.xml` (home, `/services`, `/about`, `/contact`, 8 service detail pages) + `/robots.txt` | ✓ All 200 |
| Admin guard | `GET /admin` without cookie; with valid HMAC cookie | ✓ 307 redirect without; all 7 admin pages 200 with |
| Backup auth | `GET /api/backup` unauth / auth | ✓ 401 unauth; 200 `application/zip`, `no-store`, attachment filename with auth |
| Upload auth | `POST /api/admin/media/upload` unauth / auth no files / invalid magic-byte file | ✓ 401 unauth; 400 with Danish error; invalid file rejected and uploads count unchanged (533) |
| Uploads serving | Valid upload, missing file, traversal attempts | ✓ 200 `image/jpeg`; 404 missing; 404 traversal (`..%2f`, `%2e%2e%2f`) |
| Security headers | `GET /` | ✓ `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS; no CSP (M4) |
| Upload pipeline | Code + live data | ✓ Magic-byte sniff; 6 MB/file; max 20; 2048 px main + 480/800/1280 variants; rollback on failure; folder validation (max 100, 60 chars, no slash, reserved names); `media.json` queue |
| Media data | Live `data/` + `public/uploads/` | ✓ 533 entries = 282 mains + 251 variants; 0 stray/weird names; 0 orphan variants; 0 stale/invalid assignments; 0 missing references |
| JSON data | Parse + counts | ✓ All JSON parses; 8 services, 53 gallery images, 1 folder, 3 assignments, 0 messages |
| Hero + backup UI | Code review + live browser verification earlier in this session | ✓ Hero follows image aspect inside 4:3 frame; backup button green with spinner, double-click guard, filename from header |
| Git hygiene | `git status`, tracked/ignored check | ✓ Clean at `3b01787` = `origin/master`; `.env.local`, `data/`, `public/uploads` ignored; no secrets tracked |

---

## Recommended order

1. **Auth (H1, H2, M6):** longer admin passphrase/owner password, persistent or proxy-level throttles, sanitized `X-Forwarded-For`, session revocation, salted slow password hash, cookie hardening.
2. **Data safety (H3, M1, M2):** shared per-file lock/queue for all JSON; unique temp names; `tmp→rename` + `fsync` for uploads/hash; save metadata before unlink; fail-closed orphan detection with per-file re-check.
3. **Backup and uploads (M3, M5):** stream backup, add rate limit/size cap; enforce upload body limits/rate limit; set sharp pixel limit.
4. **Web hardening (M4):** add CSP; document or narrow the unread-count endpoint.
5. **Low items (L1–L6):** remove dead server actions, fix clipboard fallback, clean legacy data/seed, align upload regex/cache policy, configure Turnstile.
6. **Operations (I1, I2):** clean the 224 orphan images to shrink backup; run dependency audit against public npm/CI and align `eslint-config-next`.

---

## Status of previous findings (25 August 2026)

| Previous ID | Finding | Status now |
|---|---|---|
| H1 | In-memory throttles + spoofable XFF | **Open** → new H1 |
| H2 | Stateless 7-day session, unsalted hash, env fallback | **Open** → new H2 |
| H3 | Lost-update race on JSON stores | **Partly fixed:** `media.json` serialized; `site`/`services`/`messages` still open → new H3 |
| H4 | Non-atomic image write + DB/file ordering | **Partly fixed:** rollback added for uploads; direct writes/ordering still open → new M1 |
| M1 | `Secure` flag trusts `X-Forwarded-Proto` | **Open** → new M6 |
| M2 | No CSP; unauthenticated unread count | **Open** → new M4 |
| M3 | Backup includes password hash, memory-buffered | **Open** → new M3 (password file currently absent; backup now ~155 MB) |
| M4 | Media orphan detection gaps | **Partly fixed:** variants/assignments handled; fail-open + regex mismatch + TOCTOU still open → new M2/L3 |
| M5 | Corrupt JSON silent reseed + single `.corrupt` | **Open** → new L2 |
| L1 | Backup incompleteness/stale snapshot | **Open** → folded into M3 |
| L2 | Upload size/naming quirks | **Partly fixed:** rollback added; `Math.random` naming remains; `File.size` is parser-computed |
| L3 | Orphan bulk-delete TOCTOU | **Open** → new M1/M2 |

---

# Previous audit — 25 August 2026 — Security + Data (password included)

**Date:** 25 August 2026
**Scope:** Security + data only, per owner request. Covers auth/session, password storage (including `data/password.json` by design), throttling, contact spam controls, JSON persistence, upload handling, media orphan detection, backup, and security headers. UI/performance/accessibility excluded by scope.
**Commit:** `3641cdf` → `6695ecb` (master, after PR #8 backup) — `src/lib/auth.ts:1`, `src/lib/db.ts:12`, `src/lib/storage.ts:1`, `src/lib/media.ts:1`, `src/app/api/backup/route.ts:1`, `src/app/api/unread/route.ts:1`, `next.config.ts:3`
**Method:** Static review of all source files in scope, greps for auth coverage and secrets, `npm run build` + `GET /api/unread` + `GET /api/backup` probes, `data/*.json` + `public/uploads` inspection. Password intentionally included in backup per owner confirmation.

---

## Executive summary

Previous high fixes remain sound (`src/lib/auth.ts:68` HMAC + `timingSafeEqual`, `src/lib/login-throttle.ts:8` 5/10m→15m, `src/lib/storage.ts:15` magic-sniff, `next.config.ts:12` HSTS). The application is production-ready for its threat model (single owner, HAProxy TLS termination, single-instance Node) after rotating `ADMIN_PASSWORD`/`ADMIN_SECRET` and ensuring HAProxy sets `X-Forwarded-Proto: https`.

New residual risks are operational: in-memory throttles and `load→modify→save` races (`src/lib/db.ts:38`), non-atomic image writes (`src/lib/storage.ts:59`), and memory-buffered backup (`src/app/api/backup/route.ts:50`). Severity: **0 critical · 2 high · 5 medium · 4 low** (all medium/low are mitigated by the deployment documented in `README.md`).

Password inclusion is **by design**: `src/app/api/backup/route.ts:21` zips `data/password.json` (sha256 unsalted `src/lib/auth.ts:39`). Documented below with at-rest handling guidance.

---

## Findings — Security

### HIGH

#### H1 — In-memory throttles and spoofable `X-Forwarded-For`
`src/lib/login-throttle.ts:7` `Map`, `src/lib/contact-throttle.ts:3` `Map`, keyed by `headers().get("x-forwarded-for")?.split(",")[0]` `src/app/admin/actions.ts:37`, `src/app/(site)/contact/actions.ts:22`, `src/lib/auth.ts:90`. Lost on restart/cold start, not shared across workers. `XFF` is client-controllable unless HAProxy overwrites/cleans — attacker can rotate IP per 5 tries to bypass 5/10m→15m. `"lokal"` fallback coalesces all empty-header attempts.
**Fix:** Persist throttles to file/Redis or enforce at HAProxy/fail2ban; sanitize `XFF` to last proxy-added entry; consider `request.ip` behind trusted proxy.

#### H2 — Stateless 7-day session, no revocation, fast unsalted hash
`src/lib/auth.ts:8` `SESSION_MS=7*24*60*60*1000`, `src/lib/auth.ts:68` `sign(payload)=HMAC-SHA256(secret).update(expires).hex`, `src/lib/auth.ts:30` `createSessionToken()`, `src/lib/auth.ts:103` `store.set(..., httpOnly:true, sameSite:"lax", secure:isHttps)`. No server-side jti/nonce; `endSession()` `src/lib/auth.ts:108` only deletes client cookie — stolen token valid until expiry. `src/lib/auth.ts:39` `hashOf=sha256(input)` unsalted, fast; `src/lib/auth.ts:23` `/^[a-f0-9]{64}$/` stored hex in `data/password.json` enables offline brute-force if zip leaks. Dual-password design `src/lib/auth.ts:43` means `ADMIN_PASSWORD` from `.env` always works alongside ejer hash — intentional recovery backdoor (`README.md:72`), but must be audited.
**Fix:** Shorten `SESSION_MS` to 24h + rotate on activity, add jti store in `data/` for revocation; migrate stored hash to `bcrypt`/`argon2` with salt (keep env fallback for recovery); document `data/password.json` at-rest encryption for backup.

### MEDIUM

#### M1 — `Secure` flag trusts `X-Forwarded-Proto` unconditionally
`src/lib/auth.ts:93` `isHttps=NODE_ENV==="production"` overridden `src/lib/auth.ts:97` `if(proto) isHttps=proto==="https"` from `x-forwarded-proto`/`x-forwarded-protocol` `src/lib/auth.ts:90`. Correct behind HAProxy setting `X-Forwarded-Proto: https` on `VIP:443` and `301` on `VIP:80` (per `README.md`), but direct `http://:3000` bypass with stripped header falls back to `NODE_ENV` — still `Secure` in prod, `false` in dev. No `__Host-` prefix.
**Fix:** Network-block direct `:3000`; optionally add `__Host-` prefix with `path=/` (already `path:/` `src/lib/auth.ts:99`).

#### M2 — No `Content-Security-Policy`, unauthenticated count leak
`next.config.ts:3` has `X-Frame-Options DENY`, `X-Content-Type-Options nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security 63072000` `next.config.ts:12` — sound for HAProxy. No `CSP`. `src/app/api/unread/route.ts:5` `GET` returns `{count}` with no auth (`Cache-Control: no-store` correct) — leaks only unread volume, by design for public `EjerLoginBadge` poll, but should be documented.

#### M3 — Backup includes password hash and is memory-buffered
`src/app/api/backup/route.ts:9` `isLoggedIn()` 401 else zip; `src/app/api/backup/route.ts:14` `readdir data/` filter `.json`, `src/app/api/backup/route.ts:21` includes `data/password.json` (included by design per owner). Hash is `sha256` hex, low cost. `src/app/api/backup/route.ts:50` `zip.generateAsync({DEFLATE level6})` buffers entire backup in heap + per-file `readFile` `src/app/api/backup/route.ts:26,41` — no size/stream limit, no rate-limit — repeated `GET /api/backup` can OOM (e.g., 100×6MB). `Cache-Control: no-store` present `src/app/api/backup/route.ts:56`, HSTS ensures HTTPS, but zip at-rest must be encrypted.
**Fix:** Stream zip (`generateNodeStream`), add size cap, rate-limit `GET /api/backup` (e.g., 1/min/IP), document at-rest handling; optionally encrypt zip or exclude `password.json` with opt-in flag (owner chose include — keep with warning).

---

## Findings — Data

### HIGH

#### H3 — Lost-update race on all JSON stores
`src/lib/db.ts:38` `save()` is `writeFile tmp→rename` atomic per file, but call-sites are `load→modify→save` without lock: `src/app/admin/actions.ts:129` `upsertService`, `src/app/admin/actions.ts:185` `addGalleryItem`, `src/app/(site)/contact/actions.ts:93` `submitContact` (vs `src/app/admin/actions.ts:309` `setMessageRead`). Two concurrent admins: A loads v1, B loads v1, A saves v2, B saves v3 overwriting v2 — A's gallery/message lost. Same for `services.json`/`messages.json`/`site.json`.
**Fix:** File lock (`open ... 'wx'` lockfile) or optimistic `etag`/version field, serialize with `async-mutex`.

#### H4 — Non-atomic image write + non-transactional DB+file ordering
`src/lib/storage.ts:59` `fsp.writeFile(path.join(UPLOADS_DIR,filename),bytes)` direct, no `tmp→rename`, no `fsync`. Crash leaves partial image listed by `src/lib/media.ts:14` and served with `Cache-Control immutable` `src/app/uploads/[...path]/route.ts:36` — poisoned cache. `src/app/admin/actions.ts:262` `removeGalleryImage` does `splice`+`deleteStoredImage` `src/lib/storage.ts:65` then `saveGallery` `src/app/admin/actions.ts:277` — if `saveGallery` fails (disk full, swallowing `catch{}` `src/lib/db.ts:28`), file already deleted but DB still references it → broken image. `src/app/admin/actions.ts:298` `deleteGalleryItem` and `src/app/admin/actions.ts:329` `addGalleryItemFromMedia` have same ordering. `src/app/admin/actions.ts:425` `uploadMedia` loops `saveUpload` without rollback (unlike `addGalleryItem` `src/app/admin/actions.ts:230` `Promise.all(saved.map(deleteStoredImage))`).
**Fix:** `saveUpload` via `tmp→rename` + `bytes.length` check (not `file.size` `src/lib/storage.ts:47`) + `randomUUID` vs `Date.now`+`Math.random`, `fsync`; order `saveGallery` before `unlink`; `uploadMedia` rollback on partial fail.

### MEDIUM

#### M4 — Media orphan detection gaps
`src/lib/media.ts:20` allowlist `/^[\w.-]+\.(jpg|jpeg|png|webp|gif)$/i` vs `src/app/uploads/[...path]/route.ts:24` `/^[\w-]+\.(jpg...)$/i` (disallows `.`/`_`), vs `src/lib/storage.ts:56` `slugify` names — mismatch: `my_photo.v2.jpg` listed but 404 via route and undeletable as orphan? `src/lib/media.ts:14` filters `.tmp`/`.corrupt`/`.svg`/spaces → invisible orphans never counted, leaked forever. `src/lib/media.ts:40` `getUsedPaths` only tracks `heroImage`/`aboutImage` (`src/lib/db.ts:50` site) + `gallery.images` (`src/lib/db.ts:73`) — ignores future `SiteSettings` image fields, and `uploads/...` without leading `/` false-positive. `src/lib/db.ts:25` corrupt `site.json=null` spread throws outside `load` try, leaving `used` empty → `src/components/admin/MediaManagerClient.tsx:44` shows bulk delete that would nuke everything via `src/app/admin/actions.ts:457` `deleteOrphanMedia` snapshot TOCTOU (file becomes used between `listMediaWithStatus` and loop `deleteStoredImage`).
**Fix:** Align regexes, include `.tmp` clean-up on startup, expand `getUsedPaths` to all image fields, re-check `used` per file before `unlink`, handle `load` shape validation.

#### M5 — Corrupt JSON silent reseed + single `.corrupt` backup
`src/lib/db.ts:25` distinguishes `ENOENT` vs parse error → `rename(target, target+".corrupt")` `src/lib/db.ts:27` before reseeding — correct, but `rename` overwrites existing `.corrupt` (single generation) and both `rename` and fallback `writeFile` are `try{}catch{}` `src/lib/db.ts:28,32` — disk-full hidden, caller gets in-memory defaults while disk stays broken. `src/lib/auth.ts:34` `saveStoredHash` does direct `writeFile` without `tmp→rename` — truncated hash falls back to `ADMIN_PASSWORD` via `loadStoredHash` `src/lib/auth.ts:23` validation `^[a-f0-9]{64}$`, silent credential revert. No `fsync` anywhere.
**Fix:** `tmp→rename` + `fsync` for all writes, version `.corrupt` with timestamp, surface disk errors.

### LOW

#### L1 — Backup incompleteness and stale snapshot
`src/app/api/backup/route.ts:21` flat `readdir` only, nested `uploads/subfolder` ignored (and `src/app/uploads/[...path]/route.ts:22` rejects `segments.length!==1`). `.corrupt` files excluded (`endsWith(".json")` false for `.json.corrupt`), `data/*.tmp` temp not included — recovery loses evidence. Reads race `save()` `src/lib/db.ts:42` `rename` — backup may be `gallery.json` v2 + `site.json` v1 inconsistent.

#### L2 — Upload size and naming quirks
`src/lib/storage.ts:47` checks `file.size` (attacker-controllable header) not `bytes.length` `src/lib/storage.ts:48` after `arrayBuffer()`. `src/lib/storage.ts:56` `Date.now36+Math.random` no existence check, low collision risk — use `randomUUID()`. `next.config.ts:18` `bodySizeLimit 8mb` vs `src/lib/storage.ts:13` `MAX_BYTES 6MB` — 20×`uploadMedia` would exceed 8MB and be rejected at framework before per-file 6MB logic, inconsistent UX.

#### L3 — Orphan graph TOCTOU on bulk delete
`src/app/admin/actions.ts:457` `deleteOrphanMedia` snapshots `listMediaWithStatus` then loops `deleteStoredImage` without re-checking `getUsedPaths` per file — concurrent gallery add could make file used after snapshot then deleted.

---

## Verified working (security + data, with evidence)

| Area | Check | Result |
|---|---|---|
| Auth | `src/lib/auth.ts:68` HMAC-SHA256, `timingSafeEqual` `src/lib/auth.ts:43` dual passwords (server `ADMIN_PASSWORD` + ejer `data/password.json`) both accepted, `src/lib/auth.ts:23` `/^[a-f0-9]{64}$/` | ✓ |
| Session | `src/lib/auth.ts:93` `Secure` via `X-Forwarded-Proto`, `httpOnly`, `SameSite=Lax`, `7d`, `isLoggedIn` guards all `requireAdmin` in `src/app/admin/actions.ts:309` etc. | ✓ |
| Throttle | `src/lib/login-throttle.ts:8` 5/10m→15m via `x-forwarded-for` `src/app/admin/actions.ts:37` | ✓ (in-memory, XFF caveat above) |
| Headers | `next.config.ts:12` `Strict-Transport-Security 63072000; includeSubDomains; preload` on `/(.*)`, `X-Frame-Options DENY` | ✓ |
| Build | `npm run build` | ✓ Compiled, 16 routes, `/api/backup` 138B |
| Backup auth | `GET /api/backup` unauth 401, auth 200 `application/zip` with `data/password.json` included per design, `no-store` | ✓ |
| Storage | `src/lib/storage.ts:15` magic-sniff `FF D8 FF`/`89 50 4E 47`/`RIFF…WEBP`/`GIF87a` ignores `file.type`, `src/lib/storage.ts:65` `startsWith("/uploads/")` + `startsWith(UPLOADS_DIR)` | ✓ |
| DB | `src/lib/db.ts:27` `.corrupt` on parse error, `structuredClone` `src/lib/db.ts:34`, `tmp→rename` `src/lib/db.ts:42` | ✓ (single-gen + no fsync caveat above) |

## Recommended order

1. Add file lock / `async-mutex` around `load→modify→save` in `src/lib/db.ts:38` and call-sites (`src/app/admin/actions.ts:158`, `src/app/(site)/contact/actions.ts:93`).
2. Make `src/lib/storage.ts:59` + `src/lib/auth.ts:34` atomic `tmp→rename` + `bytes.length` check + `randomUUID` + `fsync`; reorder `removeGalleryImage` `src/app/admin/actions.ts:262` to `saveGallery` before `unlink`; add rollback to `uploadMedia` `src/app/admin/actions.ts:425`.
3. Harden throttles: persist to file/Redis or enforce at HAProxy; sanitize `X-Forwarded-For` to last trusted proxy.
4. Backup: stream `jszip` (`generateNodeStream`), add size/rate limit, document at-rest handling for included `password.json` (owner chose include — keep with warning to store zip encrypted).
5. Align `src/lib/media.ts:20` / `src/app/uploads/[...path]/route.ts:24` regexes, expand orphan coverage, re-check `used` per file in `src/app/admin/actions.ts:457`.

---

## History

Previous audit 23 August 2026 (high `H1` zero commits, `H2` silent gallery, `H3` no throttle, `M1` corrupt overwrite, `M2` MIME-only, `M4` no honeypot, etc.) — all marked fixed in `AUDIT.md:133` and re-verified above as still sound. `H1` now `bbd8480`/`f784ebd` `master` has commits. `I4` default `ADMIN_PASSWORD=changeme` `src/lib/auth.ts:11` still ships — rotate before prod per `README.md`.

## Remediation log — 25 August 2026 (new, security + data scope)

| ID | Severity | Finding | Fix / Note |
|---|---|---|---|
| S1 | Medium (by design) | Backup includes `data/password.json` sha256 per owner request | Keep included with warning: store `mlh-sevi-backup-*.zip` encrypted at rest; hash is unsalted `src/lib/auth.ts:39` |
| S2 | High (residual) | In-memory throttles + XFF spoof | Document HAProxy sanitization; consider persistent store |
| D1 | High | Lost-update race `db.ts:38` | Add lock/mutex — not yet fixed |
| D2 | High | Non-atomic image write + DB+file ordering | Use `tmp→rename` and save DB before unlink — not yet fixed |

---

## Previous audit — 23 August 2026 (retained)

# Project Audit — Handyman Website (Danish)

**Date:** 23 August 2026
**Scope:** Full codebase review of the Next.js handyman site + admin (`src/`, `data/`, config), covering security, correctness, code quality, i18n integrity, build health, and repository hygiene.
**Method:** Static review of all source files, automated greps (English leftovers, mojibake, dead code, auth coverage), production build, data-file inspection, and HTTP smoke probes against `next start`.

---

## Executive summary

The application is in **good shape for its purpose**: it builds cleanly, the admin surface is fully authenticated, input handling is careful, the Danish translation is complete with no encoding corruption, and live-data inspection shows the admin settings pipeline working end-to-end in real use.

The findings worth acting on are operational rather than architectural: **the repository has zero commits**, gallery upload errors are **swallowed silently**, the login endpoint has **no rate limiting**, and the JSON storage layer can **silently overwrite a corrupted file with defaults**.

Severity counts: **0 critical · 3 high · 5 medium · 6 low · 4 informational.**

---

## Findings

### HIGH

#### H1 — Repository has zero commits
`git log` → `fatal: your current branch 'master' does not have any commits yet`. The entire project (~60 files) is untracked. Any accidental deletion, bad edit, or disk failure is unrecoverable.
**Fix:** Create an initial commit now, then commit per change. `.gitignore` already correctly excludes `node_modules/`, `.next/`, `.env*.local`, `data/`, and upload contents (verified with `git check-ignore .env.local`).

#### H2 — Gallery upload failures are silently discarded
- `src/app/admin/actions.ts:148–171` (`addGalleryItem`) wraps the whole upload in `try { … } catch {}`.
- `src/app/admin/actions.ts:186` (`updateGalleryItem`) does the same for the replace-file path.

If the uploaded file fails validation in `saveUpload()` (wrong type, > 6 MB), the action returns normally, nothing is saved, and **the admin gets no feedback whatsoever** — they'll believe the photo was added. This is the worst kind of failure: silent data loss from the user's point of view. By contrast, `uploadImage()` (used by the settings image fields) correctly propagates `{ error }` to the UI.
**Fix:** Catch and return an error state (or let the throw surface), and display it in the gallery forms like `SettingsForm`/`ImageField` already do.

#### H3 — No rate limiting on admin login
`login()` (`src/app/admin/actions.ts:31`) accepts unlimited password attempts. Fine on `localhost`; risky if ever deployed publicly (brute-forceable, default password is `changeme`).
**Fix:** Minimal in-memory attempt counter with exponential backoff per IP is sufficient for this scale; or fail2ban/reverse-proxy limits at deployment time. Related hardening: L5.

### MEDIUM

#### M1 — Corrupted JSON is silently replaced with defaults
`src/lib/db.ts:20–36`: `load()` catches *all* errors — including `JSON.parse` failures — writes the seed defaults over the file, and returns them. A hand-edited `data/site.json` with one syntax error is **irreversibly overwritten with factory content** on the next request. The atomic tmp+rename write pattern makes runtime corruption unlikely, but human editing is exactly what this format invites.
**Fix:** Distinguish `ENOENT` (seed the file) from parse errors (throw or rename the bad file to `*.corrupt` before reseeding).

#### M2 — Upload validation trusts client-declared MIME type only
`src/lib/storage.ts` validates `file.type` against an allowlist. `Content-Type` is attacker-controlled; a polyglot file could be stored under `/uploads/`. Practical impact is low: SVG is correctly excluded (stored-XSS vector), files render only as `<img>`, and uploads require an authenticated admin. Still, defense-in-depth is cheap here.
**Fix:** Sniff magic bytes (`\xFF\xD8\xFF` JPEG, `\x89PNG`, `RIFF…WEBP`, `GIF8`) before writing.

#### M3 — Live brand inconsistency after admin edit (also positive evidence)
`data/site.json` was rewritten at 16:06 — twelve minutes after seeding, with `\r\n` line endings characteristic of a real browser form post — changing `businessName` to **"SEVI Håndværkerservice"** while `heroSubtext` and `aboutText` still say "Summit Håndværkerservice". Two conclusions:
1. *Positive:* the Settings → JSON → public-site pipeline demonstrably works end-to-end.
2. *Issue:* renaming only the name field leaves visible inconsistencies on the live site.
**Fix (content):** Update the hero/about copy to match whichever brand is intended (one visit to `/admin/settings`). Consider whether the name should also flow into long-form copy automatically — currently it deliberately doesn't.

#### M4 — Contact form has zero spam protection
No honeypot, no rate limit, no captcha. The design notes called for a honeypot field; it was never implemented. Messages land in `data/messages.json` and the admin inbox.
**Fix:** Hidden honeypot field + minimum-submit-time check covers most bots without UX cost.

#### M5 — No ESLint despite tooling assumptions
No eslint dependency or config exists; `next build`'s "Linting and checking validity of types" step runs TypeScript checking only. Dead exports (see L2) and hook-dependency issues would go unnoticed.
**Fix:** `npm i -D eslint eslint-config-next` and add `"lint": "next lint"`.

### LOW

#### L1 — Shared default-object references can be mutated in-process
`db.load()` returns seed objects by reference when the file is missing. All service paths copy before mutating, but `updateGalleryItem` mutates item fields directly (`item.title = …`). If `gallery.json` were absent, this would pollute `DEFAULT_GALLERY` in module scope until restart. Single-admin reality makes this near-theoretical.
**Fix:** `structuredClone(fallback)` in `load()`, or copy-on-return.

#### L2 — Dead code
`PencilIcon` and `EyeIcon` (2 of 30 icon exports) are unused. Tree-shaken in production; harmless clutter.
**Fix:** Remove, or leave until ESLint (M5) flags them.

#### L3 — Links inside `<summary>` toggle the message row
On `/admin/messages`, clicking the mailto link in a message's collapsed header also toggles open/closed (an `onClick` stopPropagation can't be used in a server component). Cosmetic UX quirk; keyboard behavior unaffected.
**Fix:** Move the email link out of `<summary>` into the expanded body.

#### L4 — No security headers
No CSP, `X-Frame-Options`, `X-Content-Type-Options`, or HSTS. Irrelevant on localhost, standard practice for public hosting.
**Fix:** Add `headers()` in `next.config.ts` at deployment time.

#### L5 — Non-constant-time password comparison
`src/lib/auth.ts:21` uses `===` for the password check (the session signature *does* use `timingSafeEqual`). Local-network exposure makes this academic, but the fix is one line.
**Fix:** Compare digests of both values with `timingSafeEqual`.

#### L6 — Front-end polish gaps
- Uploaded photos rendered via plain `<img>` without intrinsic `width`/`height` → potential layout shift (CLS) in the gallery grid.
- No `sitemap.xml`, `robots.txt`, or Open Graph tags (metadata titles/descriptions are dynamic and correct; admin pages correctly `noindex`).
- No skip-to-content link; lightbox has no focus trap (Escape/arrows work).

### INFORMATIONAL

#### I1 — Experimental flag warning at build
`experimental.serverActions.bodySizeLimit: "8mb"` is the correct placement for Next 15.5 but prints an "Experiments (use with caution)" notice on every build. Server Actions body limit (8 MB) comfortably exceeds the enforced 6 MB image cap — consistent by design.

#### I2 — Redundant route-segment config
`export const dynamic = "force-dynamic"` appears in the root layout *and* `(site)/layout.tsx` *and* the dashboard layout. Only the root declaration is needed; the rest are harmless duplication.

#### I3 — VCS exclusions are deliberate
`data/` and `public/uploads/*` are gitignored so live content isn't clobbered by deploys. README documents that backing up `data/` = backing up the site. Reasonable trade-off; just ensure backups actually happen.

#### I4 — Default credentials shipped
`.env.local` contains `ADMIN_PASSWORD=changeme` and a placeholder `ADMIN_SECRET`. Changing either invalidates existing sessions (secret rotation is wired into token signing — a nice property). Both must be rotated before any non-local deployment.

---

## Verified working (with evidence)

| Area | Check | Result |
|---|---|---|
| Build | `next build` | ✓ Compiled successfully; 13 routes; no type errors |
| Auth coverage | grep `requireAdmin()` | ✓ All 10 mutation actions + dashboard layout guarded; `login`/`logout` intentionally unguarded |
| Session cookie | code review | ✓ httpOnly, SameSite=Lax, Secure in prod, 7-day expiry, HMAC-signed, invalidated by secret rotation |
| Path traversal | `deleteStoredImage` review | ✓ Resolved path must stay inside `public/uploads`; non-upload images never deleted |
| Runtime guard | HTTP probe | ✓ `/admin*` → 307 to `/admin/login` without/bad cookie; 200 with valid HMAC cookie |
| i18n completeness | grep of 35 English UI phrases across `src/` | ✓ Zero matches |
| Encoding integrity | grep `[ÂÃ]`, U+FFFD | ✓ Zero mojibake after earlier UTF-8 repairs |
| Code hygiene | grep `console.log`/`debugger`/`TODO` | ✓ Clean |
| Seed data | JSON inspection | ✓ 8 Danish services ("Generelle reparationer", "fra 349 kr."), 8 gallery items across 6 Danish categories, contact inbox empty |
| Admin E2E | `site.json` forensics | ✓ Real form submission persisted correctly (see M3) |
| Toolchain | versions | Next 15.5.23 · React 19.2.8 · Node 26.7.0 · lockfile committed-ready |

## Recommended action order

1. `git add -A && git commit` (H1 — five minutes, removes the biggest risk)
2. Return/upload error states for gallery actions (H2)
3. Login rate limiting + rotate credentials if deploying (H3, I4)
4. Parse-error handling in `db.load()` (M1)
5. Honeypot on contact form (M4); magic-byte sniffing (M2)
6. Content pass to reconcile SEVI vs Summit copy (M3)
7. ESLint setup (M5), then low-priority polish as touched (L1–L6)

---

## Remediation log — 23 August 2026

| ID | Status | Fix |
|---|---|---|
| H1 | **Open** (deferred by owner) | Initial git commit still pending — do this next |
| H2 | ✅ Fixed | `addGalleryItem`/`updateGalleryItem` now return typed error/success states; gallery upload + edit forms converted to client components (`GalleryUploadForm`, `GalleryEditCard`) with inline Danish error banners and pending states. Pre-validation added for missing title/file |
| H3 | ✅ Fixed | New `src/lib/login-throttle.ts`: 5 failures per IP per 10 min → 15-min lockout, cleared on success; wired into `login()` via `x-forwarded-for`; lockout message shown in login form |
| M1 | ✅ Fixed | `db.load()` distinguishes ENOENT (seed) from parse errors — corrupt file preserved as `<name>.json.corrupt` before reseeding instead of being destroyed |
| M2 | ✅ Fixed | `saveUpload()` now sniffs magic bytes (JPEG/PNG/WebP/GIF) and ignores the client-declared MIME type entirely |
| M3 | ✅ Fixed (content) | Live `data/site.json` copy reconciled: all "Summit Håndværkerservice"/"hyrer Summit" references updated to the owner's chosen "SEVI" brand |
| M4 | ✅ Fixed | Contact form: hidden honeypot field (silently accepted-but-discarded) + render-time timestamp; submissions under 1.5 s rejected server-side |
| M5 | ✅ Fixed | ESLint 9 flat config (`eslint.config.mjs`) using native `eslint-config-next/core-web-vitals` + `/typescript`; `"lint": "eslint ."` script; zero errors/warnings after fixes it surfaced (unused var in gallery page, setState-in-effect in ContactForm, anonymous default export) |
| L1 | ✅ Fixed | `load()` returns `structuredClone(fallback)` — no shared-reference mutation |
| L2 | ✅ Fixed | Removed unused `PencilIcon`/`EyeIcon` exports |
| L3 | ✅ Fixed | Mailto link moved out of `<summary>` into expanded body ("Svar på e-mail" button remains) |
| L4 | ✅ Fixed | `next.config.ts` sets X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy on all routes (verified via response headers) |
| L5 | ✅ Fixed | Password comparison now digest-based via `timingSafeEqual` |
| L6 | ✅ Fixed | Intrinsic width/height on hero/about images; lightbox gets `role="dialog"`, `aria-modal`, focus-on-open close button; skip-to-content links on public + admin shells; `app/robots.ts` (disallows `/admin`) and `app/sitemap.xml` (5 routes) added; `metadataBase` configured |
| I1 | Accepted | `experimental.serverActions.bodySizeLimit` is correctly placed for Next 15.5; warning is cosmetic |
| I2 | ✅ Fixed | Duplicate `force-dynamic` declarations removed from both nested layouts (root retains it) |
| I3 | Documented | Backup responsibility already noted in README |
| I4 | Guidance added | `.env.example` now carries explicit pre-production instructions; actual credential rotation remains an operator task |

**Verification after remediation:** `eslint .` clean · `next build` compiles with no type errors · 9-point HTTP probe passed (headers, robots, sitemap, honeypot fields, SEVI copy, auth guard 307 without/bad cookie, dashboard 200 with valid session) · throttle algorithm unit-checked (locks at 5 failures, per-IP isolated).

## Post-audit fix — 23 August 2026

| ID | Severity | Finding | Fix |
|---|---|---|---|
| F1 | High (user-reported) | **"Gem ændringer" on `/admin/services` did nothing.** The save button sat *outside* the edit `<form>` and used `formAction` — a submit button without a form owner is ignored by browsers, so price/title/description edits were never submitted. | Button associated via standard HTML: form got `id="edit-{service.id}"`, button references it with the `form` attribute. Works with and without JS. **E2E-proven:** browser-style multipart action POST persisted `"rate": "fra 999 kr."` to `data/services.json`; test data reverted afterwards. |
| F2 | Medium (user-reported) | **Line breaks in service/gallery/CTA texts collapsed on the site.** Browsers default to `white-space: normal`, and no render site preserved newlines from admin textareas (form submissions send CRLF). | `whitespace-pre-line` added to every user-editable text render site (service cards on home + services page, gallery lightbox captions, bottom CTA). `str()` now normalizes CRLF → LF on save for consistent storage. **E2E-proven:** multiline description saved via action POST renders with raw `\n` in HTML source; test data reverted afterwards. |
| F3 | Enhancement (user-requested) | Lightbox text could overflow without scrolling, and browsing between photos relied solely on arrow buttons. | Caption area capped at `max-h-28` with `overflow-y-auto` (long texts scroll, image stays put); thumbnail strip below the caption shows a sliding window of up to 5 images (click to jump, active ring-highlighted); overlay itself scrolls on small screens; arrows/keyboard navigation unchanged. Bundle verified to ship the new markup; lint + build clean. |
| F4 | Feature rework (user-requested) | **Gallery model was 1 image per entry** — uploading a "new image" just replaced or jumped to another job. Desired: each gallery section = one completed job with text and **up to 5 images**. | Data model changed to `images: string[]` with automatic migration of existing single-image data (`loadGallery` normalizes old `image` field). Admin: new-project form takes 1–5 files; each job card shows its thumbnails with per-image ✕ delete (last image warns that the whole job goes), "Tilføj billeder" with live slot counter (max 5 enforced server-side), texts editable separately. Public: job cards show cover image + image count badge; lightbox now flips **within the job's own images** (arrows, keyboard, thumbnail strip, "2 / 5" counter) while title/description stay fixed. **E2E-proven** (11-point action-POST suite): create with 2 → add 3 → 6th rejected → remove 1 → public render → delete; orphaned uploads cleaned; owner's live data restored untouched. |

