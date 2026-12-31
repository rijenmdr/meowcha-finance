export const DELIVERY_PROVIDER_KIND = {
  manual: "manual",
  pathao: "pathao",
} as const;

export type DeliveryProviderKind = (typeof DELIVERY_PROVIDER_KIND)[keyof typeof DELIVERY_PROVIDER_KIND];
