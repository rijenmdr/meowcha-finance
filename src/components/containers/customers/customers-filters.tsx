"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedCallback } from "@/hooks/use-debounced-callback";

const filterLabelClass = "text-11 text-ink/60";
const filterInputClass = "h-auto min-h-8.5 w-72 px-2 py-1.25 text-13";

// Search applies after a pause in typing; the URL carries it as ?q=.
export function CustomersFilters({
  initialSearch,
  onApply,
  isNavigating,
}: {
  initialSearch: string;
  onApply: (search: string) => void;
  isNavigating: boolean;
}) {
  const [search, setSearch] = useState(initialSearch);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debouncedApply = useDebouncedCallback(onApply, 300);

  useEffect(() => {
    if (!isNavigating) return;
    searchInputRef.current?.focus({ preventScroll: true });
  }, [isNavigating]);

  function updateSearch(nextSearch: string) {
    setSearch(nextSearch);
    debouncedApply.run(nextSearch);
  }

  function clearSearch() {
    debouncedApply.cancel();
    setSearch("");
    onApply("");
  }

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="customers-search" className={filterLabelClass}>
          Search customers
        </label>
        <Input
          id="customers-search"
          ref={searchInputRef}
          value={search}
          onChange={(e) => updateSearch(e.target.value)}
          placeholder="Name, company, phone, email"
          className={filterInputClass}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={clearSearch}
        disabled={search.trim().length === 0}
        className="min-h-8.5 px-3 text-12"
      >
        Clear search
      </Button>
    </div>
  );
}
