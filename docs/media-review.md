# Private Media and Review: First Release

## Current Documentation Snapshot: 2026-12-04

This is a code-delivery record, not a deployment or runtime-validation record. The dated first-release sections below describe earlier stages; this snapshot supersedes their pin movement, sharing, monthly archive placement and individual deletion descriptions.

- MediaKit supports private resumable TUS uploads: images up to 20 MiB and MP4/WebM videos up to 300 MiB. Cards provide image thumbnails or metadata-only video previews, version history and an internal review popup without generating a public token.
- Image annotation coordinates are normalized; video feedback retains timestamps with optional coordinates. Pins can be dragged, and hover/focus connects the pin to its comment. Replies and pending/resolved state remain associated with the version.
- Revocable public links can expose a single piece or the entity's collection of pieces, including future pieces/versions, without exposing the rest of the task. Anyone holding the link can access it. Guest aliases and DiceBear avatar seeds persist in the browser; these identities remain explicitly unverified, unlike authenticated internal authors.
- Review comments feed the outer task activity with a Ver action targeting the version and annotation. Migration 00091 adds media references and guest attribution to activity.
- Individual permanent deletion now removes the version, replies, pins and associated activity; the last version also removes its piece card. Active or confirmed backups protect their versions. This differs from the separate confirmed-backup archive workflow, which retains review history. Already issued signed file URLs can remain valid for 15 minutes. Migration 00092 repairs SQL argument/column ambiguities in the deletion functions.
- Monthly ZIP controls are staff-only in the general Redes month view, not individual ideas or client views. Task backup appears when closure requires it and checks pending uploads plus confirmed task-snapshot coverage. ZIP jobs need the persistent worker. All ZIP parts must be uploaded to Drive manually and confirmed by a person; the application does not verify remote Drive contents.

Activation remains pending: apply 00089_media_upload_policies.sql, 00090_media_collection_links.sql, 00091_media_activity_and_permanent_deletion.sql and 00092_media_deletion_ambiguity_fix.sql in order, with 00086 through 00088 as prerequisites. Application of any migration is not asserted here. Configure Storage limits and the worker as described below before operational use.

The application development report includes two curated source-code entries dated 2026-12-04 with deployed=false. The roadmap uses persisted tables, not a code fallback: apply 00093_media_review_roadmap.sql after 00083 to expose the initiative to existing installations. Its status is en_curso because activation and runtime review remain pending. The insert is idempotent by stable ID and does not overwrite votes, comments or later status decisions.

No live database mutation, worker execution, tests, build, lint, check commands, commit, push or deployment were performed for this documentation update. Before marking the initiative complete, review uploads/resumption, internal/public access, annotation coordinates and video times, revocation, activity navigation, protected deletion and backup/task closure in a non-production environment.

## Activation

1. Apply `supabase/migrations/00086_media_review.sql` in the Supabase SQL Editor. This creates new tables and two private buckets. No existing attachment links are migrated or removed.
2. Set the existing Supabase URL, anon key and service-role environment variables. Configure the project's global Storage file size limit to at least 450 MiB (and a Supabase plan permitting that limit). The originals bucket permits 300 MiB; archives permit 450 MiB.
3. Run `npm run media:worker` on a persistent Node 22+ host with `.env.local`, outbound Supabase access and at least 1 GiB free temporary disk. Keep the service role secret. Next/Vercel does not run this worker. Queued jobs remain queued until it runs.

Dependencies `tus-js-client` and `archiver` were installed; no build, test, lint, type check, browser check, database mutation or worker execution was performed during implementation.

## Upload and Review

- Task and internal social/ADS idea modals have an independent Images and Videos section; existing Material, Drive folders, attachments and activity are preserved.
- Staff with client access upload JPEG/PNG/WebP/GIF (20 MiB) and MP4/WebM (300 MiB). Clients review rather than upload. No transcoding or codec guarantee is provided.
- The browser sends 6 MiB TUS chunks directly to private Supabase Storage using a scoped signed upload token. Next only reserves/finalizes metadata. A retry in the open modal renews the token and resumes the previous TUS upload. Credentials are not persisted by the application; the TUS library stores an upload URL/fingerprint. Closing the modal pauses the upload; this first release does not restore its pending reservation after a full reload.
- Finalization checks Storage's actual byte count and MIME metadata against the reservation. This is not malware scanning or binary format validation. Failed/abandoned uploads are not automatically removed.
- A new version always uses a unique path and does not overwrite previous bytes or comments. Staff create/revoke per-piece bearer review links. Anyone possessing a review link can view all finalized versions of that piece and add comments/replies under a name explicitly labelled as an unverified guest. Protect these links like shared documents. Public endpoints use the existing proxy IP rate limiter; it is per-process, not a distributed anti-abuse service.
- `/r/[token]` supports image points, video timestamps with optional points, replies and pending/resolved state. To move a pin, select Move Pin and click its new position. Moving/resolving requires an authenticated comment author or authorized staff; guests can comment/reply but cannot impersonate ownership for edits. Guests cannot change or delete another guest's feedback.
- Signed downloads last 15 minutes and refresh while the review remains open. Revocation immediately denies new API requests; already issued signed URLs remain valid until expiry. Already downloaded files cannot be revoked. The review page is noindex and sends a no-referrer policy.
- This release uses its own explicit review URL; it does not infer access from calendar tokens or inject files into existing public calendar/task landings. Staff distribute the review URL separately.

