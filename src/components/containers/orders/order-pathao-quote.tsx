"use client";

import { Button } from "@/components/ui/button";
import { usePathaoQuote } from "@/hooks/queries/use-pathao-quote";
import { cn } from "@/lib/utils/cn";
import { fmtMoney } from "@/lib/utils/format-money";
import type { PathaoQuoteInput } from "@/models/pathao";

const quoteBoxClass = "flex flex-wrap items-center justify-between gap-3 border px-3 py-2.5 text-13";

// The estimated fee. It's only copied into the delivery charge when asked.
export function OrderPathaoQuote({ input, onUseFee }: { input: PathaoQuoteInput | null; onUseFee: (fee: number) => void }) {
  const { loading, result } = usePathaoQuote(input);

  if (loading) return <div className={cn(quoteBoxClass, "border-line bg-surface/60 text-ink/60")}>Getting the Pathao fee…</div>;
  if (!result) return <div className={cn(quoteBoxClass, "border-line bg-surface/60 text-ink/60")}>Choose a city and zone to see the Pathao fee.</div>;
  if (!result.ok) return <div className={cn(quoteBoxClass, "border-error/30 bg-error/5 text-error")}>{result.error}</div>;

  const { fee, weightKg } = result.data;
  return (
    <div className={cn(quoteBoxClass, "border-accent-200 bg-accent-50")}>
      <span>
        Pathao fee ≈ <span className="font-semibold">{fmtMoney(fee)}</span> <span className="text-ink/60">({weightKg} kg)</span>
      </span>
      <Button type="button" variant="outline" size="sm" onClick={() => onUseFee(fee)}>
        Use as delivery charge
      </Button>
    </div>
  );
}
