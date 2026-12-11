import { SOCIAL_PLATFORM, type SocialPlatform } from "@/enums/social-platform";

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
};

export const SOCIAL_PLATFORMS = Object.values(SOCIAL_PLATFORM);
