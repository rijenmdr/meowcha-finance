import { DeleteButton, EditButton, ViewButton } from "@/components/shared/icon-button";
import type { OrderRow } from "@/models/order";
import type { OrderRowHandlers } from "./order-columns";
import { OrderRowPending } from "./order-row-pending";

export const textButtonClass = "cursor-pointer border-none bg-transparent p-0 font-condensed text-12 font-semibold text-accent-500 disabled:cursor-default disabled:opacity-60";
export const cancelButtonClass = "cursor-pointer border-none bg-transparent p-0 font-condensed text-12 font-semibold text-error disabled:cursor-default disabled:opacity-60";

// The Orders tab's row actions: the next status step, record payment, cancel, edit (or view) and delete.
export function OrderRowActions({ order, handlers }: { order: OrderRow; handlers: OrderRowHandlers }) {
  const pending = handlers.pendingActions.get(order.id) ?? null;
  if (pending === "advance" || pending === "cancel" || pending === "delete") {
    return (
      <div className="flex justify-end">
        <OrderRowPending action={pending} />
      </div>
    );
  }
  const busy = pending !== null;

  return (
    <div className="flex items-center justify-end gap-2.5">
      <div className="flex flex-col items-end gap-1">
        {order.nextStepLabel && (
          <button type="button" disabled={busy} onClick={() => handlers.advanceOrderStatus(order)} className={textButtonClass}>
            {order.nextStepLabel}
          </button>
        )}
        {order.canRecordPayment && (
          <button type="button" disabled={busy} onClick={() => handlers.openRecordPayment(order.paymentTarget)} className={textButtonClass}>
            Record payment
          </button>
        )}
        {order.canCancel && (
          <button type="button" disabled={busy} onClick={() => handlers.cancelOrder(order)} className={cancelButtonClass}>
            Cancel
          </button>
        )}
      </div>
      <div>
        {order.canEdit ? (
          <EditButton disabled={busy} onClick={() => handlers.openEditOrder(order.id)} />
        ) : (
          <ViewButton disabled={busy} onClick={() => handlers.openEditOrder(order.id)} />
        )}
        <DeleteButton disabled={busy} onClick={() => handlers.deleteOrder(order)} />
      </div>
    </div>
  );
}
