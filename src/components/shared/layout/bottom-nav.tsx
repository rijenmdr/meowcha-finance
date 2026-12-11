"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MenuIcon } from "lucide-react";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BottomSheetContent } from "@/components/shared/bottom-sheet-content";
import { NAV_SECTIONS, BOTTOM_NAV_HREFS } from "@/constants/navigation";
import { pickDateFilterSearch } from "@/lib/helpers/date-filter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils/cn";

const tabClass =
  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2 text-10 text-ink/60 no-underline select-none active:bg-ink/5 aria-[current=page]:text-accent-700";
const sheetLinkClass = "flex items-center gap-2.5 px-2.5 py-3 text-15 text-ink no-underline select-none active:bg-ink/5 aria-[current=page]:font-semibold aria-[current=page]:text-accent-700";

interface BottomNavProps {
  userEmail: string;
  socialUnreadCount: number;
  hasSocialConnection: boolean;
}

// The phone's replacement for the sidebar: four primary tabs plus a "More"
// sheet with every other page. Hidden from md up, where the sidebar shows.
export function BottomNav({ userEmail, socialUnreadCount, hasSocialConnection }: BottomNavProps) {
  const router = useRouter();
  const pathname = usePathname();
  const filterSearch = pickDateFilterSearch(useSearchParams());
  const [moreOpen, setMoreOpen] = useState(false);

  const items = NAV_SECTIONS.flatMap((section) => section.items).filter((item) => hasSocialConnection || !item.requiresSocialConnection);
  const primary = BOTTOM_NAV_HREFS.map((href) => items.find((item) => item.href === href)).filter((item) => item !== undefined);
  const moreActive = !primary.some((item) => pathname === item.href || pathname.startsWith(item.href + "/"));

  async function handleLogout() {
    await getSupabaseBrowserClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <nav aria-label="Primary" className="flex flex-none border-t border-line bg-surface pb-[env(safe-area-inset-bottom,0px)] md:hidden">
        {primary.map((item) => (
          <Link key={item.href} href={item.href + filterSearch} aria-current={pathname === item.href || pathname.startsWith(item.href + "/") ? "page" : undefined} className={tabClass}>
            <item.icon size={20} strokeWidth={1.5} />
            {item.label}
          </Link>
        ))}
        <button type="button" onClick={() => setMoreOpen(true)} aria-current={moreActive ? "page" : undefined} className={cn(tabClass, "cursor-pointer border-0 bg-transparent font-sans")}>
          <MenuIcon size={20} strokeWidth={1.5} />
          More
          {socialUnreadCount > 0 && <span aria-label={`${socialUnreadCount} unread conversations`} className="absolute top-1.5 left-1/2 ml-1.5 size-2 bg-accent-500" />}
        </button>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <BottomSheetContent onDismiss={() => setMoreOpen(false)}>
          <DialogTitle className="sr-only">All pages</DialogTitle>
          <DialogDescription className="sr-only">Navigate to any page</DialogDescription>
          <div className="flex flex-col gap-3">
            {NAV_SECTIONS.map((section) => {
              const visible = section.items.filter((item) => hasSocialConnection || !item.requiresSocialConnection);
              if (visible.length === 0) return null;
              return (
                <div key={section.label ?? "top"} className="flex flex-col">
                  {section.label && <div className="px-2.5 pb-1 text-10 tracking-widest text-ink/50 uppercase">{section.label}</div>}
                  {visible.map((item) => (
                    <Link key={item.href} href={item.href + filterSearch} onClick={() => setMoreOpen(false)} aria-current={pathname === item.href ? "page" : undefined} className={sheetLinkClass}>
                      <item.icon size={18} strokeWidth={1.5} />
                      <span className="min-w-0 flex-1">{item.label}</span>
                      {item.href === "/social/inbox" && socialUnreadCount > 0 && <span className="min-w-5 bg-accent-500 px-1 text-center text-10 text-white">{socialUnreadCount > 99 ? "99+" : socialUnreadCount}</span>}
                    </Link>
                  ))}
                </div>
              );
            })}
            <div className="border-t border-line px-2.5 pt-3 text-12 text-ink/60">
              <div className="mb-2 break-all">{userEmail}</div>
              <button type="button" onClick={handleLogout} className="cursor-pointer border-0 bg-transparent p-0 py-1 font-sans text-14 font-semibold text-ink select-none">
                Sign out
              </button>
            </div>
          </div>
        </BottomSheetContent>
      </Dialog>
    </>
  );
}
