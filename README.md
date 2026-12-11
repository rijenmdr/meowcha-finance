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

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
