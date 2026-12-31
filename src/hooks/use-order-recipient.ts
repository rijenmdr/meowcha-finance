import { useRef, useState } from "react";
import { getCustomerContactAction } from "@/lib/actions/customer";
import type { Recipient } from "@/models/pathao";

const NO_RECIPIENT: Recipient = { name: "", phone: "", cityId: null, cityName: null, zoneId: null, zoneName: null, areaId: null, areaName: null };

// The parcel's recipient as edited, prefilled from whichever customer is picked.
export function useOrderRecipient(initial: Recipient | undefined) {
  const [value, setValue] = useState<Recipient>(initial ?? NO_RECIPIENT);
  const latestCustomer = useRef("");

  function update(patch: Partial<Recipient>) {
    setValue((current) => ({ ...current, ...patch }));
  }

  async function prefill(customerId: string) {
    latestCustomer.current = customerId;
    try {
      const contact = await getCustomerContactAction(customerId);
      // Ignore an answer for a customer that has since been replaced.
      if (contact && latestCustomer.current === customerId) update(contact);
    } catch (err) {
      console.error("Failed to load the customer's contact details", err);
    }
  }

  return { value, update, prefill };
}

export type OrderRecipientState = ReturnType<typeof useOrderRecipient>;
