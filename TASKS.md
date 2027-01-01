# Tasks

## 1. Partial order + linked request — in progress

An order whose items are partly in stock becomes an order (stocked items) plus a
linked request (the shortfall, made to order). Converting the request merges its
items into the parent order.

### Decisions

**Data model**
- `orders.parent_order_id` (nullable FK → `orders`). Only a `requested` order can
  have one, and only a `processing` order can be a parent. Linking happens only on
  create, and a request is never unlinked (delete and recreate instead).
- A parent can have several open linked requests.
- `order_items` unique becomes `(order_id, variant_id, stock_tracked)`, so a merged
  made-to-order line sits next to the stocked line for the same variant.
- `order_items.from_request_number` + `order_items.requested_date` record where a
  merged line came from.
- `save_order` keeps `stock_tracked` per item (it used one `bool_and` for the whole order).
- A linked request stores `delivery_charge = 0`.
- Combined advance: the parent editor's one advance field is capped at the parent's
  items + its open linked requests' items + delivery charge, minus later payments.
  `save_order` re-splits it on every save (`split_order_advance`). The parent is
  filled up to its own total first, then each open linked request in creation
  order, as its own `is_advance` payment ("Advance for ORD-0013 (with ORD-0012)").
  The share copies the parent advance's date, category and channel. A share of 0
  deletes that advance. Record payment stays capped at the parent's own total. The
  picker form shows the combined advance and the request's share, read-only. A
  share edited on the Transactions page is overwritten by the next parent save.

**Ways in**
1. Single form: the order editor shows each line's stock. A quantity over stock
   moves the shortfall into a "To make" section automatically. One RPC saves the
   order (with the advance) and its linked request atomically. Works in new and
   edit mode for `processing` orders.
2. Request form with a "Parent order" picker: a shadcn combobox (popover + command)
   searching `processing` orders on the server (number / customer, paged). Picking
   one fills customer, dates, delivery fields (charge shown, stored as 0) and the
   advance, all disabled. Only the products can be edited.

**Lifecycle**
- While a parent has an open linked request, every status step on it is blocked
  ("Waiting on request ORD-xxxx"). Unblock by merging or deleting the request.
- Merge: a one-click "Merge into ORD-xxxx" row action with a confirm prompt →
  `merge_request(p_request_id)` moves the items (untracked, badged "Made to order")
  and deletes the request.
- Deleting a linked request touches no stock. Its advance share stays as unlinked income.
- Cancelling a parent cancels its open linked requests (the confirm prompt lists them).
- The parent's items and details stay editable while linked.
- Tables: the Requests tab gets a Parent order column; parent rows on the Orders tab
  get an "N pending request" badge.

### Steps
- [x] Migration `020_linked_requests.sql` + `schema.sql`: column, constraints, triggers,
      `save_order`, `merge_request`, `cancel_order` cascade, `list_orders`, `search_parent_orders`
