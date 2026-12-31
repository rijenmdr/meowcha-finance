import "server-only";
import { CUSTOMER_SORTS } from "@/constants/table-sorts";
import type { Customer, CustomerOption } from "@/models/customer";
import type { PickerPage } from "@/models/picker";
import { dateRange } from "@/lib/helpers/date-filter";
import { pickerArgs, toPickerPage } from "@/lib/helpers/picker-page";
import { parseTableQuery } from "@/lib/helpers/table-params";
import { pagedRpc, rpc } from "@/lib/supabase/rpc";
import { fmtDate } from "@/lib/utils/format-date";
import { fmtMoney } from "@/lib/utils/format-money";
import { plural } from "@/lib/utils/plural";

export async function searchCustomers(search: string, page: number): Promise<PickerPage<CustomerOption>> {
  const rows = await rpc<CustomerOption[]>("search_customers", pickerArgs(search, page));
  return toPickerPage(rows, (row) => ({ id: row.id, name: row.name, company: row.company }));
}

interface CustomerList {
  total: number;
  customer_count: number;
  income: number;
  linked_income: number;
  top_customer: string | null;
  rows: {
    id: string;
    name: string;
    company: string;
    email: string;
    phone: string;
    notes: string;
    joined_date: string;
    in_range: number;
    lifetime: number;
    payment_count: number;
    last_date: string | null;
    order_count: number;
  }[];
}

export async function getCustomersPage(params: URLSearchParams) {
  const { start, end } = dateRange(params);
  const search = (params.get("q") ?? "").trim();
  const { result, query } = await pagedRpc<CustomerList>(
    "list_customers",
    { p_start: start, p_end: end, p_search: search || null },
    parseTableQuery(params, CUSTOMER_SORTS, { sort: "lastDate", desc: true }),
  );
  const rows = result.rows.map((c) => ({
    id: c.id,
    name: c.name,
    company: c.company || "—",
    contact: [c.email, c.phone].filter(Boolean).join(" · ") || "—",
    customer: { id: c.id, name: c.name, company: c.company, email: c.email, phone: c.phone, notes: c.notes } satisfies Customer,
    joinedDate: c.joined_date,
    joinedDisplay: fmtDate(c.joined_date),
    inRangeIncome: c.in_range,
    inRangeDisplay: fmtMoney(c.in_range),
    lifetimeIncome: c.lifetime,
    lifetimeDisplay: fmtMoney(c.lifetime),
    lastDate: c.last_date ?? "",
    lastDisplay: c.last_date ? fmtDate(c.last_date) : "—",
    paymentsLabel: plural(c.payment_count, "payment"),
    orderCount: c.order_count,
  }));

  return {
    rows,
    query,
    search,
    total: result.total,
    customersEmpty: result.customer_count === 0,
    customerCountDisplay: String(result.customer_count),
    customerIncomeDisplay: fmtMoney(result.linked_income),
    unlinkedIncomeDisplay: fmtMoney(result.income - result.linked_income),
    topCustomerDisplay: result.top_customer ?? "—",
  };
}
