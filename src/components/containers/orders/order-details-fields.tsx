"use client";

import { useId } from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { CustomerPicker } from "@/components/shared/customer-picker";
import { ORDER_STATUS_LABELS } from "@/constants/order-status";
import { todayISO } from "@/lib/utils/date-math";
import { fmtDate } from "@/lib/utils/format-date";
import type { OrderEditorMode } from "@/enums/order-editor-mode";
import type { Order, ParentOrder } from "@/models/order";

export const readOnlyValueClass = "flex min-h-9 items-center border border-line bg-surface px-2.5 py-1.5 text-14 text-ink/60";

const gridClass = "grid grid-cols-1 gap-3 sm:grid-cols-2";
const tripleGridClass = "grid grid-cols-1 gap-3 sm:grid-cols-3";

// Customer, dates and status. A linked request (parent set) shows its order's
// values, disabled: it mirrors that order. statusLock, when set, explains why
// the status stays processing.
export function OrderDetailsFields({
  mode,
  order,
  parent,
  statusLock,
  onCustomerPick,
}: {
  mode: OrderEditorMode;
  order: Order | null;
  parent: ParentOrder | null;
  statusLock: string | null;
  onCustomerPick: (customerId: string) => void;
}) {
  const fieldId = useId();
  const isRequest = mode === "new-request" || mode === "edit-request";
  const showStatusSelect = mode === "new" || mode === "edit";
  const showStatus = mode === "convert" || showStatusSelect;
  const linked = parent !== null;
  const source = parent ?? order;
  const requestedDate = parent?.orderDate ?? order?.requestedDate ?? null;
  const initialCustomer = source ? { id: source.customerId, name: source.customerName } : null;
  const showRequestedInput = mode === "new-request" && !linked;
  const showRequestedValue = (mode !== "new-request" || linked) && requestedDate !== null;
  const showOrderDate = !isRequest;
  const metaCount = Number(order !== null) + Number(showRequestedInput || showRequestedValue) + Number(showOrderDate);

  return (
    <>
      <div className={gridClass}>
        <Field className={showStatus ? undefined : "sm:col-span-2"}>
          <FieldLabel htmlFor={`${fieldId}-customer`}>Customer</FieldLabel>
          <CustomerPicker
            id={`${fieldId}-customer`}
            name="customerId"
            initial={initialCustomer}
            disabled={linked}
            onPick={onCustomerPick}
            required
          />
        </Field>
        {/* guard_order_status only lets a request move on to processing. */}
        {mode === "convert" && (
          <Field>
            <FieldLabel>Order status</FieldLabel>
            <input type="hidden" name="status" value="processing" />
            <div className={readOnlyValueClass}>{ORDER_STATUS_LABELS.processing}</div>
          </Field>
        )}
        {showStatusSelect && statusLock && (
          <Field>
            <FieldLabel>Order status</FieldLabel>
            <input type="hidden" name="status" value="processing" />
            <div className={readOnlyValueClass}>{ORDER_STATUS_LABELS.processing}</div>
            <FieldDescription>{statusLock}</FieldDescription>
          </Field>
        )}
        {showStatusSelect && !statusLock && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-status`}>Order status</FieldLabel>
            <NativeSelect id={`${fieldId}-status`} name="status" defaultValue={order ? order.status : "processing"}>
              <NativeSelectOption value="processing">Processing</NativeSelectOption>
              <NativeSelectOption value="ready_for_delivery">Ready for delivery</NativeSelectOption>
              <NativeSelectOption value="out_for_delivery">Out for delivery</NativeSelectOption>
              <NativeSelectOption value="delivered">Delivered</NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
      </div>

      <div className={metaCount >= 3 ? tripleGridClass : gridClass}>
        {order && (
          <Field>
            <FieldLabel>Order number</FieldLabel>
            <div className={readOnlyValueClass}>{order.orderNumber}</div>
          </Field>
        )}
        {showRequestedInput && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-requested`}>Requested date</FieldLabel>
            <Input id={`${fieldId}-requested`} type="date" name="requestedDate" defaultValue={todayISO()} required />
          </Field>
        )}
        {showRequestedValue && requestedDate && (
          <Field>
            <FieldLabel>Requested date</FieldLabel>
            <div className={readOnlyValueClass}>{fmtDate(requestedDate)}</div>
          </Field>
        )}
        {showOrderDate && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-date`}>Order date</FieldLabel>
            <Input
              id={`${fieldId}-date`}
              type="date"
              name="orderDate"
              defaultValue={order && mode !== "convert" ? order.orderDate : todayISO()}
              required
            />
          </Field>
        )}
      </div>
    </>
  );
}
