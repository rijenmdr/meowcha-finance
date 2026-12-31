import { useCallback, useState } from "react";
import { toast } from "sonner";
import { NEXT_ORDER_STATUS } from "@/constants/order-status";
import {
  cancelOrderAction,
  deleteOrderAction,
  mergeRequestAction,
  recordOrderPaymentAction,
  saveOrderAction,
  setOrderStatusAction,
} from "@/lib/actions/order";
import { linkPathaoConsignmentAction, retryPathaoBookingAction, syncPathaoOrderStatusAction } from "@/lib/actions/pathao";
import { orderStatusCells } from "@/lib/helpers/order-status-cells";
import { orderTotals } from "@/lib/helpers/order-totals";
import { fmtMoney, roundMoney } from "@/lib/utils/format-money";
import { newId } from "@/lib/utils/new-id";
import { confirm } from "@/stores/use-confirm-store";
import { useDialogStore } from "@/stores/use-dialog-store";
import type { OrderStatus } from "@/enums/order-status";
import type {
  CancellableRow,
  LinkedRequestDraft,
  Order,
  OrderDraft,
  OrderPayment,
  OrderRowAction,
  OrderSubmitValues,
  PaymentSubmitValues,
} from "@/models/order";
import type { PathaoBookingResult, PathaoState } from "@/models/pathao";
import { useOptimisticRows, type OptimisticOp } from "../use-optimistic-rows";

// The only toasts in the app: booking happens on Pathao's side, after the save.
function notifyPathaoBooking(result: PathaoBookingResult | null) {
  if (!result) return;
  if (result.outcome === "created") {
    toast.success(`Booked with Pathao: ${result.consignmentId}`, { description: result.orderNumber });
    return;
  }
  const title = result.outcome === "failed" ? "Pathao failed" : "Pathao booking unconfirmed";
  toast.error([title, result.orderNumber].filter(Boolean).join(" · "), { description: result.message, duration: 10_000 });
}

interface BookableOrder {
  id: string;
  orderNumber: string;
  pathao: PathaoState;
}

// An unanswered booking may already exist at Pathao, so retrying it needs a yes.
async function confirmPathaoRetry(order: BookableOrder) {
  if (!order.pathao.unconfirmed) return true;
  return confirm({
    title: `Book ${order.orderNumber} again?`,
    description: "Pathao never confirmed the last attempt. Check the Pathao panel first, or you may create a second parcel.",
    confirmLabel: "Book again",
  });
}

async function retryPathaoBooking(orderId: string) {
  try {
    notifyPathaoBooking(await retryPathaoBookingAction(orderId));
  } catch (err) {
    console.error("Failed to retry the Pathao booking", err);
    toast.error("Couldn't retry the Pathao booking.");
  }
}

export function useBookPathao() {
  return async function bookPathao(order: BookableOrder) {
    if (await confirmPathaoRetry(order)) await retryPathaoBooking(order.id);
  };
}

export function useSyncPathaoStatus() {
  return useCallback(async (order: { id: string; orderNumber: string }) => {
    try {
      const result = await syncPathaoOrderStatusAction(order.id);
      if (!result.ok) {
        toast.error("Pathao sync failed", { description: result.error, duration: 10_000 });
        return;
      }
      toast.success(`Pathao status synced · ${order.orderNumber}`);
    } catch (err) {
      console.error("Failed to sync the Pathao status", err);
      toast.error("Couldn't sync the Pathao status.");
    }
  }, []);
}

async function submitPathaoLink(consignmentId: string) {
  const { pathaoLinkTarget: target, close } = useDialogStore.getState();
  if (!target) return;
  const result = await linkPathaoConsignmentAction(target.orderId, consignmentId);
  if (!result.ok) return result.error;
  close();
  return undefined;
}

export function useSubmitPathaoLink() {
  return submitPathaoLink;
}

