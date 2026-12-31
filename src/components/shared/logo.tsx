import Image from "next/image";
import { cn } from "@/lib/utils/cn";

// Official Meowcha logo. The transparent source has square padding around the
// mark, so the frame's aspect ratio and object-position crop it to the artwork.
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("relative block aspect-[22/9] flex-none overflow-hidden", className)}>
      <Image src="/logo/meowcha-transparent.png" alt="Meowcha" fill sizes="160px" priority className="object-cover object-[50%_45%]" />
    </span>
  );
}
