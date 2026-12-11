import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav className={cn("fixed inset-x-0 bottom-0 z-10 flex justify-center gap-4 border-t border-line-soft bg-canvas py-2 text-13 text-ink/60", className)}>
      <Link href="/privacy" className="hover:text-ink hover:underline">
        Privacy Policy
      </Link>
      <Link href="/data-deletion" className="hover:text-ink hover:underline">
        Data Deletion
      </Link>
    </nav>
  );
}
