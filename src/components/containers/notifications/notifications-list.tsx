"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/shared/panel";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/lib/actions/notification";
import { cn } from "@/lib/utils/cn";
import { notify } from "@/stores/use-confirm-store";
import type { NotificationListItem, NotificationsPageData } from "@/models/notification";

const tabLinkClass =
  "border-b-2 border-transparent px-2.5 py-1.5 text-12 text-ink/65 hover:text-ink aria-[current=page]:border-accent-500 aria-[current=page]:font-semibold aria-[current=page]:text-ink";
const pagerClass = "min-w-14 font-sans font-normal text-ink hover:border-accent-400 hover:bg-transparent hover:text-accent-700";

function notificationsHref(unreadOnly: boolean, page = 1): string {
  const params = new URLSearchParams();
  if (unreadOnly) params.set("tab", "unread");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/notifications?${query}` : "/notifications";
}

export function NotificationsList({ data }: { data: NotificationsPageData }) {
  const router = useRouter();
  const [markingAll, setMarkingAll] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await markAllNotificationsReadAction();
    } catch (err) {
      console.error("Failed to mark all notifications read", err);
      setMarkingAll(false);
      void notify({
        title: "Couldn't mark all as read",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function openNotification(row: NotificationListItem) {
    if (openingId) return;
    setOpeningId(row.id);
    if (!row.read) {
      try {
        await markNotificationReadAction(row.id);
      } catch (err) {
        console.error("Failed to mark notification read", err);
      }
    }
    router.push(row.link);
    setOpeningId(null);
  }

  return (
    <section aria-label="Notifications">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Notification view" className="flex gap-1 border-b border-line">
          <Link href={notificationsHref(false)} aria-current={!data.unreadOnly ? "page" : undefined} className={tabLinkClass}>
            All
          </Link>
          <Link href={notificationsHref(true)} aria-current={data.unreadOnly ? "page" : undefined} className={tabLinkClass}>
            Unread{data.unreadCount > 0 ? ` (${data.unreadCount})` : ""}
          </Link>
        </nav>
        {data.unreadCount > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => void markAllRead()} disabled={markingAll}>
            {markingAll ? "Marking…" : "Mark all as read"}
          </Button>
        )}
      </div>

      <Panel className="overflow-hidden">
        {data.groups.length === 0 ? (
          <div className="p-5 text-13 text-ink/60">
            {data.unreadOnly ? "No unread notifications." : "No notifications yet."}
          </div>
        ) : (
          data.groups.map((group) => (
            <section key={group.dateKey} aria-label={group.dateLabel}>
              <div className="border-b border-line bg-surface/70 px-4 py-1.5 font-condensed text-11 tracking-wide text-ink/55 uppercase">
                {group.dateLabel}
              </div>
              <div className="divide-y divide-line-soft">
                {group.rows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => void openNotification(row)}
                    disabled={openingId === row.id}
                    className={cn(
                      "flex w-full cursor-pointer flex-col gap-0.5 border-0 px-4 py-3 text-left outline-none hover:bg-ink/5 focus-visible:bg-ink/5 disabled:cursor-default",
                      !row.read && "bg-accent-500/6",
                    )}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex min-w-0 items-start gap-2">
                        <span aria-hidden className={cn("mt-1.5 size-1.5 flex-none", row.read ? "bg-transparent" : "bg-accent-500")} />
                        <span className={cn("min-w-0 break-words text-13", row.read ? "text-ink/80" : "font-semibold text-ink")}>
                          {row.title}
                        </span>
                      </span>
                      <span className="flex-none text-11 text-ink/45">{row.timeDisplay}</span>
                    </span>
                    {row.body && <span className="pl-3.5 text-12 text-ink/55">{row.body}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
        {data.pageCount > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 text-11 text-ink/60">
            <div>
              {data.total} notification{data.total === 1 ? "" : "s"}
            </div>
            <div className="ml-auto flex items-center gap-2">
              {data.page > 1 ? (
                <Link
                  href={notificationsHref(data.unreadOnly, data.page - 1)}
                  className={cn(buttonVariants({ variant: "outline", size: "xs" }), pagerClass)}
                >
                  Prev
                </Link>
              ) : (
                <span className={cn(buttonVariants({ variant: "outline", size: "xs" }), pagerClass, "pointer-events-none opacity-45")}>Prev</span>
              )}
              <div className="min-w-20 text-center text-ink/70">
                {data.page} / {data.pageCount}
              </div>
              {data.page < data.pageCount ? (
                <Link
                  href={notificationsHref(data.unreadOnly, data.page + 1)}
                  className={cn(buttonVariants({ variant: "outline", size: "xs" }), pagerClass)}
                >
                  Next
                </Link>
              ) : (
                <span className={cn(buttonVariants({ variant: "outline", size: "xs" }), pagerClass, "pointer-events-none opacity-45")}>Next</span>
              )}
            </div>
          </div>
        )}
      </Panel>
    </section>
  );
}
