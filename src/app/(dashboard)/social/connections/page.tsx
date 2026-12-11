import { SocialConnectionsContainer } from "@/components/containers/social/social-connections-container";
import { getSocialConnectionsPage } from "@/lib/queries/social";

export default async function SocialConnectionsPage({ searchParams }: PageProps<"/social/connections">) {
  const params = await searchParams;
  const notice = typeof params.meta === "string" ? params.meta : undefined;
  const data = await getSocialConnectionsPage();

  return <SocialConnectionsContainer data={data} notice={notice} />;
}