- [x] Models, validators, actions, queries
- [x] Combobox primitive: `popover` added, `command` written by hand
- [ ] Install `cmdk` (blocked: npm registry login fails with E401)
- [x] Order editor: stock-aware split + parent-order picker
- [x] Tables: parent column, pending badge, merge action, blocked status steps
- [x] `npm run lint`, `tsc` (clean apart from the missing `cmdk`)
- [x] Combined advance across the order and its linked requests (`split_order_advance`)
- [ ] `npm run build` once `cmdk` is installed
- [ ] Run migration 020 on the database and test by hand: split order, picker,
      merge, blocked status step, cancel/delete parent, combined advance (new,
      edit with the parent's items lowered, picker-made request, merge)

## 2. Product image gallery — planned (design agreed, no code yet)

A folder-based image gallery backed by Supabase Storage, with reusable
client-side image compression and a picker in the product editor. Images are a
shared library that products reference (many-to-many).

### Decisions

**Gallery ↔ product relationship**
- One shared gallery; the same image can be attached to any number of products.
- Images are product-level only. Variants stay options + price + stock; no
  per-variant images in v1.
- A product has at most **5 images**, ordered. Position 1 is the cover.
- Product and gallery lifecycles are independent: deleting a product removes its
  `product_images` rows only; removing an image from a product only unlinks it.

**Storage and serving**
- Private Supabase Storage bucket, no public access, no storage policies; service
  role key only on the server. (Bucket must be created manually in Supabase;
  suggested name `product-images`.)
- DB stores only a provider-neutral relative object key (e.g.
  `Journals/<imageId>.webp`). Never store a full URL or signed URL in the DB.
- A small server-only storage adapter (`upload`, `read`, `move`, `delete`)
  selected by env var is the only code that talks to the storage provider.
  Env: `STORAGE_PROVIDER=supabase`, `SUPABASE_STORAGE_BUCKET=product-images`
  (reuse existing `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`). Swapping
  providers later = new adapter + copying objects; no DB or component changes.
- Browser only loads images through an authenticated, cacheable route
  `GET /api/images/[id]` that checks the session and streams bytes through the
  adapter. No public/signed URLs handed to the browser.
- Storage path mirrors the folder structure: `<folder name>/<image id>.webp`.
  Folder names are validated as safe single path segments. Renaming a folder
  moves its objects to the new prefix. Storage keys are generated server-side
  (new image UUID); client filenames never become keys.

**Folders**
- One flat level of folders (no subfolders), created from the gallery UI.
- Folder names are unique case-insensitively.
- Create, rename, delete supported. No moving images between folders in v1.
- Deleting an empty folder just deletes it.
- Deleting a folder with only unused images asks for confirmation, then deletes
  the folder, its image rows and storage objects.
- Deleting a folder containing **any** image attached to a product is blocked
  and lists the products using those images.
- Deleting an image attached to any product is blocked with an alert listing
  the products where it is used. Unused images delete immediately (row +
  storage object).

**Compression (client-side before upload, only compressed file stored)**
- Accept anything the browser can decode as a raster image (JPEG, PNG, WebP,
  AVIF). Reject SVG, GIF and files over 20 MB before processing. HEIC only works
  where the browser/OS decodes it (phone pickers usually convert to JPEG).
- Downscale longest side to 1600 px, encode WebP quality ~0.8, lower quality if
  needed to stay around ≤400 KB, preserve alpha, strip EXIF.
- Upload batches: up to 10 files per batch, multiple select, drag-and-drop, and
  camera on mobile. Per-file error reporting; one failed file doesn't abort the
  rest.

**Upload destinations and product editor semantics**
- Uploads always go into an explicitly chosen folder: on the Gallery page, the
  currently open folder; from the product editor's upload dialog, a folder
  selector (preselecting the folder open in the picker) with inline "New
  folder". No hidden default/uncategorized folder.
- Product editor picker: reusable folder-browsing dialog showing folder
  thumbnail/name/count; browse into a folder, multi-select up to remaining slots
  (max 5), confirm. Built from shadcn primitives and reusable.
- Product editor shows chosen images as an ordered strip with Make cover, move
  left/right, remove.
- Picking/unpicking/reordering is local form state and saves only with **Save
  product**, atomically with the product and variants. Uploading inside the
  editor writes to the gallery immediately and auto-selects the new image; if
  the edit is cancelled, the upload stays in the gallery while product
  attachments stay unchanged.

**Gallery page and visibility**
- New route `/gallery`, linked in the sidebar under Inventory. Header add action
  opens the folder create dialog.
- Gallery root: folder cards with name, image count and first image as cover.
  Open a folder → image grid with upload (multi-file/drop/camera) and delete.
- Products table shows the product's cover thumbnail (position 1). Order picker,
  invoices, order views and printouts stay text-only.
- No captions/alt text, image rename, tags, search, bulk actions, or moving
  images between folders in v1.

### Data model (migration `036` + `schema.sql`)

- `gallery_folders`: `id`, `name` (unique case-insensitive, safe single path
  segment), `created_at`. RLS enabled, no policies.
- `gallery_images`: `id`, `folder_id` FK → `gallery_folders`, `storage_key`,
  `mime_type`, `width`, `height`, `byte_size`, `created_at`. RLS enabled, no
  policies.
- `product_images`: `product_id` FK → `products` (on delete cascade), `image_id`
  FK → `gallery_images`, `position` (1–5). Unique `(product_id, position)` and
  `(product_id, image_id)`, check position range. RLS enabled, no policies.
- Extend `save_product(p_product, p_variants, p_image_ids text[])` to replace
  `product_images` atomically inside the same transaction (keep existing grants:
  revoke from public/anon/authenticated, grant to `service_role`).
- Extend `product_summary(p_category_id)` rows with `cover_image_id` (image at
  position 1).
- Usage checks (image → product names, folder → any used images + product
  names) in SQL per the repo rule (aggregation in SQL).

### Steps

- [x] Add `supabase/migrations/036_product_image_gallery.sql` + matching
      `supabase/schema.sql` changes: tables, constraints, RLS, updated
      `save_product`, updated `product_summary`, usage lookup functions with
      proper grants
- [ ] Create the private Supabase Storage bucket and document the new env vars
      (`STORAGE_PROVIDER`, `SUPABASE_STORAGE_BUCKET`) in `AGENTS.md` /
      `.env.local` as appropriate (env vars documented; bucket still to create)
- [x] Storage adapter in `src/lib/storage/` (server-only interface, Supabase
      implementation, env-selected factory)
- [x] Authenticated image route
      `src/app/(api)/api/images/[id]/route.ts` (session check, streams through
      adapter, sensible content-type/cache headers)
- [x] Models: add `src/models/gallery.ts`; update `src/models/product.ts` for
      ordered `imageIds` and editor image data
- [x] Validators: add `src/lib/validators/gallery.ts` (folder names, upload
      metadata, ids, max 5 unique image ids); update `parseProduct` to validate
      `imageIds`
- [x] Queries: add `src/lib/queries/gallery.ts` (folders with count/cover,
      folder images, usage/product names, image lookup for route); update
      `getProduct` (ordered images) and `getProductsPage` (cover thumbnail);
      `saveProductAction` passes ordered `p_image_ids` to `save_product`
- [x] Actions: add `src/lib/actions/gallery.ts` —
      `createFolderAction`, `renameFolderAction`, `deleteFolderAction`,
      `uploadGalleryImagesAction` (FormData, up to 10 compressed WebP files,
      per-file results, storage cleanup on DB failure), `deleteImageAction`
      (block in-use with product names, delete row + object when unused). All
      must call `requireSession()`, validate input, throw on Supabase error and
      call `refresh()`. Check the bundled Next 16 docs before configuring the
      server-action body limit for up to 10 × ~400 KB uploads
- [x] Client compression util in `src/lib/utils/compress-image.ts` (canvas/
      `createImageBitmap` → WebP ≤1600 px, q≈0.8, ≤~400 KB, alpha kept, EXIF
      stripped, reject SVG/GIF/>20 MB) and stateful upload hook
- [x] Hooks/mutations: `src/hooks/mutations/use-gallery-mutations.ts` (folder
      create/rename/delete, batch upload with per-file errors, delete image)
- [x] Reusable shadcn-primitive shared components: gallery image thumbnail
      (served from `/api/images/[id]`), image grid, folder card, upload
      control (picker + drop + camera), gallery picker dialog (folder browsing,
      multi-select with max, upload into chosen folder with inline new folder),
      ordered product image strip (Make cover, move left/right, remove). Follow
      brand tokens/classes and existing conventions; keep files small
- [x] Gallery page: `src/app/(dashboard)/gallery/page.tsx` + container/pieces;
      add to `constants/navigation.ts` (Inventory), `constants/page-header.ts`
      (`PAGE_TITLES`, add action "Add folder" via dialog), and a folder dialog
      (reuse `DialogHost` / `DialogKind` pattern or inline where stacking is
      needed)
- [x] Product editor integration: image strip + "Add from gallery" picker,
      `use-product-form` image ids state, save via `saveProductAction`
- [x] Products table cover thumbnail
- [x] `npm run lint` and `npm run build`
- [ ] Run migration 036 on the database and test by hand: folder
      create/rename/delete, upload batches (compression, per-file errors),
      image delete blocked in use / allowed unused, folder delete rules, product
      editor pick/upload/reorder/cover/remove/save/cancel, usage alerts, cover
      thumbnail on Products, image route requires session

## 3. Notifications (in-app + Web Push) — implemented, awaiting deployment and device verification

In-app notification feed plus Web Push to subscribed devices for customer, order
and Pathao events. Full design was grilled and agreed; implement exactly as
specified below.

### Decisions

**Audience and channels**
- Single admin only. No customer-facing notifications.
- In-app feed is always recorded (the history; nothing mutes it): unread badge,
  live toasts, notifications page.
- Device notifications are real Web Push delivered by a service worker even when
  the app is closed, on Android, desktop and iPhone (installed PWA, iOS 16.4+).

**Events**
- New customer created (insert only, not edits).
- New order created, including requests (insert only).
- Order status changed (every transition, including cancellation and request
  conversion; manual and Pathao paths).
- Pathao delivery updates: booked/created, assigned, picked up, in transit, out
  for delivery, delivered, partial delivery, returned, cancelled.
- Pathao booking failures.
- Not notified: ordinary edits, payment edits, deletes, invoice paid, social
  inbox messages.

**Dedupe and scope**
- One real-world change = one notification. A Pathao event that also moves the
  order status emits one combined notification labelled Pathao.
- No-op Pathao syncs/webhook duplicates emit nothing.
- Auto-created linked requests and linked requests auto-cancelled by their
  parent emit nothing.
- No backfill of past customers/orders.

**Self-action suppression**
- Every event is logged in the feed and updates the badge.
- An action performed in the current tab produces no live toast and no device
  push to the device that acted; other devices/sessions still push. Pathao
  webhooks/background updates always push.
- Mechanism: device id cookie + `origin_device_id` stamped on notifications
  created during the request; push dispatcher skips that device's subscription;
  poll returns `fromThisDevice` so the client suppresses the toast.

**Messages (rendered in one shared TS helper using `fmtMoney`)**
- New customer: `New customer — {name}`
- New order: `New order ORD-0012 — {customer} · Rs 1,500` (total)
- Order status: `ORD-0012 is now Ready for delivery`
- Pathao update: `Pathao: ORD-0012 is Out for delivery` (include collected amount
  for delivered/partial)
- Pathao failure: `Pathao booking failed for ORD-0012 — {reason}`

**Click and grouping**
- Order events open `/orders/{id}`; new customer opens `/customers`; clicking
  marks the notification read.
- Device notification click reuses/focuses an open window or opens the target
  with `?notification=<id>`, which the app consumes to mark read and strips from
  the URL.
- OS grouping: repeated status/Pathao updates for the same order replace the
  previous OS notification (`tag` per order); in-app history keeps every event.

**UI**
- Bell in the top navbar on desktop and mobile: unread count badge, recent
  notifications dropdown, "View all" → `/notifications`.
- `/notifications`: All/Unread tabs, date grouping, unread styling, Mark all as
  read, newest first, paginated, click opens target + marks read. No delete, no
  per-row mark-unread. History kept indefinitely, even after linked order/
  customer is deleted.
- `/settings` (new route, reachable from account dropdown, sidebar Manage, and
  mobile More sheet): Notifications section with master push switch, five
  category push toggles (New customers, New orders, Order status updates, Pathao
  delivery updates, Pathao booking failures — all ON by default), this-device
  enable/disable button (explicit, triggers browser permission prompt, no auto
  prompt), subscribed device list with remove, passive reminder when this device
  is not subscribed. Preferences are account-wide and filter push only.
- Live updates: poll ~20s while the tab is visible, on focus, and after own
  actions. No streaming connection. Toast only for non-self events discovered by
  polling.

**Infra and scope**
- Add `web-push` (+ types). Env: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (default `mailto:$ADMIN_EMAIL`).
  Generate with `npx web-push generate-vapid-keys`; never commit keys.
- HTTPS + Next serverless-compatible; push dispatched via Next `after()` right
  after each write/webhook.
- Best-effort push: failures logged, no retry queue/cron; 404/410 subscriptions
  auto-removed. In-app rows are written transactionally in Postgres.
- Separate activity/audit log is out of scope.
- User applies migration and env vars in production; verification via lint,
  build and a manual device checklist (no test framework).

### Data model (migration `037_notifications.sql` + `schema.sql`)

- `notifications`: `id`, `kind` check in
  `customer_created | order_created | order_status | pathao_delivery |
  pathao_booking_failed`, `payload` jsonb (order/customer names, order number,
  ids, statuses, totals, collected amount, Pathao error), `read_at`,
  `origin_device_id`, `push_dispatched_at`, `created_at`. Indexes for
  unread count and newest-first paging.
- `push_subscriptions`: `endpoint` pk, `p256dh`, `auth`, `label` (browser/device
  label), `device_id`, `created_at`, `last_seen_at`.
- `notification_preferences`: single `'admin'` row with `push_enabled` and one
  boolean per category, `updated_at`.
- All tables RLS enabled with no policies; functions revoked from
  public/anon/authenticated and granted to `service_role`.
- Triggers:
  - `customers` after insert → `customer_created`.
  - `orders` after insert → `order_created`.
  - `orders` after update → one notification per real change: changed
    `pathao_delivery_status` / booking created → `pathao_delivery` (combined with
    any order-status change); booking failure → `pathao_booking_failed`; else
    changed `order_status` → `order_status`. Only fire on `is distinct from`.
  - Transaction-local suppression flag set in `save_order` (auto linked request
    insert) and `cancel_order` (auto-cancelled linked requests).
  - Claim function for pending pushes (mark `push_dispatched_at`, return rows)
    so concurrent requests can't double-send.

### Steps

- [x] Install `web-push` and `@types/web-push`
- [x] Add `supabase/migrations/037_notifications.sql` and matching
      `supabase/schema.sql`: tables, constraints, RLS, indexes, triggers,
      `save_order` / `cancel_order` suppression updates, claim function with
      grants. Re-read existing `save_order` / `cancel_order` definitions in
      `schema.sql` first
- [x] Models/enums/constants: `models/notification.ts`,
      `enums/notification-kind.ts`, `constants/notification.ts` (kind labels,
      preference category metadata, poll interval, OS tag helper)
- [x] Shared helper `lib/helpers/notification-message.ts`: pure function turning
      kind + payload into title, body, link, OS tag and push-preference category
      using `fmtMoney` and existing order/Pathao status label constants
- [x] Queries `lib/queries/notification.ts`: unread count, recent feed, paged
      All/Unread list, preferences + devices (server-only, SQL aggregation/paging
      where appropriate)
- [x] Validators `lib/validators/notification.ts` and actions
      `lib/actions/notification.ts`: `markNotificationReadAction`,
      `markAllNotificationsReadAction`, `getNotificationFeedAction` (poll; include
      `fromThisDevice`), `saveNotificationPreferencesAction`,
      `savePushSubscriptionAction` (validate endpoint https URL + keys),
      `removePushSubscriptionAction`; all call `requireSession()` and validate
- [x] Server push dispatcher `lib/notifications/push.ts` (server-only): claim
      pending notifications, filter by preferences, build payload, skip acting
      device subscription, send with `web-push`, prune 404/410, log failures;
      device-id cookie helper
- [x] Wire dispatch via `after()` and stamp origin device id from: customer save,
      order save, status step, cancel, Pathao retry/link/sync, and
      `/api/pathao/webhook` route (no device id). Cover booking success/failure
      from order actions without duplicates
- [x] Update `public/sw.js` (bump cache version): `push` → `showNotification`
      (icon/badge/tag/data), `notificationclick` → focus existing client or open
      URL with `?notification=<id>`; keep private data out of caches
- [x] Service worker push subscription flow client-side: register subscription
      with VAPID public key, save/unsubscribe via actions, store device id
      cookie used for self-suppression
- [x] Notification UI: `hooks/use-notification-feed.ts` (20s visible poll,
      focus refresh, toast for non-self, badge state), bell component in
      `TopNav` with recent dropdown, dashboard layout initial unread count
- [x] `/notifications` route + container + client list (All/Unread tabs, date
      groups, mark all read, pagination, click open + mark read)
- [x] `/settings` route + container + notifications section (master toggle,
      category toggles, this-device enable/disable, device list with remove,
      unsubscribed reminder)
- [x] Navigation/constants: add Settings (`/settings`) to `constants/navigation.ts`,
      account dropdown, and mobile More sheet; add `/notifications` link via bell
      dropdown; update `constants/page-header.ts` titles; confirm layout/proxy
      gating
- [x] Follow `tailwind-css` / `react-architecture` / `shadcn` skills; use theme
      tokens and existing primitives; keep components under soft limits
- [x] README: VAPID generation, env vars, migration 037, HTTPS/iPhone
      "Add to Home Screen" note
- [x] `npm run lint` and `npm run build`
- [ ] User deployment: run `037_notifications.sql` in Supabase SQL editor; add
      VAPID env vars in production
- [ ] Manual verification checklist (production build over HTTPS/localhost):
      enable push on desktop + phone PWA; create customer; create order; move
      status manually; Pathao webhook update; Pathao sync no-op emits nothing;
      Pathao status update emits one combined notification; Pathao booking
      failure; self-action suppresses toast + push but updates feed/badge; other
      device receives push; click notification opens record + marks read; bell
      dropdown + `/notifications` All/Unread + mark all read; category toggle
      mutes push only; remove device stops push; deleted order still keeps
      history
