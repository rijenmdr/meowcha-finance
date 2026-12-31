import "server-only";
import { PAYMENT_STATUS_CLASSES, PAYMENT_STATUS_LABELS } from "@/constants/payment-status";
import { DEFAULT_PRODUCT_WEIGHT_KG } from "@/constants/product";
import { ORDER_SORTS, REQUEST_SORTS } from "@/constants/table-sorts";
import type { DeliveryProviderKind } from "@/enums/delivery-provider-kind";
import type { OrderStatus } from "@/enums/order-status";
import type { PathaoDeliveryStatus } from "@/enums/pathao-delivery-status";
import type { PathaoStatus } from "@/enums/pathao-status";
import type { PaymentStatus } from "@/enums/payment-status";
import type { Order, ParentOrder, ParentOrderPage } from "@/models/order";
import { dateRange } from "@/lib/helpers/date-filter";
import { orderStatusCells } from "@/lib/helpers/order-status-cells";
import { pathaoState } from "@/lib/helpers/pathao-state";
import { parseOrdersTab, parseTableQuery } from "@/lib/helpers/table-params";
import { pagedRpc, rpc } from "@/lib/supabase/rpc";
import { toVariantOption } from "./product";
import { getSupabase } from "@/lib/supabase/server";
import { fmtDate } from "@/lib/utils/format-date";
import { fmtMoney, roundMoney } from "@/lib/utils/format-money";
import { plural } from "@/lib/utils/plural";

const PARENT_ORDER_PAGE_SIZE = 10;

interface ParentOrderList {
  total: number;
  rows: {
    id: string;
    order_number: string;
    order_date: string;
    customer_id: string;
    customer_name: string;
    delivery_charge: number;
    delivery_location: string | null;
    delivery_provider_id: string | null;
    payment_method_id: string | null;
    note: string | null;
    advance_amount: number | null;
  }[];
}

function toParentOrder(row: ParentOrderList["rows"][number]): ParentOrder {
  return {
    id: row.id,
    orderNumber: row.order_number,
    orderDate: row.order_date,
    customerId: row.customer_id,
    customerName: row.customer_name,
    deliveryCharge: row.delivery_charge,
    deliveryLocation: row.delivery_location,
    deliveryProviderId: row.delivery_provider_id,
    paymentMethodId: row.payment_method_id,
    note: row.note,
    advanceAmount: row.advance_amount,
  };
}

// The request editor's parent-order picker: processing orders, one page at a time.
export async function searchParentOrders(search: string, page: number): Promise<ParentOrderPage> {
  const result = await rpc<ParentOrderList>("search_parent_orders", {
    p_search: search || null,
    p_limit: PARENT_ORDER_PAGE_SIZE,
    p_offset: (page - 1) * PARENT_ORDER_PAGE_SIZE,
  });
  return { rows: result.rows.map(toParentOrder), hasMore: page * PARENT_ORDER_PAGE_SIZE < result.total };
}

interface AdvanceHolderRow {
  total_price: number;
  transactions: { amount: number; is_advance: boolean }[] | null;
}

function advanceOf(row: AdvanceHolderRow): number {
  return (row.transactions ?? []).filter((t) => t.is_advance).reduce((sum, t) => sum + t.amount, 0);
}

// A linked request's order, as the picker would show it: the advance is the
// order's own plus its open linked requests' shares.
async function getParentOrder(id: string): Promise<ParentOrder | null> {
  const db = getSupabase();
  const [{ data: row, error }, { data: holders, error: holdersError }] = await Promise.all([
    db
      .from("orders")
      .select("id, order_number, order_date, customer_id, delivery_charge, delivery_location, delivery_provider_id, payment_method_id, note, customers (name)")
      .eq("id", id)
      .maybeSingle(),
    db
      .from("orders")
      .select("total_price, transactions (amount, is_advance)")
      .or(`id.eq.${id},and(parent_order_id.eq.${id},order_status.eq.requested)`),
  ]);
  if (error) throw new Error(error.message);
  if (holdersError) throw new Error(holdersError.message);
  if (!row) return null;
  const customer = row.customers as unknown as { name: string } | null;
  const advance = roundMoney((holders ?? []).reduce((sum, holder: AdvanceHolderRow) => sum + advanceOf(holder), 0));
  return toParentOrder({ ...row, customer_name: customer?.name ?? "", advance_amount: advance > 0 ? advance : null });
}

