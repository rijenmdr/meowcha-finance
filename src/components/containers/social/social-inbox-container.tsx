import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/shared/panel";
import { replyToSocialAction, updateSocialConversationAction } from "@/lib/actions/social";
import { SOCIAL_PLATFORMS, SOCIAL_PLATFORM_LABELS } from "@/constants/social-platform";
import type { SocialPlatform } from "@/enums/social-platform";
import type { getSocialInboxPage } from "@/lib/queries/social";
import { fmtDate } from "@/lib/utils/format-date";
import { ConversationAvatar } from "./conversation-avatar";
import { InboxSyncGate } from "./inbox-sync-gate";
import { SyncMessagesButton } from "./sync-messages-button";

type SocialInboxData = Awaited<ReturnType<typeof getSocialInboxPage>>;

function displayName(conversation: SocialInboxData["conversations"][number]) {
  return conversation.participant_name || conversation.participant_id;
}

const filterLinkClass = "border-b-2 border-transparent px-2.5 py-1.5 text-12 text-ink/65 hover:text-ink aria-[current=page]:border-accent-500 aria-[current=page]:font-semibold aria-[current=page]:text-ink";

function inboxHref({ status, platform, conversation }: { status?: string; platform?: string; conversation?: string }) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (platform) params.set("platform", platform);
  if (conversation) params.set("conversation", conversation);
  const query = params.toString();
  return query ? `/social/inbox?${query}` : "/social/inbox";
}

export function SocialInboxContainer({ data, statusFilter, platformFilter, selectedId }: {
  data: SocialInboxData;
  statusFilter?: string;
  platformFilter?: SocialPlatform;
  selectedId?: string;
}) {
  const selected = data.conversations.find((conversation) => conversation.id === selectedId);

  return (
    <section aria-label="Inbox">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <nav aria-label="Inbox status" className="flex gap-1 border-b border-line">
            {[["All", ""], ["Unread", "unread"], ["Resolved", "resolved"]].map(([label, value]) => (
              <Link key={label} href={inboxHref({ status: value, platform: platformFilter })} aria-current={(statusFilter ?? "") === value ? "page" : undefined} className={filterLinkClass}>{label}</Link>
            ))}
          </nav>
          <nav aria-label="Inbox platform" className="flex gap-1 border-b border-line">
            <Link href={inboxHref({ status: statusFilter })} aria-current={platformFilter ? undefined : "page"} className={filterLinkClass}>All platforms</Link>
            {SOCIAL_PLATFORMS.map((platform) => (
              <Link key={platform} href={inboxHref({ status: statusFilter, platform })} aria-current={platformFilter === platform ? "page" : undefined} className={filterLinkClass}>{SOCIAL_PLATFORM_LABELS[platform]}</Link>
            ))}
          </nav>
        </div>
        {data.connection?.status === "connected" && <SyncMessagesButton />}
      </div>

      <InboxSyncGate>
      {!data.connection ? (
        <Panel className="p-5 text-13 text-ink/60">
          Connect a social account to receive and reply to messages. <Link href="/social/connections" className="text-accent-700 underline">Go to connections</Link>
        </Panel>
      ) : data.conversations.length === 0 ? (
        <Panel className="p-5 text-13 text-ink/60">No conversations in this view.</Panel>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.7fr)]">
          <Panel className="divide-y divide-line-soft">
            {data.conversations.map((conversation) => (
              <Link key={conversation.id} href={inboxHref({ status: statusFilter, platform: platformFilter, conversation: conversation.id })} className="flex items-center gap-3 px-3.5 py-3 text-13 hover:bg-ink/5 aria-[current=page]:bg-accent-500/8" aria-current={selectedId === conversation.id ? "page" : undefined}>
                <ConversationAvatar name={displayName(conversation)} src={conversation.participant_avatar_url} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{displayName(conversation)}</span>
                  <span className="mt-0.5 block text-11 text-ink/55">{SOCIAL_PLATFORM_LABELS[conversation.platform]} · {fmtDate(conversation.last_message_at.slice(0, 10))}</span>
                </span>
                {conversation.unread_count > 0 && <span className="min-w-5 bg-accent-500 px-1 text-center text-11 text-white">{conversation.unread_count}</span>}
              </Link>
            ))}
          </Panel>

          <Panel className="flex min-h-100 min-w-0 flex-col">
            {selected ? (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <ConversationAvatar name={displayName(selected)} src={selected.participant_avatar_url} />
                    <div className="min-w-0"><div className="truncate text-14 font-semibold">{displayName(selected)}</div><div className="text-11 text-ink/55">{SOCIAL_PLATFORM_LABELS[selected.platform]}</div></div>
                  </div>
                  <div className="flex gap-2">
                    <form action={updateSocialConversationAction}><input type="hidden" name="conversationId" value={selected.id} /><input type="hidden" name="status" value="read" /><Button size="sm" variant="outline">Mark read</Button></form>
                    <form action={updateSocialConversationAction}><input type="hidden" name="conversationId" value={selected.id} /><input type="hidden" name="status" value="resolved" /><Button size="sm" variant="outline">Resolve</Button></form>
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-4">
                  {data.messages.map((message) => (
                    <div key={message.id} className={message.direction === "outbound" ? "ml-auto max-w-[85%] bg-accent-500/10 px-3 py-2" : "max-w-[85%] bg-surface px-3 py-2"}>
                      <div className="whitespace-pre-wrap break-words text-13">{message.deleted_at ? "Message removed" : message.body ?? "Unsupported message content"}</div>
                      <div className="mt-1 text-10 text-ink/50">{message.direction === "outbound" ? "Business" : "Customer"} · {fmtDate(message.sent_at.slice(0, 10))}</div>
                    </div>
                  ))}
                  {data.messages.length === 0 && <p className="text-12 text-ink/55">No message history is available for this conversation.</p>}
                </div>
                {data.connection.status === "connected" && selected.reply_window_open ? (
                  <form action={replyToSocialAction} className="border-t border-line-soft p-3.5">
                    <input type="hidden" name="conversationId" value={selected.id} />
                    <Textarea name="body" required maxLength={1000} placeholder="Write a human reply" className="min-h-20 resize-y" />
                    <div className="mt-2 flex items-center justify-between gap-3"><span className="text-10 text-ink/50">Text only · Meta&apos;s reply window applies</span><Button type="submit" size="sm">Send reply</Button></div>
                  </form>
                ) : <div className="border-t border-line-soft p-3.5 text-12 text-ink/55">Reply unavailable. Reconnect Meta or wait for the customer to message again.</div>}
              </>
            ) : <div className="m-auto p-5 text-13 text-ink/55">Select a conversation.</div>}
          </Panel>
        </div>
      )}
      </InboxSyncGate>
    </section>
  );
}
