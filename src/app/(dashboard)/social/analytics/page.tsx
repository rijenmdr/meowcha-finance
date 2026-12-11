import { SocialAnalyticsContainer } from "@/components/containers/social/social-analytics-container";
import { getSocialAnalyticsPage } from "@/lib/queries/social";

export default async function SocialAnalyticsPage() {
  const data = await getSocialAnalyticsPage();

  return <SocialAnalyticsContainer data={data} />;
}
