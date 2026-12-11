import { useRef, type PointerEvent } from "react";

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.6; // px per ms

// Drag-down-to-dismiss for a bottom sheet. Attach `handleProps` to the grab
// handle and `sheetRef` to the sheet. The transform is written straight to the
// element so a drag doesn't re-render the form inside it.
export function useSheetDrag(onDismiss: () => void) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; startTime: number; distance: number } | null>(null);

  function move(distance: number, animate: boolean) {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = animate ? "transform 200ms cubic-bezier(0.23, 1, 0.32, 1)" : "none";
    sheet.style.transform = distance > 0 ? `translateY(${distance}px)` : "";
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startTime: e.timeStamp, distance: 0 };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current.distance = Math.max(0, e.clientY - drag.current.startY);
    move(drag.current.distance, false);
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { distance, startTime } = drag.current;
    drag.current = null;
    const velocity = distance / Math.max(1, e.timeStamp - startTime);
    if (distance > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
      onDismiss();
      return;
    }
    move(0, true);
  }

  return {
    sheetRef,
    handleProps: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerUp,
    },
  };
}