// The order editor has already split each line at what stock covers, so the
// order's own items fit. values.toMake is the rest, saved as a linked request.
async function submitOrder(values: OrderSubmitValues, existing: Order | null): Promise<string | null> {
  if (values.toMake.length > 0) {
    if (values.items.length === 0) return "Nothing on this order is in stock. Save it as a request instead.";
    if (values.status !== "processing") return "An order with made-to-order items has to stay processing until they're merged in.";
  }
  const deliveryCharge = Math.abs(values.deliveryCharge || 0);
  const advance: OrderPayment | null =
    values.advance && values.advance.amount > 0 ? { id: existing?.advance?.id ?? newId(), ...values.advance } : null;
  // Payments recorded after the advance stay as they are.
  const laterPayments = existing ? existing.amountPaid - (existing.advance?.amount ?? 0) : 0;
  // save_order fills this order first and splits the rest over its linked requests.
  const ownRoom = Math.max(0, orderTotals(values.items, deliveryCharge, 0).totalPrice - laterPayments);
  const toMakeTotal = values.toMake.reduce((sum, item) => sum + item.subTotal, 0);
  const room = roundMoney(ownRoom + toMakeTotal + (existing?.linkedRequests.total ?? 0));
  if (advance && advance.amount > room) {
    return `The advance can't be more than the ${fmtMoney(room)} this order and its requests still owe.`;
  }
  const ownAdvance = advance ? Math.min(advance.amount, ownRoom) : (existing?.advance?.amount ?? 0);
  const amountPaid = roundMoney(laterPayments + ownAdvance);
  const draft: OrderDraft = {
    id: existing?.id ?? newId(),
    customerId: values.customerId,
    orderDate: values.orderDate,
    status: values.status,
    items: values.items,
    deliveryCharge,
    deliveryLocation: values.deliveryLocation,
    deliveryProviderId: values.deliveryProviderId,
    paymentMethodId: values.paymentMethodId,
    requestedDate: values.requestedDate,
    note: values.note,
    recipient: values.recipient,
    parentOrderId: values.parentOrderId,
    amountPaid,
    ...orderTotals(values.items, deliveryCharge, amountPaid),
  };
  if (draft.totalPrice < amountPaid) {
    return `The total can't be less than the ${fmtMoney(amountPaid)} paid. Lower the advance, or correct the payments in Transactions.`;
  }
  // toMake rows keep their source row's id, so each gets a fresh one.
  const linkedRequest: LinkedRequestDraft | null =
    values.toMake.length > 0 ? { id: newId(), items: values.toMake.map((item) => ({ ...item, id: newId() })) } : null;
  notifyPathaoBooking(await saveOrderAction(draft, advance, linkedRequest));
  return null;
}

// Resolves to a message when the order can't be saved; throws if the server save fails.
export function useSubmitOrder() {
  return submitOrder;
}

async function submitPayment(values: PaymentSubmitValues) {
  const { paymentTarget: target, close } = useDialogStore.getState();
  if (!target) return;
  await recordOrderPaymentAction(target.orderId, { id: newId(), ...values });
  close();
}

export function useSubmitPayment() {
  return submitPayment;
}

