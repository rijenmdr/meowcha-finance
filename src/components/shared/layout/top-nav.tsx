"use client";

import { useRouter } from "next/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/shared/logo";
import { NotificationBell } from "@/components/shared/layout/notification-bell";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { NotificationFeed } from "@/models/notification";

export function TopNav({ userEmail, notificationFeed }: { userEmail: string; notificationFeed: NotificationFeed }) {
  const router = useRouter();
  const email = userEmail;
  const initial = email ? email[0]!.toUpperCase() : "?";

  async function handleSignOut() {
    await getSupabaseBrowserClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex h-13 flex-none items-center justify-between border-b border-line bg-surface px-4 pt-[env(safe-area-inset-top,0px)] md:justify-end md:px-6">
      <div className="flex items-center md:hidden">
        <Logo className="w-26" />
      </div>
      <div className="flex items-center gap-2">
        <NotificationBell initialFeed={notificationFeed} />
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            aria-label="Account menu"
            className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-line bg-accent-500 p-0 font-condensed text-14 font-semibold text-canvas"
          >
            {initial}
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" sideOffset={8} className="w-auto min-w-50">
            {email && <DropdownMenuLabel className="border-b border-ink/12 break-all">{email}</DropdownMenuLabel>}
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => router.push("/settings")}>Settings</DropdownMenuItem>
              <DropdownMenuItem onSelect={handleSignOut} className="font-semibold">
                Sign out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
