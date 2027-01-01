"use client";

import { useRouter } from "next/navigation";
import { BellIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NOTIFICATION_DROPDOWN_LIMIT } from "@/constants/notification";
import { useNotificationFeed } from "@/hooks/use-notification-feed";
import { useOpenNotification } from "@/hooks/use-open-notification";
import { markNotificationReadAction } from "@/lib/actions/notification";
import { notificationMessage } from "@/lib/helpers/notification-message";
import { cn } from "@/lib/utils/cn";
import { fmtTime } from "@/lib/utils/format-date";
import type { NotificationFeed, NotificationItem } from "@/models/notification";

export function NotificationBell({ initialFeed }: { initialFeed: NotificationFeed }) {
  const router = useRouter();
  const { feed, markReadLocal } = useNotificationFeed(initialFeed);
  useOpenNotification(markReadLocal);

  async function openNotification(row: NotificationItem) {
    if (!row.readAt) {
      markReadLocal(row.id);
      try {
        await markNotificationReadAction(row.id);
      } catch (err) {
        console.error("Failed to mark notification read", err);
      }
    }
    const message = notificationMessage(row.kind, row.payload, row.id);
    router.push(message.link);
  }

  const count = feed.unreadCount;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        className="relative flex size-8 cursor-pointer items-center justify-center border border-line bg-transparent p-0 text-ink outline-none hover:bg-ink/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <BellIcon aria-hidden size={16} strokeWidth={1.5} />
        {count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-4.5 bg-accent-600 px-1 text-center font-condensed text-10 font-semibold leading-4.5 text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-80 max-w-[calc(100vw-2rem)]">
        <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
          <span className="font-condensed text-13 font-semibold">Notifications</span>
          {count > 0 && <span className="text-11 text-ink/55">{count} unread</span>}
        </div>
        {feed.rows.length === 0 ? (
          <div className="px-3.5 py-4 text-12 text-ink/55">No notifications yet.</div>
        ) : (
          feed.rows.slice(0, NOTIFICATION_DROPDOWN_LIMIT).map((row) => {
            const message = notificationMessage(row.kind, row.payload, row.id);
            const unread = row.readAt === null;
            return (
              <DropdownMenuItem
                key={row.id}
                onSelect={() => void openNotification(row)}
                className={cn("px-3.5 py-2.5", unread && "bg-accent-500/6")}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span aria-hidden className={cn("mt-1.5 size-1.5 flex-none", unread ? "bg-accent-500" : "bg-transparent")} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className={cn("min-w-0 break-words text-12", unread ? "font-semibold text-ink" : "text-ink/75")}>
                        {message.title}
                      </span>
                      <span className="flex-none text-10 text-ink/45">{fmtTime(row.createdAt)}</span>
                    </div>
                    {message.body && <div className="mt-0.5 break-words text-11 text-ink/55">{message.body}</div>}
                  </div>
                </div>
              </DropdownMenuItem>
            );
          })
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/notifications")} className="justify-center font-semibold">
          View all
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
