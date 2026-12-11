export const SOCIAL_PLATFORM = {
  facebook: "facebook",
  instagram: "instagram",
} as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORM)[keyof typeof SOCIAL_PLATFORM];
