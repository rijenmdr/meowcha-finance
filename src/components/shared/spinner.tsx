import { cn } from "@/lib/utils/cn";

// Inline loader that inherits the surrounding text colour.
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent", className)}
    />
  );
}
