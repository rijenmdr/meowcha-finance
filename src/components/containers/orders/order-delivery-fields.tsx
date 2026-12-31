"use client";

import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useLookups } from "@/hooks/use-lookups";
import type { OrderRecipientState } from "@/hooks/use-order-recipient";
import type { Order, ParentOrder } from "@/models/order";
import type { PathaoQuoteInput } from "@/models/pathao";
import { OrderPathaoQuote } from "./order-pathao-quote";
import { OrderRecipientFields } from "./order-recipient-fields";

// Address, provider and charge, plus the Pathao recipient details when that
// provider is selected. A linked request mirrors its order, so it's disabled.
export function OrderDeliveryFields({
  order,
  parent,
  deliveryCharge,
  onChange,
  pathao,
}: {
  order: Order | null;
  parent: ParentOrder | null;
  deliveryCharge: string;
  onChange: { provider: (providerId: string) => void; charge: (value: string) => void };
  pathao: {
    recipient: OrderRecipientState;
    quote: { input: PathaoQuoteInput | null; onUseFee: (fee: number) => void } | null;
  } | null;
}) {
  const fieldId = useId();
  const { deliveryProviderOptions } = useLookups();
  const source = parent ?? order;
  const linked = parent !== null;
  const showCharge = parent ? String(parent.deliveryCharge) : deliveryCharge;
  const chargeField = (
    <Field>
      <FieldLabel htmlFor={`${fieldId}-delivery`}>Delivery charge (Rs)</FieldLabel>
      <Input
        id={`${fieldId}-delivery`}
        type="number"
        min="0"
        step="0.01"
        value={showCharge}
        onChange={(event) => onChange.charge(event.target.value)}
        disabled={linked}
        required
      />
    </Field>
  );

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${fieldId}-location`}>Delivery location (optional)</FieldLabel>
        <Input
          id={`${fieldId}-location`}
          type="text"
          name="deliveryLocation"
          defaultValue={source?.deliveryLocation ?? ""}
          disabled={linked}
          placeholder="Street, area, or landmark"
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${fieldId}-provider`}>Delivery provider (optional)</FieldLabel>
          <NativeSelect
            id={`${fieldId}-provider`}
            name="deliveryProviderId"
            defaultValue={source?.deliveryProviderId ?? ""}
            onChange={(event) => onChange.provider(event.target.value)}
            disabled={linked}
          >
            <NativeSelectOption value="">No provider</NativeSelectOption>
            {deliveryProviderOptions.map((provider) => (
              <NativeSelectOption key={provider.id} value={provider.id}>
                {provider.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {deliveryProviderOptions.length === 0 && <FieldDescription>No providers yet. Add one on the Delivery providers page.</FieldDescription>}
        </Field>
        {!pathao && chargeField}
      </div>

      {pathao && (
        <div className="flex flex-col gap-3 border-t border-line-soft pt-4">
          <div>
            <h3 className="font-condensed text-15 font-semibold">Pathao recipient</h3>
            <p className="text-12 leading-normal text-ink/60">
              Contact and location for the Pathao booking. The delivery location above is used as the street address.
            </p>
          </div>
          <OrderRecipientFields recipient={pathao.recipient} />
          {pathao.quote && <OrderPathaoQuote input={pathao.quote.input} onUseFee={pathao.quote.onUseFee} />}
        </div>
      )}

      {pathao && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{chargeField}</div>}
    </>
  );
}