export function useOrderRows<T extends { id: string }>(rows: T[]) {
  const { visibleRows, runOptimistic } = useOptimisticRows(rows);
  const syncPathaoStatus = useSyncPathaoStatus();
  const [pendingActions, setPendingActions] = useState<ReadonlyMap<string, OrderRowAction>>(() => new Map());

  const clearPending = useCallback((id: string, action: OrderRowAction) => {
    setPendingActions((current) => {
      if (current.get(id) !== action) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);

  const runRowAction = useCallback(
    (id: string, action: OrderRowAction, op: OptimisticOp, run: () => Promise<void>, failure: string) => {
      setPendingActions((current) => new Map(current).set(id, action));
      runOptimistic(
        op,
        async () => {
          try {
            await run();
          } finally {
            clearPending(id, action);
          }
        },
        failure,
      );
    },
    [clearPending, runOptimistic],
  );

  const cancelOrder = useCallback(
    async (row: CancellableRow) => {
      const paidNote =
        row.amountPaid <= 0
          ? null
          : row.advanceAmount === row.amountPaid
            ? `The ${fmtMoney(row.amountPaid)} advance is kept as income.`
            : `The ${fmtMoney(row.amountPaid)} paid is kept as income.`;
      const stockNote =
        row.trackedUnits > 0 ? `${row.trackedUnits} item${row.trackedUnits === 1 ? " goes" : "s go"} back to stock.` : null;
      const linkedNote = linkedRequestsNote(row.pendingRequestNumbers, "cancelled");
      const kind = row.isRequest ? "request" : "order";
      const confirmed = await confirm({
        title: `Cancel ${kind} ${row.orderNumber}?`,
        description: [paidNote, stockNote, linkedNote, pathaoNote(row.pathao), "This can't be undone."].filter(Boolean).join(" "),
        confirmLabel: `Cancel ${kind}`,
        cancelLabel: `Keep ${kind}`,
        destructive: true,
      });
      if (!confirmed) return;
      // A cancelled request leaves the Requests tab; an order stays listed, read-only.
      const op: OptimisticOp = row.isRequest
        ? { kind: "hide", id: row.id }
        : { kind: "patch", id: row.id, patch: { ...orderStatusCells("cancelled"), canEdit: false, canRecordPayment: false } };
      runRowAction(row.id, "cancel", op, () => cancelOrderAction(row.id), "Failed to cancel order");
    },
    [runRowAction],
  );

  const deleteOrder = useCallback(
    async (row: {
      id: string;
      orderNumber: string;
      paymentCount: number;
      pendingRequestNumbers: string[];
      pathao: Pick<PathaoState, "consignmentId">;
    }) => {
      const paymentNote =
        row.paymentCount > 0 ? `Its ${row.paymentCount} payment${row.paymentCount === 1 ? "" : "s"} stay in Transactions, unlinked.` : null;
      const note =
        [paymentNote, linkedRequestsNote(row.pendingRequestNumbers, "deleted"), pathaoNote(row.pathao)].filter(Boolean).join(" ") || undefined;
      if (!(await confirm({ title: `Delete order ${row.orderNumber}?`, description: note, confirmLabel: "Delete", destructive: true }))) return;
      runRowAction(row.id, "delete", { kind: "hide", id: row.id }, () => deleteOrderAction(row.id), "Failed to delete order");
    },
    [runRowAction],
  );

  // The request leaves the Requests tab; its items join the order as made-to-order lines.
  const mergeRequest = useCallback(
    async (row: { id: string; orderNumber: string; parentOrderNumber: string | null }) => {
      if (!row.parentOrderNumber) return;
      const confirmed = await confirm({
        title: `Merge ${row.orderNumber} into ${row.parentOrderNumber}?`,
        description: `Its items join order ${row.parentOrderNumber} as made-to-order lines, and the request is removed. Stock doesn't change.`,
        confirmLabel: "Merge",
      });
      if (!confirmed) return;
      runRowAction(
        row.id,
        "merge",
        { kind: "hide", id: row.id },
        async () => {
          await mergeRequestAction(row.id);
        },
        "Failed to merge request",
      );
    },
    [runRowAction],
  );

  const advanceOrderStatus = useCallback(
    (row: { id: string; orderStatus: OrderStatus }) => {
      const next = NEXT_ORDER_STATUS[row.orderStatus];
      if (!next) return;
      runRowAction(
        row.id,
        "advance",
        { kind: "patch", id: row.id, patch: orderStatusCells(next.status) },
        async () => notifyPathaoBooking(await setOrderStatusAction(row.id, next.status)),
        "Failed to update order status",
      );
    },
    [runRowAction],
  );

  const bookPathao = useCallback(
    async (row: BookableOrder) => {
      if (!(await confirmPathaoRetry(row))) return;
      const booking: PathaoState = { ...row.pathao, canBook: false, unconfirmed: true, failed: false, error: null };
      runRowAction(
        row.id,
        "book",
        { kind: "patch", id: row.id, patch: { pathao: booking } },
        () => retryPathaoBooking(row.id),
        "Failed to book with Pathao",
      );
    },
    [runRowAction],
  );

  const syncPathao = useCallback(
    async (row: { id: string; orderNumber: string }) => {
      setPendingActions((current) => new Map(current).set(row.id, "sync"));
      try {
        await syncPathaoStatus(row);
      } finally {
        clearPending(row.id, "sync");
      }
    },
    [clearPending, syncPathaoStatus],
  );

  return { visibleRows, pendingActions, cancelOrder, deleteOrder, mergeRequest, advanceOrderStatus, bookPathao, syncPathao };
}

function pathaoNote({ consignmentId }: Pick<PathaoState, "consignmentId">): string | null {
  return consignmentId ? `Pathao parcel ${consignmentId} isn't cancelled; do that in the Pathao panel.` : null;
}

function linkedRequestsNote(numbers: string[], outcome: "cancelled" | "deleted"): string | null {
  if (numbers.length === 0) return null;
  return `Its linked request${numbers.length === 1 ? "" : "s"} ${numbers.join(", ")} will be ${outcome} too.`;
}
