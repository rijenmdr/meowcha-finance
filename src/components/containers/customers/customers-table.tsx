"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import type { Customer } from "@/models/customer";
import type { TableQuery } from "@/lib/helpers/table-params";
import { Panel } from "@/components/shared/panel";
import { DeleteButton, EditButton } from "@/components/shared/icon-button";
import { useDialogStore } from "@/stores/use-dialog-store";
import { useNavigationStore } from "@/stores/use-navigation-store";
import { useCustomerRows } from "@/hooks/mutations/use-customer-mutations";
import { useServerDataTable } from "@/hooks/use-data-table";
import { useUrlSearch } from "@/hooks/use-url-search";
import { SortableHeader } from "@/components/shared/sortable-header";
import { TablePagination } from "@/components/shared/table-pagination";
import { DataTable } from "@/components/shared/data-table";
import { CustomersFilters } from "./customers-filters";

interface CustomerRow {
  id: string;
  name: string;
  company: string;
  contact: string;
  joinedDate: string;
  joinedDisplay: string;
  inRangeIncome: number;
  inRangeDisplay: string;
  lifetimeIncome: number;
  lifetimeDisplay: string;
  paymentsLabel: string;
  lastDate: string;
  lastDisplay: string;
  orderCount: number;
  customer: Customer;
}

const subLineClass = "mt-0.5 text-11 text-ink/60";

// The rows are one page from the server; search, sort and page live in the URL.
export function CustomersTable({
  rows,
  total,
  query,
  search,
  empty,
}: {
  rows: CustomerRow[];
  total: number;
  query: TableQuery;
  search: string;
  empty: boolean;
}) {
  const openDialog = useDialogStore((state) => state.open);
  const isNavigating = useNavigationStore((state) => state.pendingCount > 0);
  const { setSearch } = useUrlSearch();
  const { visibleRows, deleteCustomer } = useCustomerRows(rows);
  const columns = useMemo<ColumnDef<CustomerRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ header }) => <SortableHeader header={header} title="Customer" />,
        cell: ({ row }) => (
          <div>
            <div className="font-semibold">{row.original.name}</div>
            <div className={subLineClass}>{row.original.company}</div>
          </div>
        ),
      },
      {
        accessorKey: "contact",
        header: ({ header }) => <SortableHeader header={header} title="Contact" />,
        cell: ({ row }) => <span className="text-ink/60">{row.original.contact}</span>,
      },
      {
        accessorKey: "joinedDate",
        header: ({ header }) => <SortableHeader header={header} title="Joined" />,
        cell: ({ row }) => <span className="whitespace-nowrap text-ink/60">{row.original.joinedDisplay}</span>,
      },
      {
        accessorKey: "lastDate",
        header: ({ header }) => <SortableHeader header={header} title="Last payment" />,
        cell: ({ row }) => <span className="whitespace-nowrap text-ink/60">{row.original.lastDisplay}</span>,
      },
      {
        accessorKey: "inRangeIncome",
        header: ({ header }) => <SortableHeader header={header} title="In range" align="right" />,
        cell: ({ row }) => <span className="text-right font-semibold whitespace-nowrap text-accent-600">{row.original.inRangeDisplay}</span>,
      },
      {
        accessorKey: "lifetimeIncome",
        header: ({ header }) => <SortableHeader header={header} title="Lifetime" align="right" />,
        cell: ({ row }) => (
          <div className="text-right whitespace-nowrap">
            <div>{row.original.lifetimeDisplay}</div>
            <div className={subLineClass}>{row.original.paymentsLabel}</div>
          </div>
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => null,
        cell: ({ row }) => (
          <div className="text-right whitespace-nowrap">
            <EditButton onClick={() => openDialog("customer", { editId: row.original.id, editingCustomer: row.original.customer })} />
            <DeleteButton onClick={() => deleteCustomer(row.original)} />
          </div>
        ),
      },
    ],
    [deleteCustomer, openDialog],
  );
  const table = useServerDataTable({ data: visibleRows, columns, rowCount: total, query });

  function applySearch(next: string) {
    const normalized = next.trim();
    setSearch({ q: normalized || null, page: null });
  }

  return (
    <div>
      <CustomersFilters initialSearch={search} onApply={applySearch} isNavigating={isNavigating} />
      <Panel>
        <DataTable table={table} columnClasses={{ inRangeIncome: "text-right", lifetimeIncome: "text-right", actions: "text-right" }} />
        <TablePagination table={table} />
        {total === 0 && (
          <div className="px-4 py-6 text-13 text-ink/55">
            {search || !empty ? "No customers match this search." : "No customers yet. Add one, then pick them when recording income."}
          </div>
        )}
      </Panel>
    </div>
  );
}