interface OrderItemRow {
  id: string;
  variant_id: string | null;
  item_name: string;
  item_details: string;
  quantity: number;
  sub_total: number;
  weight_kg: number | null;
  stock_tracked: boolean;
  from_request_number: string | null;
  product_variants: { options: Record<string, string>; price: number; quantity: number; products: { name: string; option_names: string[] } } | null;
}

// One order with its items and advance payment, for the order editor.
export async function getOrder(id: string): Promise<Order | null> {
  const db = getSupabase();
  const [{ data: row, error }, { data: advance, error: advanceError }, { data: pending, error: pendingError }] = await Promise.all([
    db
      .from("orders")
      .select(
        "id, order_number, customer_id, order_date, order_status, sub_total, delivery_charge, delivery_location, delivery_provider_id, payment_method_id, total_price, amount_paid, payment_status, requested_date, note, parent_order_id, recipient_name, recipient_phone, recipient_city_id, recipient_city_name, recipient_zone_id, recipient_zone_name, recipient_area_id, recipient_area_name, pathao_status, pathao_error, pathao_consignment_id, pathao_delivery_fee, pathao_attempted_at, pathao_delivery_status, pathao_status_updated_at, pathao_invoice_id, pathao_paid_at, pathao_collected_amount, customers (name, phone), delivery_providers (kind), order_items (id, variant_id, item_name, item_details, quantity, sub_total, weight_kg, stock_tracked, from_request_number, product_variants (options, price, quantity, products (name, option_names)))",
      )
      .eq("id", id)
      .maybeSingle(),
    db.from("transactions").select("id, date, amount, category_id, channel_id").eq("order_id", id).eq("is_advance", true).maybeSingle(),
    db
      .from("orders")
      .select("order_number, total_price, transactions (amount, is_advance)")
      .eq("parent_order_id", id)
      .eq("order_status", "requested")
      .order("order_number"),
  ]);
  if (error) throw new Error(error.message);
  if (advanceError) throw new Error(advanceError.message);
  if (pendingError) throw new Error(pendingError.message);
  if (!row) return null;
  const items = (row.order_items ?? []) as unknown as OrderItemRow[];
  const linked: AdvanceHolderRow[] = pending ?? [];
  const customer = row.customers as unknown as { name: string; phone: string | null } | null;
  const providerKind = (row.delivery_providers as unknown as { kind: DeliveryProviderKind } | null)?.kind ?? null;
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerId: row.customer_id,
    customerName: customer?.name ?? "",
    recipient: {
      name: row.recipient_name ?? customer?.name ?? "",
      phone: row.recipient_phone ?? customer?.phone ?? "",
      cityId: row.recipient_city_id,
      cityName: row.recipient_city_name,
      zoneId: row.recipient_zone_id,
      zoneName: row.recipient_zone_name,
      areaId: row.recipient_area_id,
      areaName: row.recipient_area_name,
    },
    pathao: {
      ...pathaoState({
        orderStatus: row.order_status,
        providerKind,
        status: row.pathao_status,
        consignmentId: row.pathao_consignment_id,
        error: row.pathao_error,
        attemptedAt: row.pathao_attempted_at,
        deliveryStatus: row.pathao_delivery_status,
        statusUpdatedAt: row.pathao_status_updated_at,
        invoiceId: row.pathao_invoice_id,
        paidAt: row.pathao_paid_at,
        collectedAmount: row.pathao_collected_amount,
      }),
      deliveryFee: row.pathao_delivery_fee,
    },
    orderDate: row.order_date,
    status: row.order_status,
    items: items.map((item) => ({
      id: item.id,
      variantId: item.variant_id,
      isCustom: item.variant_id === null,
      itemName: item.item_name,
      itemDetails: item.item_details,
      quantity: item.quantity,
      subTotal: item.sub_total,
      weightKg: item.variant_id === null ? (item.weight_kg ?? DEFAULT_PRODUCT_WEIGHT_KG) : null,
      stockTracked: item.stock_tracked,
      fromRequestNumber: item.from_request_number,
      variant: item.product_variants
        ? {
            ...toVariantOption({
              id: item.variant_id!,
              name: item.product_variants.products.name,
              option_names: item.product_variants.products.option_names,
              options: item.product_variants.options,
              price: item.product_variants.price,
              quantity: item.product_variants.quantity,
            }),
            label: item.item_details ? `${item.item_name} · ${item.item_details}` : item.item_name,
          }
        : null,
    })),
    subTotal: row.sub_total,
    stockTracked: items.filter((item) => item.from_request_number === null && item.variant_id !== null).every((item) => item.stock_tracked),
    deliveryCharge: row.delivery_charge,
    deliveryLocation: row.delivery_location,
    deliveryProviderId: row.delivery_provider_id,
    paymentMethodId: row.payment_method_id,
    totalPrice: row.total_price,
    amountPaid: row.amount_paid,
    paymentStatus: row.payment_status,
    requestedDate: row.requested_date,
    note: row.note,
    advance: advance
      ? { id: advance.id, date: advance.date, amount: advance.amount, categoryId: advance.category_id, channelId: advance.channel_id }
      : null,
    parentOrder: row.parent_order_id ? await getParentOrder(row.parent_order_id) : null,
    pendingRequestNumbers: (pending ?? []).map((request) => request.order_number),
    linkedRequests: {
      total: roundMoney(linked.reduce((sum, request) => sum + request.total_price, 0)),
      advance: roundMoney(linked.reduce((sum, request) => sum + advanceOf(request), 0)),
    },
  };
}

