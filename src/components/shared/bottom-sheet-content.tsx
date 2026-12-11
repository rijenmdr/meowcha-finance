"use client";

import type { ComponentProps, ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import { cn } from "@/lib/utils/cn";

// A Radix dialog anchored to the bottom of the screen that the user can drag
// down to dismiss. Phone-only stand-in for DialogContent.
export function BottomSheetContent({
  onDismiss,
  className,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { onDismiss: () => void; children: ReactNode }) {
  const { sheetRef, handleProps } = useSheetDrag(onDismiss);

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={sheetRef}
        data-slot="bottom-sheet-content"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col border-t border-line bg-popover text-15 text-popover-foreground shadow-dialog outline-none data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom",
          className,
        )}
        {...props}
      >
        <div {...handleProps} aria-hidden className="flex h-7 flex-none cursor-grab touch-none items-center justify-center active:cursor-grabbing">
          <div className="h-1 w-10 bg-ink/25" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">{children}</div>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}