## Monthly Archive

- Staff open Monthly Close inside the media section of any entity belonging to the client. The scope is the **whole client** (tasks, social and ADS), not only that entity.
- Month membership uses the upload's `finalized_at` UTC month, not a task deadline or publication date. Only closed months can be requested. Late/new versions never enter an existing snapshot.
- A database manifest snapshots every ready original in the month using paginated queries. A worker atomically claims a queued job; multiple workers do not claim the same job.
- ZIP parts contain at most 400 MiB of original payload (one original is never split), with stored/no-recompression ZIP64 entries. Each part has its own UTF-8 `index.csv`. Paths are organized by client/date/entity/title/piece/version. Streaming downloads write a temporary ZIP on worker disk, then stream that ZIP directly to Storage. No 300 MiB body is proxied through Next or accumulated in browser/worker memory.
- Ready ZIP parts can be downloaded by staff. They must upload **all** parts to Drive manually, verify their contents and accessibility, and confirm a Drive URL. The app records the actor and timestamp; it cannot verify a remote Drive backup and never claims it has.
- Original deletion is a separate admin-only action requiring `ELIMINAR YYYY-MM`, a ready archive and confirmed backup. This explicit action queues deletion for the worker, avoiding Next request timeouts. Only manifest paths are removed. Review records are retained and indicate an archived original. ZIP files themselves are not automatically deleted. No automatic retention deletion exists.
- Partial deletion returns the job to ready; the same admin confirmation can retry and skip originals already marked archived. A hard process termination during deletion leaves `deleting`; operations must inspect the manifest and Storage before restoring `ready` for a retry. Do not create an automatic recovery that bypasses backup confirmation.
- Failed archive jobs permit a new request. Partial ZIP objects remain private for manual operational cleanup. A worker killed while processing leaves `processing`; an operator must inspect logs and mark that job `failed` before submitting a new snapshot. Do not requeue a partially uploaded job into the same immutable ZIP paths.

## Deliberate Boundaries

No live database changes or deployment were performed. No automated checks were run per the standing instruction. Before production use, an operator still needs to validate signed TUS uploads against the configured Supabase plan, browser video codecs, guest/authenticated access, archive generation and explicit deletion in a non-production environment. No generated thumbnails, video processing, automatic Drive upload, guest edit tokens, full-page-reload upload restoration or embedded calendar review controls are included in this first release.
# Monthly ZIP And Task Closure

Apply migration `00087_task_media_backup.sql` after `00086` before using this workflow. Run the updated persistent `scripts/media-worker.mjs` for both monthly and task ZIP jobs.

The monthly archive control is staff-only and appears only in the general Redes month view, never inside individual ideas or client views. Monthly scope is authorized against the client. Task scope is separately authorized against the task and captures an immutable manifest of its ready originals across all months. Monthly archives cannot satisfy task closure.

Drive upload is manual: download every ZIP, upload it to Google Drive, paste the HTTPS Drive link and explicitly attest that the full backup was checked. The application records the actor and time; it does not upload to Drive or verify remote contents. Confirmation does not close a task or delete originals. Deletion remains a separate explicit administrator action.

Closing an open task checks pending uploads and confirmed task snapshot coverage before asking for the effort form. Skipping leaves the task open and persists a staff-only reminder in the internal client profile. New ready versions invalidate previous coverage. Tasks without hosted originals need no ZIP; pending reservations must first finish or be canceled. Legacy closed tasks do not need a retroactive backup for unrelated edits.

## MediaKit And Internal Review

- Apply `00088_media_version_deletion.sql` after `00087` before deploying these changes. This migration has only been written, not applied.
- MediaKit cards show the latest ready image or a metadata-only video preview. Clicking a card opens the existing review workspace inside a dialog. The private `/api/media/review` transport verifies the session, entity/client access and piece membership on every read and write. It never creates or requires a public review token. Public links retain their separate token gate.
- Both transports share annotation validation and server-attributed authenticated authors. Drag the add-point control onto the media, click an image, or drag your existing pin; video comments retain their timestamp. Authors and authorized staff can move or resolve annotations. Guests cannot gain those rights through the internal route.
- Staff can drop one file at a time or use the upload picker. Local image previews are explicitly pending and their object URLs are released when replaced, completed, canceled or unmounted. Existing TUS reservations, retry and cancellation remain in place.
- Staff can explicitly delete individual ready originals with confirmation, retaining version metadata and comments. A `deleted` tombstone prevents new signed URLs before Storage removal. Storage errors are reported and a retry remains available until removal is recorded. Deleted originals are distinct from Drive-archived originals. Existing signed downloads may remain cached for up to 15 minutes.
- Versions referenced by an active archive cannot be individually deleted; use the archive's separate confirmed-backup deletion workflow. Failed snapshots do not lock an original forever. The worker still requires every snapshot original to be ready before preparing its ZIP.
- Task backups are no longer mounted in routine task media views. They appear only in the shared close-attempt dialog when the server requires backup, including Kanban closure attempts. The existing effort form and manual Drive confirmation are unchanged.
- No tests, builds, lint, check commands, browser verification, worker execution, database mutations, commits or deployment were performed for this update.
