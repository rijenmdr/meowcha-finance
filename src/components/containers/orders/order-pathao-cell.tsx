import { PATHAO_DELIVERY_STATUS_CLASSES, PATHAO_DELIVERY_STATUS_LABELS } from "@/constants/pathao-delivery-status";
import { cn } from "@/lib/utils/cn";
import type { PathaoState } from "@/models/pathao";
import { textButtonClass } from "./order-row-actions";

// An order's Pathao booking at a glance: the consignment and delivery status,
// or what went wrong and a way to try again or link an existing parcel.
export function OrderPathaoCell({ pathao, onBook, onLink }: { pathao: PathaoState; onBook: () => void; onLink: () => void }) {
  const { consignmentId, failed, unconfirmed, error, canBook, canLink, deliveryStatus } = pathao;
  if (consignmentId) {
    return (
      <div className="text-11 text-ink/60">
        <div>Pathao {consignmentId}</div>
        {deliveryStatus && <div className={cn(PATHAO_DELIVERY_STATUS_CLASSES[deliveryStatus])}>{PATHAO_DELIVERY_STATUS_LABELS[deliveryStatus]}</div>}
      </div>
    );
  }

  const isBooking = unconfirmed && !canBook;
  if (!canBook && !isBooking && !canLink) return null;
  const retry = failed || unconfirmed;
  const showLink = canLink && !isBooking;

  return (
    <div className="flex flex-col items-start gap-0.5 text-11" title={error ?? undefined}>
      {isBooking && <span className="text-ink/60">Booking with Pathao…</span>}
      {failed && <span className="text-error">Pathao failed</span>}
      {unconfirmed && canBook && <span className="text-error">Pathao unconfirmed</span>}
      {canBook && (
        <button type="button" onClick={onBook} className={textButtonClass}>
          {retry ? "Retry Pathao" : "Book Pathao"}
        </button>
      )}
      {showLink && (
        <button type="button" onClick={onLink} className={textButtonClass}>
          Link Pathao
        </button>
      )}
    </div>
  );
}
