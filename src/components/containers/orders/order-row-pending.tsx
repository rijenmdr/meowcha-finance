import { Spinner } from "@/components/shared/spinner";
import type { OrderRowAction } from "@/models/order";

const LABELS: Record<OrderRowAction, string> = {
  advance: "Updating…",
  cancel: "Cancelling…",
  delete: "Deleting…",
  merge: "Merging…",
  book: "Booking…",
  sync: "Syncing…",
};

export function OrderRowPending({ action }: { action: OrderRowAction }) {
  return (
    <span role="status" className="inline-flex items-center justify-end gap-1.5 font-condensed text-12 font-semibold text-ink/60">
      <Spinner />
      {LABELS[action]}
    </span>
  );
}
