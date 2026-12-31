export const PATHAO_STATUS = {
  pending: "pending",
  created: "created",
  failed: "failed",
} as const;

export type PathaoStatus = (typeof PATHAO_STATUS)[keyof typeof PATHAO_STATUS];
