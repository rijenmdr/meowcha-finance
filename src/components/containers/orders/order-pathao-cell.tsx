import { Spinner } from "@/components/shared/spinner";
import { PATHAO_DELIVERY_STATUS_CLASSES, PATHAO_DELIVERY_STATUS_LABELS } from "@/constants/pathao-delivery-status";
import { cn } from "@/lib/utils/cn";
import type { OrderRowAction } from "@/models/order";
import type { PathaoState } from "@/models/pathao";
import { textButtonClass } from "./order-row-actions";

// An order's Pathao booking at a glance: the consignment and delivery status,
// or what went wrong and a way to try again or link an existing parcel.
export function OrderPathaoCell({
  pathao,
  pendingAction = null,
  onBook,
  onLink,
  onSync,
}: {
  pathao: PathaoState;
  pendingAction?: OrderRowAction | null;
  onBook: () => void;
  onLink: () => void;
  onSync: () => void;
}) {
  const { consignmentId, failed, unconfirmed, error, canBook, canLink, deliveryStatus } = pathao;
  const busy = pendingAction !== null;
  if (consignmentId) {
    return (
      <div className="text-11 text-ink/60">
        <div>Pathao {consignmentId}</div>
        {deliveryStatus && <div className={cn(PATHAO_DELIVERY_STATUS_CLASSES[deliveryStatus])}>{PATHAO_DELIVERY_STATUS_LABELS[deliveryStatus]}</div>}
        {pendingAction === "sync" ? (
          <span role="status" className="inline-flex items-center gap-1.5 font-condensed text-12 font-semibold text-ink/60">
            <Spinner />
            Syncing…
          </span>
        ) : (
          <button type="button" disabled={busy} onClick={onSync} className={textButtonClass}>
            Sync
          </button>
        )}
      </div>
    );
  }

  const isBooking = (unconfirmed && !canBook) || pendingAction === "book";
  if (!canBook && !isBooking && !canLink) return null;
  const retry = failed || unconfirmed;
  const showLink = canLink && !isBooking;

  return (
    <div className="flex flex-col items-start gap-0.5 text-11" title={error ?? undefined}>
      {isBooking && (
        <span role="status" className="inline-flex items-center gap-1.5 text-ink/60">
          <Spinner />
          Booking with Pathao…
        </span>
      )}
      {failed && <span className="text-error">Pathao failed</span>}
      {unconfirmed && canBook && <span className="text-error">Pathao unconfirmed</span>}
      {canBook && (
        <button type="button" disabled={busy} onClick={onBook} className={textButtonClass}>
          {retry ? "Retry Pathao" : "Book Pathao"}
        </button>
      )}
      {showLink && (
        <button type="button" disabled={busy} onClick={onLink} className={textButtonClass}>
          Link Pathao
        </button>
      )}
    </div>
  );
}
