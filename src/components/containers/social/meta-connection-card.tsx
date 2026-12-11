import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared/panel";
import { disconnectMetaAction, selectMetaPageAction } from "@/lib/actions/social";
import type { getSocialConnectionsPage } from "@/lib/queries/social";

type MetaConnectionData = Awaited<ReturnType<typeof getSocialConnectionsPage>>["meta"];

const noticeText: Record<string, string> = {
  setup_required: "Add the Meta app settings and token encryption key to the server environment first.",
  authorization_failed: "Meta authorization could not be verified. Start the connection again.",
  authorization_cancelled: "Meta authorization was cancelled.",
  instagram_required: "No Page with a linked Instagram professional account was available.",
  connection_failed: "Meta could not complete the connection. Check app permissions and try again.",
  choose_page: "Choose the Page and linked Instagram account for this dashboard.",
};

export function MetaConnectionCard({ data, notice }: { data: MetaConnectionData; notice?: string }) {
  const { connection } = data;

  return (
    <section aria-label="Meta connection" className="space-y-3">
      {notice && noticeText[notice] && <p role="status" className="border-l-2 border-accent-500 px-3 py-2 text-13 text-ink/70">{noticeText[notice]}</p>}

      <Panel className="flex flex-wrap items-center justify-between gap-4 p-4.5">
        <div>
          <div className="font-condensed text-20 font-semibold">Meta</div>
          <div className="text-11 text-ink/50">Facebook Page and Instagram</div>
          {connection ? (
            <div className="mt-2 text-13 text-ink/65">
              Facebook: {connection.page_name} · Instagram: @{connection.instagram_username ?? connection.instagram_account_id}
              {connection.status === "reconnect_required" && <span className="ml-2 text-error">Reconnect required</span>}
            </div>
          ) : (
            <div className="mt-2 text-13 text-ink/65">Connect one Facebook Page and its linked Instagram professional account.</div>
          )}
        </div>
        {connection ? (
          <div className="flex gap-2">
            {connection.status === "reconnect_required" && <Button asChild variant="outline"><Link href="/api/social/meta/connect">Reconnect</Link></Button>}
            <form action={disconnectMetaAction}><Button type="submit" variant="outline">Disconnect</Button></form>
          </div>
        ) : data.configured ? (
          <Button asChild><Link href="/api/social/meta/connect">Connect Meta</Link></Button>
        ) : (
          <Button disabled>Meta setup required</Button>
        )}
      </Panel>

      {data.pageChoices.length > 0 && (
        <Panel className="p-4.5">
          <h2 className="mb-3 font-condensed text-17 font-semibold">Choose business assets</h2>
          <div className="divide-y divide-line-soft">
            {data.pageChoices.map((page) => (
              <form key={page.id} action={selectMetaPageAction} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <input type="hidden" name="pageId" value={page.id} />
                <div className="text-14">{page.name}<span className="ml-2 text-ink/55">Instagram @{page.instagram_business_account?.username ?? page.instagram_business_account?.id}</span></div>
                <Button type="submit" size="sm">Connect these</Button>
              </form>
            ))}
          </div>
        </Panel>
      )}
    </section>
  );
}