// The Orders tab's status filter. Requests have their own tab.
const ORDER_FILTER_STATUSES: readonly OrderStatus[] = ["processing", "ready_for_delivery", "out_for_delivery", "delivered", "cancelled"];

interface OrderList {
  total: number;
  order_count: number;
  revenue: number;
  balance_due: number;
  open_count: number;
  pending_count: number;
  request_value: number;
  advance_total: number;
  rows: {
    id: string;
    order_number: string;
    order_date: string;
    order_status: OrderStatus;
    requested_date: string | null;
    note: string | null;
    delivery_charge: number;
    delivery_location: string | null;
    total_price: number;
    amount_paid: number;
    payment_status: PaymentStatus;
    customer_name: string;
    delivery_provider_name: string | null;
    payment_method_name: string | null;
    delivery_provider_kind: DeliveryProviderKind | null;
    pathao_status: PathaoStatus | null;
    pathao_error: string | null;
    pathao_consignment_id: string | null;
    pathao_attempted_at: string | null;
    pathao_delivery_status: PathaoDeliveryStatus | null;
    pathao_status_updated_at: string | null;
    pathao_invoice_id: string | null;
    pathao_paid_at: string | null;
    pathao_collected_amount: number | null;
    parent_order_number: string | null;
    items: { quantity: number; from_request_number: string | null; item_name: string; item_details: string }[];
    pending_request_numbers: string[];
    tracked_units: number;
    payment_count: number;
    advance_amount: number | null;
    last_payment: { category_id: string; channel_id: string | null } | null;
  }[];
}

