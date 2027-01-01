This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

To create the admin Supabase Auth user, set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, then run `npm run seed:admin`.

## Social integration

The Social page connects one Facebook Page and its linked Instagram professional account through Meta Login. Run `supabase/migrations/023_social_inbox.sql` in the Supabase SQL editor before opening the dashboard.

Set these server-only variables in `.env.local`:

```env
META_APP_ID=
META_APP_SECRET=
META_REDIRECT_URI=https://your-domain.example/api/social/meta/callback
META_WEBHOOK_VERIFY_TOKEN=
SOCIAL_TOKEN_ENCRYPTION_KEY=
CRON_SECRET=
META_GRAPH_API_VERSION=v27.0
PRIVACY_CONTACT_EMAIL=
```

Generate `SOCIAL_TOKEN_ENCRYPTION_KEY` as a base64-encoded 32-byte random value with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Keep Meta credentials, the encryption key, and the cron secret on the server. Do not add `NEXT_PUBLIC_` prefixes.

In Meta for Developers, configure the exact OAuth redirect URI above, enable the Facebook Login and Messenger/Webhooks products, request the permissions named in `src/lib/social/meta.ts`, and configure Page message webhooks to `https://your-domain.example/api/social/meta/webhook` for `messages`, `messaging_postbacks`, and `messaging_seen`. The Instagram professional account must be linked to the selected Page. Production use requires the Meta app permissions and review status applicable to the business.

The inbox imports up to 25 recent conversations per platform and up to 20 recent messages per conversation. New messages arrive through signed Meta webhooks. Replies are human-written text and are blocked outside the standard 24-hour window. Disconnecting deletes message content and conversations but keeps daily aggregate analytics.

Schedule a `GET https://your-domain.example/api/social/meta/sync/inbox` request every 5 minutes with `Authorization: Bearer $CRON_SECRET` as a webhook fallback. It checks up to 10 recent conversations per platform and preserves unread state. Schedule a daily `GET https://your-domain.example/api/social/meta/sync` request with the same header to collect eligible follower, reach/view, impression, engagement, and top-post metrics. The dashboard also has a manual analytics refresh. Meta may omit metrics based on account size, permissions, or platform availability.

## Pathao courier

Orders whose delivery provider is Pathao are booked automatically when they become `ready_for_delivery`. Run `supabase/migrations/026_pathao_booking.sql`, `supabase/migrations/027_product_default_weight.sql`, `supabase/migrations/028_order_recipient_area.sql`, `supabase/migrations/029_product_weight_backfill.sql`, `supabase/migrations/030_order_item_weight.sql` and `supabase/migrations/031_pathao_webhook.sql` in the Supabase SQL editor before using the integration.

Set these server-only variables in `.env.local`:

```env
PATHAO_API_URL=https://courier-api-sandbox.pathao.com
PATHAO_STORE_ID=
PATHAO_REFRESH_TOKEN=
PATHAO_DEFAULT_ITEM_WEIGHT=0.5
PATHAO_WEBHOOK_SECRET=
```

`PATHAO_API_URL` is the sandbox host for testing; switch it to the production host when live. `PATHAO_REFRESH_TOKEN` is the single-use refresh token issued when you create or regenerate the API key in the Pathao merchant panel. It only seeds the token chain: each refresh rotates the refresh token, and the latest access and refresh tokens are stored encrypted in `pathao_tokens` using `SOCIAL_TOKEN_ENCRYPTION_KEY` (see the Social integration section). Updating `PATHAO_REFRESH_TOKEN` in the environment starts a new chain. `PATHAO_DEFAULT_ITEM_WEIGHT` is the per-unit fallback for custom order lines.

Set the Pathao webhook URL to `https://your-domain.example/api/pathao/webhook` and set `PATHAO_WEBHOOK_SECRET` to the secret configured for that webhook. Pathao sends the secret in `X-PATHAO-Signature`, and the endpoint replies with the merchant integration secret header Pathao expects. Delivery events update the order's Pathao delivery status and progress orders to `out_for_delivery` and `delivered`; delivered and partial-delivery events record `collected_amount` as one idempotent COD income payment linked to the order (capped at the balance due, using the `Order Sales` category and a `Pathao` income channel when one exists). `order.paid` stores the Pathao invoice id and paid time without adding revenue.

An order with the Pathao delivery provider and no consignment ID can be linked to an existing Pathao parcel from the Orders table or the order editor with its consignment ID; this records the link without creating a new parcel and fetches the parcel's current Pathao status. Linked orders also have a Sync button that pulls the latest Pathao status again, which recovers from missed webhooks.

## Notifications and Web Push

In-app notifications are recorded in Postgres for new customers, new orders, order status changes, Pathao delivery updates and Pathao booking failures. They appear in the top-bar bell and on `/notifications`. Browser/device push is optional and configured from `/settings`.

Run `supabase/migrations/037_notifications.sql` in the Supabase SQL editor before using notifications.

Generate a VAPID key pair once and set these variables in `.env.local` (and in production):

```bash
npx web-push generate-vapid-keys
```

```env
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:you@example.com
```

`NEXT_PUBLIC_VAPID_PUBLIC_KEY` is exposed to the browser and must be set at build time. Keep `VAPID_PRIVATE_KEY` server-only and never commit either key. `VAPID_SUBJECT` is optional and defaults to `mailto:$ADMIN_EMAIL` when unset. Without the keys the in-app feed still works; push dispatch logs a configuration error and skips sending.

Web Push requires HTTPS (localhost works for local testing). On iPhone and iPad, Safari only supports Web Push for the installed app (iOS 16.4+): open the dashboard in Safari, choose Share → Add to Home Screen, open it from the Home Screen, then enable push for this device from `/settings`. Each subscribed browser or installed app is listed there and can be removed individually.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
