import { redirect } from "next/navigation";
import { hasSocialConnection } from "@/lib/queries/social";

export default async function SocialPage() {
  redirect((await hasSocialConnection()) ? "/social/inbox" : "/social/connections");
}