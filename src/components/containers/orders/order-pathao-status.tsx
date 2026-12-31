"use client";

import { useTransition } from "react";
import { Panel } from "@/components/shared/panel";
import { useBookPathao, useSyncPathaoStatus } from "@/hooks/mutations/use-order-mutations";
import { fmtDate } from "@/lib/utils/format-date";
import { fmtMoney } from "@/lib/utils/format-money";
import { dateInNepal } from "@/lib/utils/date-math";
import { useDialogStore } from "@/stores/use-dialog-store";
import type { Order } from "@/models/order";
import { OrderPathaoCell } from "./order-pathao-cell";

// The saved order's booking. Retrying sends what's saved, not unsaved edits.
export function OrderPathaoStatus({ order }: { order: Order }) {
  const bookPathao = useBookPathao();
  const syncPathao = useSyncPathaoStatus();
  const openDialog = useDialogStore((state) => state.open);
  const [bookPending, startBook] = useTransition();
  const [syncPending, startSync] = useTransition();
  const { pathao } = order;
  if (!pathao.consignmentId && !pathao.canBook && !pathao.unconfirmed && !pathao.canLink) return null;
  const pending = bookPending || syncPending;
  const pendingAction = bookPending ? "book" : syncPending ? "sync" : null;
  const shown = bookPending ? { ...pathao, canBook: false, unconfirmed: true, failed: false } : pathao;

  function openLinkDialog() {
    openDialog("pathaoLink", { editId: order.id, pathaoLinkTarget: { orderId: order.id, orderNumber: order.orderNumber } });
  }

  let hint = "Fix any details and save the order to book again.";
  if (pathao.consignmentId) hint = "Changes here aren't sent to Pathao. Edit or cancel the parcel in the Pathao panel.";
  else if (pathao.canLink) hint = "Already booked in the Pathao panel? Link its consignment ID instead of booking a new parcel.";

  return (
    <Panel className="p-6">
      <div className="mb-2 font-condensed text-20 font-semibold">Pathao</div>
      <OrderPathaoCell
        pathao={shown}
        pendingAction={pendingAction}
        onBook={() => startBook(() => bookPathao(order))}
        onLink={openLinkDialog}
        onSync={() => startSync(() => syncPathao(order))}
      />
      {!pending && pathao.error && <div className="mt-2 text-13 text-error">{pathao.error}</div>}
      {pathao.deliveryFee !== null && <div className="mt-1 text-13 text-ink/60">Fee {fmtMoney(pathao.deliveryFee)}</div>}
      {pathao.collectedAmount !== null && <div className="mt-1 text-13 text-ink/60">Collected {fmtMoney(pathao.collectedAmount)}</div>}
      {pathao.invoiceId && <div className="mt-1 text-13 text-ink/60">Invoice {pathao.invoiceId}</div>}
      {pathao.paidAt && <div className="mt-1 text-13 text-ink/60">Paid {fmtDate(dateInNepal(new Date(pathao.paidAt)))}</div>}
      <div className="mt-2 text-12 text-ink/60">{hint}</div>
    </Panel>
  );
}
