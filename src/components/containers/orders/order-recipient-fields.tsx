"use client";

import { useId } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { OrderRecipientState } from "@/hooks/use-order-recipient";
import { OrderLocationFields } from "./order-location-fields";

// Shown when the delivery provider is Pathao.
export function OrderRecipientFields({ recipient }: { recipient: OrderRecipientState }) {
  const fieldId = useId();
  const { name, phone } = recipient.value;

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${fieldId}-name`}>Recipient name</FieldLabel>
          <Input id={`${fieldId}-name`} maxLength={100} value={name} onChange={(e) => recipient.update({ name: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${fieldId}-phone`}>Recipient phone</FieldLabel>
          <Input id={`${fieldId}-phone`} type="tel" maxLength={20} value={phone} onChange={(e) => recipient.update({ phone: e.target.value })} />
        </Field>
      </div>
      <OrderLocationFields recipient={recipient} />
    </>
  );
}
