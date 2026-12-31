import type { DeliveryProviderKind } from "@/enums/delivery-provider-kind";

// Who carries an order to the customer.
export interface DeliveryProvider {
  id: string;
  name: string;
  kind: DeliveryProviderKind; // set by the database, not editable in the app
}

export interface DeliveryProviderSubmitValues {
  name: string;
}
