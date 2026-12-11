export interface SocialPost {
  id: string;
  caption: string;
  permalink: string;
  interactions: number;
  likes?: number;
  comments?: number;
  shares?: number | null;
  thumbnail?: string;
  createdAt: string;
}

// A post another account owns where we are an accepted collaborator.
export interface SocialCollabPost {
  id: string;
  caption: string;
  permalink: string;
  thumbnail: string;
  owner: string;
  createdAt: string;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  views: number | null;
}

export interface SocialPostMetric {
  label: string;
  value: number;
  unit: "count" | "seconds";
}

export type SocialPostInsightsResult = { metrics: SocialPostMetric[]; error?: undefined } | { metrics?: undefined; error: string };

export interface SocialInsightRow {
  platform: "facebook" | "instagram";
  day: string;
  followers: number | null;
  reach: number | null;
  impressions: number | null;
  engagement: number | null;
  top_posts: SocialPost[];
  collab_stats: SocialCollabPost[] | null;
}
