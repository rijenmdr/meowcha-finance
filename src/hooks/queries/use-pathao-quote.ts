import { useEffect, useState } from "react";
import { quotePathaoFeeAction } from "@/lib/actions/pathao";
import type { PathaoQuote, PathaoQuoteInput, PathaoResult } from "@/models/pathao";

const DEBOUNCE_MS = 600;
const FAILED: PathaoResult<PathaoQuote> = { ok: false, error: "Couldn't get a Pathao price." };

// Re-quotes shortly after the city, zone or items stop changing. input is null
// until there's enough to price.
export function usePathaoQuote(input: PathaoQuoteInput | null) {
  const key = input ? JSON.stringify(input) : null;
  const [loaded, setLoaded] = useState<{ key: string; result: PathaoResult<PathaoQuote> } | null>(null);

  useEffect(() => {
    if (key === null) return;
    let active = true;
    const timer = setTimeout(() => {
      quotePathaoFeeAction(JSON.parse(key) as PathaoQuoteInput)
        .catch(() => FAILED)
        .then((result) => {
          if (active) setLoaded({ key, result });
        });
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key]);

  const result = loaded && loaded.key === key ? loaded.result : null;
  return { loading: key !== null && result === null, result };
}
