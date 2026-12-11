import { flexRender, type Header, type Row, type Table as TanStackTable } from "@tanstack/react-table";
import { isValidElement } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

// Column headers are SortableHeader elements, so the plain label is its `title` prop.
function columnLabel<TData>(header: Header<TData, unknown>) {
  const rendered = typeof header.column.columnDef.header === "function" ? header.column.columnDef.header(header.getContext()) : header.column.columnDef.header;
  if (isValidElement<{ title?: string }>(rendered) && rendered.props.title) return rendered.props.title;
  return typeof rendered === "string" ? rendered : header.column.id;
}

function SortControl<TData>({ table }: { table: TanStackTable<TData> }) {
  const headers = table.getHeaderGroups()[0]?.headers.filter((header) => header.column.getCanSort()) ?? [];
  const sorted = table.getState().sorting[0];
  if (headers.length === 0) return null;

  return (
    <div className="flex items-center gap-2 border-b border-line-soft px-3 py-2">
      <label htmlFor="card-sort" className="text-11 text-ink/60">
        Sort by
      </label>
      <NativeSelect id="card-sort" size="sm" value={sorted?.id ?? ""} onChange={(e) => table.setSorting([{ id: e.target.value, desc: sorted?.desc ?? true }])} className="w-auto min-w-0 flex-1 text-ink">
        {!sorted && <NativeSelectOption value="">Default</NativeSelectOption>}
        {headers.map((header) => (
          <NativeSelectOption key={header.id} value={header.column.id}>
            {columnLabel(header)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="button" variant="outline" size="icon-sm" disabled={!sorted} aria-label={sorted?.desc ? "Sorted descending, switch to ascending" : "Sorted ascending, switch to descending"} onClick={() => sorted && table.setSorting([{ id: sorted.id, desc: !sorted.desc }])}>
        {sorted?.desc === false ? <ArrowUpIcon /> : <ArrowDownIcon />}
      </Button>
    </div>
  );
}

function RowCard<TData>({ row, labels }: { row: Row<TData>; labels: Record<string, string> }) {
  const cells = row.getVisibleCells();
  const actions = cells.find((cell) => cell.column.id === "actions");

  return (
    <li className="flex flex-col gap-2 border-b border-line-soft px-3 py-3">
      {cells
        .filter((cell) => cell !== actions)
        .map((cell) => (
          <div key={cell.id} className="flex items-start justify-between gap-4 text-14">
            <span className="flex-none pt-0.5 text-11 tracking-wider text-ink/55 uppercase">{labels[cell.column.id]}</span>
            <div className="min-w-0 text-right [&_*]:whitespace-normal">{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
          </div>
        ))}
      {actions && <div className="flex justify-end border-t border-line-soft pt-1.5">{flexRender(actions.column.columnDef.cell, actions.getContext())}</div>}
    </li>
  );
}

// The phone's replacement for DataTable: one card per row, built from the same
// columns, with a sort control standing in for the hidden column headers.
export function DataCardList<TData>({ table }: { table: TanStackTable<TData> }) {
  const labels = Object.fromEntries((table.getHeaderGroups()[0]?.headers ?? []).map((header) => [header.column.id, columnLabel(header)]));

  return (
    <div>
      <SortControl table={table} />
      <ul className="m-0 list-none p-0">
        {table.getRowModel().rows.map((row) => (
          <RowCard key={row.id} row={row} labels={labels} />
        ))}
      </ul>
    </div>
  );
}
