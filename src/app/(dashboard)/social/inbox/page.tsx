import { SocialInboxContainer } from "@/components/containers/social/social-inbox-container";
import { SOCIAL_PLATFORMS } from "@/constants/social-platform";
import { getSocialInboxPage } from "@/lib/queries/social";

export default async function SocialInboxPage({ searchParams }: PageProps<"/social/inbox">) {
  const params = await searchParams;
  const statusFilter = params.status === "unread" || params.status === "resolved" ? params.status : undefined;
  const platformFilter = SOCIAL_PLATFORMS.find((platform) => platform === params.platform);
  const selectedId = typeof params.conversation === "string" ? params.conversation : undefined;
  const data = await getSocialInboxPage({ status: statusFilter, platform: platformFilter, conversationId: selectedId });

  return <SocialInboxContainer data={data} statusFilter={statusFilter} platformFilter={platformFilter} selectedId={selectedId} />;
}
