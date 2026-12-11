import { MetaConnectionCard } from "./meta-connection-card";
import type { getSocialConnectionsPage } from "@/lib/queries/social";

type SocialConnectionsData = Awaited<ReturnType<typeof getSocialConnectionsPage>>;

// One card per provider; add new providers here.
export function SocialConnectionsContainer({ data, notice }: { data: SocialConnectionsData; notice?: string }) {
  return (
    <div className="space-y-5">
      <MetaConnectionCard data={data.meta} notice={notice} />
    </div>
  );
}
