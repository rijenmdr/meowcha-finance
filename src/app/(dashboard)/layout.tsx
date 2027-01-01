import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { LookupsProvider } from "@/components/shared/lookups-provider";
import { getLookups } from "@/lib/queries/lookups";
import { requireSupabaseUser } from "@/lib/supabase/auth";
import { Sidebar } from "@/components/shared/layout/sidebar";
import { Header } from "@/components/shared/layout/header";
import { TopNav } from "@/components/shared/layout/top-nav";
import { DialogHost } from "@/components/shared/dialogs/dialog-host";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DashboardSkeleton } from "@/components/shared/layout/dashboard-skeleton";
import { ContentFrame } from "@/components/shared/layout/content-frame";
import { LegalLinks } from "@/components/shared/legal-links";
import { getSocialUnreadCount, hasSocialConnection } from "@/lib/queries/social";
import { getNotificationFeed } from "@/lib/queries/notification";
import { getDeviceId } from "@/lib/supabase/device";
import { BottomNav } from "@/components/shared/layout/bottom-nav";
import { SocialRefresh } from "@/components/shared/social-refresh";
import { Toaster } from "@/components/ui/sonner";

export const dynamic = "force-dynamic";

// Split out so the Suspense boundary in the layout can stream TopNav + Sidebar
// straight away and show a skeleton while the lookup tables load. Each page
// queries its own records and totals.
async function DashboardContent({ children }: { children: ReactNode }) {
  const lookups = await getLookups();

  return (
    <LookupsProvider lookups={lookups}>
      <div className="max-w-310 min-w-0 flex-1 px-4 pt-5 pb-5 md:px-9 md:pt-7 md:pb-7">
        <Header />
        <ContentFrame>{children}</ContentFrame>
        <LegalLinks />
      </div>
      <DialogHost />
      <ConfirmDialog />
    </LookupsProvider>
  );
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // proxy.ts already gates these routes; this keeps the data load safe if the
  // proxy matcher ever changes or is bypassed.
  const user = await requireSupabaseUser().catch(() => null);
  if (!user) redirect("/login");
  const userEmail = user.email;
  if (!userEmail) redirect("/login");
  const deviceId = await getDeviceId();
  const [socialUnreadCount, socialConnected, notificationFeed] = await Promise.all([
    getSocialUnreadCount(),
    hasSocialConnection(),
    getNotificationFeed(undefined, deviceId),
  ]);

  return (
    // The shell is exactly one viewport tall and only <main> scrolls, so the
    // top bar and sidebar stay in place while the content moves.
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas font-sans text-15 text-ink">
      <TopNav userEmail={userEmail} notificationFeed={notificationFeed} />
      <SocialRefresh />
      <div className="flex min-h-0 flex-1">
        <Sidebar userEmail={userEmail} socialUnreadCount={socialUnreadCount} hasSocialConnection={socialConnected} />
        <main className="flex min-w-0 flex-1 overflow-y-auto">
          <Suspense fallback={<DashboardSkeleton />}>
            <DashboardContent>{children}</DashboardContent>
          </Suspense>
        </main>
      </div>
      <BottomNav userEmail={userEmail} socialUnreadCount={socialUnreadCount} hasSocialConnection={socialConnected} />
      {/* Used only for Pathao booking results; everything else uses ConfirmDialog. */}
      <Toaster position="top-right" closeButton />
    </div>
  );
}
