"use client";

import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useLookups } from "@/hooks/use-lookups";
import type { Order, OrderPayment, ParentOrder } from "@/models/order";
import { OrderAdvanceFields } from "./order-advance-fields";

// The order's payment method, plus the advance the editor creates and edits.
export function OrderPaymentFields({
  order,
  parent,
  advance,
}: {
  order: Order | null;
  parent: ParentOrder | null;
  advance: {
    payment: OrderPayment | null;
    isRequest: boolean;
    amount: string;
    maxAmount: number;
    onAmountChange: (value: string) => void;
  } | null;
}) {
  const fieldId = useId();
  const { paymentMethodOptions } = useLookups();
  const source = parent ?? order;
  const linked = parent !== null;

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${fieldId}-method`}>Payment method (optional)</FieldLabel>
          <NativeSelect
            id={`${fieldId}-method`}
            name="paymentMethodId"
            defaultValue={source?.paymentMethodId ?? ""}
            disabled={linked}
          >
            <NativeSelectOption value="">No method</NativeSelectOption>
            {paymentMethodOptions.map((method) => (
              <NativeSelectOption key={method.id} value={method.id}>
                {method.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {paymentMethodOptions.length === 0 && <FieldDescription>No methods yet. Add one on the Payment methods page.</FieldDescription>}
        </Field>
      </div>

      {advance && (
        <OrderAdvanceFields
          advance={advance.payment}
          isRequest={advance.isRequest}
          amount={advance.amount}
          maxAmount={advance.maxAmount}
          onAmountChange={advance.onAmountChange}
        />
      )}
    </>
  );
}