export async function getOrdersPage(params: URLSearchParams) {
  const tab = parseOrdersTab(params);
  const isRequests = tab === "requests";
  const { start, end } = dateRange(params);
  const search = (params.get("q") ?? "").trim();
  const orderStatus = params.get("orderStatus");
  const paymentStatus = params.get("paymentStatus");
  const filterOrderStatus: OrderStatus | "all" =
    !isRequests && ORDER_FILTER_STATUSES.includes(orderStatus as OrderStatus) ? (orderStatus as OrderStatus) : "all";
  const filterPaymentStatus: PaymentStatus | "all" =
    !isRequests && (paymentStatus === "paid" || paymentStatus === "partially_paid") ? paymentStatus : "all";
  const { result, query } = await pagedRpc<OrderList>(
    "list_orders",
    {
      p_tab: tab,
      p_start: start,
      p_end: end,
      p_search: search || null,
      p_order_status: filterOrderStatus === "all" ? null : filterOrderStatus,
      p_payment_status: filterPaymentStatus === "all" ? null : filterPaymentStatus,
    },
    isRequests
      ? parseTableQuery(params, REQUEST_SORTS, { sort: "requestedDate", desc: false })
      : parseTableQuery(params, ORDER_SORTS, { sort: "orderDate", desc: true }),
  );

  return {
    tab,
    query,
    search,
    filterOrderStatus,
    filterPaymentStatus,
    total: result.total,
    orderCountDisplay: String(result.order_count),
    orderRevenueDisplay: fmtMoney(result.revenue),
    orderBalanceDueDisplay: fmtMoney(result.balance_due),
    openOrderCountDisplay: String(result.open_count),
    pendingRequestCountDisplay: String(result.pending_count),
    requestValueDisplay: fmtMoney(result.request_value),
    advanceTotalDisplay: fmtMoney(result.advance_total),
    rows: result.rows.map((o) => {
      const units = o.items.reduce((a, i) => a + i.quantity, 0);
      const due = o.total_price - o.amount_paid;
      const isRequest = o.order_status === "requested";
      const isCancelled = o.order_status === "cancelled";
      return {
        id: o.id,
        orderNumber: o.order_number,
        orderDate: o.order_date,
        dateDisplay: fmtDate(o.order_date),
        requestedDate: o.requested_date,
        requestedDisplay: o.requested_date ? fmtDate(o.requested_date) : null,
        note: o.note,
        isRequest,
        fromRequest: !isRequest && o.requested_date !== null,
        parentOrderNumber: o.parent_order_number,
        pendingRequestNumbers: o.pending_request_numbers,
        pendingRequestsLabel: o.pending_request_numbers.length > 0 ? plural(o.pending_request_numbers.length, "pending request") : null,
        canEdit: !isCancelled,
        customer: o.customer_name,
        deliveryLocation: o.delivery_location,
        deliveryProvider: o.delivery_provider_name,
        paymentMethod: o.payment_method_name,
        itemsSummary: o.items
          .map((i) => {
            const made = i.from_request_number ? " (made to order)" : "";
            const details = i.item_details ? ` · ${i.item_details}` : "";
            return `${i.quantity} × ${i.item_name}${details}${made}`;
          })
          .join(", "),
        unitsLabel: plural(units, "unit"),
        totalPrice: o.total_price,
        totalDisplay: fmtMoney(o.total_price),
        deliveryCharge: o.delivery_charge,
        deliveryDisplay: o.delivery_charge > 0 ? "incl. " + fmtMoney(o.delivery_charge) + " delivery" : null,
        amountPaid: o.amount_paid,
        paidDisplay: fmtMoney(o.amount_paid),
        dueAmount: due,
        dueDisplay: o.payment_status === "paid" ? null : fmtMoney(due) + " due",
        ...orderStatusCells(o.order_status, o.pending_request_numbers.length > 0),
        paymentStatus: PAYMENT_STATUS_LABELS[o.payment_status],
        paymentStatusClass: PAYMENT_STATUS_CLASSES[o.payment_status],
        // A request holds only its advance (edited in the editor), and a cancelled order takes no payments.
        canRecordPayment: !isRequest && !isCancelled && o.payment_status !== "paid",
        paymentCount: o.payment_count,
        pathao: pathaoState({
          orderStatus: o.order_status,
          providerKind: o.delivery_provider_kind,
          status: o.pathao_status,
          consignmentId: o.pathao_consignment_id,
          error: o.pathao_error,
          attemptedAt: o.pathao_attempted_at,
          deliveryStatus: o.pathao_delivery_status,
          statusUpdatedAt: o.pathao_status_updated_at,
          invoiceId: o.pathao_invoice_id,
          paidAt: o.pathao_paid_at,
          collectedAmount: o.pathao_collected_amount,
        }),
        trackedUnits: o.tracked_units,
        advanceAmount: o.advance_amount,
        advanceDisplay: o.advance_amount !== null ? fmtMoney(o.advance_amount) : "—",
        paymentTarget: {
          orderId: o.id,
          orderNumber: o.order_number,
          totalPrice: o.total_price,
          amountPaid: o.amount_paid,
          categoryId: o.last_payment?.category_id ?? null,
          channelId: o.last_payment?.channel_id ?? null,
        },
      };
    }),
  };
}
