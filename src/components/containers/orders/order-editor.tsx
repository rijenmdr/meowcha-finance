"use client";

import { useId } from "react";
import { Link2Icon, PackageIcon, StickyNoteIcon, TruckIcon, UserRoundIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "@/components/shared/panel";
import { useLookups } from "@/hooks/use-lookups";
import { useOrderForm } from "@/hooks/use-order-form";
import { pathaoQuoteInput } from "@/lib/helpers/pathao-quote-input";
import type { OrderEditorMode } from "@/enums/order-editor-mode";
import type { Order } from "@/models/order";
import { OrderDeliveryFields } from "./order-delivery-fields";
import { OrderDetailsFields } from "./order-details-fields";
import { OrderEditorHeader } from "./order-editor-header";
import { OrderFormSection } from "./order-form-section";
import { OrderItemsFields } from "./order-items-fields";
import { OrderParentField } from "./order-parent-field";
import { OrderPathaoStatus } from "./order-pathao-status";
import { OrderPaymentFields } from "./order-payment-fields";
import { OrderSummary } from "./order-summary";

const iconClass = "size-3.5";

// order is loaded by the page on the server; null when new, or when the id matched nothing.
export function OrderEditor({ mode, order }: { mode: OrderEditorMode; order: Order | null }) {
  const fieldId = useId();
  const form = useOrderForm(mode, order);
  const { parent } = form;
  const { deliveryProviderOptions } = useLookups();
  // A linked request mirrors its order's recipient, so it has no fields of its own.
  const isPathao = !parent && deliveryProviderOptions.some((p) => p.id === form.providerId && p.kind === "pathao");

  if (!form.isNew && !order) {
    return (
      <Panel className="p-6">
        <div className="font-condensed text-20 font-semibold">Order not found</div>
        <div className="mt-2 text-13 text-ink/60">That order may have been deleted or the link is stale.</div>
        <Button type="button" variant="outline" onClick={form.goBack} className="mt-4">
          Back to orders
        </Button>
      </Panel>
    );
  }

  const showParentSection = form.isRequest && (form.canPickParent || parent !== null);
  const pathao = isPathao
    ? {
        recipient: form.recipient,
        quote:
          !form.readOnly && !order?.pathao.consignmentId
            ? {
                input: pathaoQuoteInput(form.recipient.value, [...form.orderItems.orderLines, ...form.orderItems.toMake]),
                onUseFee: (fee: number) => form.setDeliveryCharge(String(fee)),
              }
            : null,
      }
    : null;
  const advance = !form.readOnly && !parent
    ? {
        payment: form.advance,
        isRequest: form.isRequest,
        amount: form.advanceAmount,
        maxAmount: form.maxAdvance,
        onAmountChange: form.setAdvanceAmount,
      }
    : null;

  let paymentDescription = form.isRequest
    ? "How the request is paid and any advance taken now."
    : "How the order is paid and any advance taken with it.";
  if (parent) paymentDescription = "Mirrors the parent order's payment method.";
  if (form.readOnly) paymentDescription = "Payment method recorded on this order.";

  return (
    <form onSubmit={form.handleSubmit} className="grid gap-4.5 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-4.5">
        <Panel className="p-5 sm:p-6">
          <OrderEditorHeader mode={mode} order={order} pending={form.pending} onBack={form.goBack} />
          {form.error && <FieldError className="mt-4 border border-error/30 bg-error/5 px-3 py-2.5">{form.error}</FieldError>}
        </Panel>

        <fieldset disabled={form.pending || form.readOnly} className="flex min-w-0 flex-col gap-4.5">
          {showParentSection && (
            <OrderFormSection
              icon={<Link2Icon className={iconClass} strokeWidth={1.5} />}
              title="Parent order"
              description={parent ? "This request follows the linked order." : "Link this request to a processing order, or leave it standalone."}
            >
              <OrderParentField canPick={form.canPickParent} parent={parent} onChange={form.setParent} />
            </OrderFormSection>
          )}

          <OrderFormSection
            icon={<UserRoundIcon className={iconClass} strokeWidth={1.5} />}
            title={form.isRequest ? "Request details" : "Order details"}
            description={form.isRequest ? "Who the request is for and when it was asked for." : "Who the order is for, its dates and current status."}
          >
            {/* Keyed so the uncontrolled fields pick up the chosen order's values. */}
            <OrderDetailsFields
              key={parent?.id ?? "own"}
              mode={mode}
              order={order}
              parent={parent}
              statusLock={form.statusLock}
              onCustomerPick={form.recipient.prefill}
            />
          </OrderFormSection>

          <OrderFormSection
            icon={<PackageIcon className={iconClass} strokeWidth={1.5} />}
            title="Items"
            description={form.isRequest ? "Products and custom items the customer is asking for." : "Products and custom items on this order."}
          >
            <OrderItemsFields orderItems={form.orderItems} tracksStock={form.tracksStock} isRequest={form.isRequest} />
          </OrderFormSection>

          <OrderFormSection
            icon={<TruckIcon className={iconClass} strokeWidth={1.5} />}
            title="Delivery"
            description="Where the order goes, how it's sent and what delivery costs."
          >
            <OrderDeliveryFields
              key={parent?.id ?? "own"}
              order={order}
              parent={parent}
              deliveryCharge={form.deliveryCharge}
              onChange={{ provider: form.setProviderId, charge: form.setDeliveryCharge }}
              pathao={pathao}
            />
          </OrderFormSection>

          <OrderFormSection
            icon={<WalletIcon className={iconClass} strokeWidth={1.5} />}
            title="Payment"
            description={paymentDescription}
          >
            <OrderPaymentFields key={parent?.id ?? "own"} order={order} parent={parent} advance={advance} />
          </OrderFormSection>

          <OrderFormSection
            icon={<StickyNoteIcon className={iconClass} strokeWidth={1.5} />}
            title="Notes"
            description={form.isRequest ? "What the customer asked for, timing, anything to remember." : "Anything to remember about this order."}
          >
            <Field>
              <FieldLabel htmlFor={`${fieldId}-note`}>Note (optional)</FieldLabel>
              <Textarea
                key={parent?.id ?? "own"}
                id={`${fieldId}-note`}
                name="note"
                maxLength={2000}
                defaultValue={(parent ?? order)?.note ?? ""}
                disabled={!!parent}
                placeholder="Add a note…"
              />
            </Field>
          </OrderFormSection>
        </fieldset>
      </div>

      <aside className="flex min-w-0 flex-col gap-4.5 xl:sticky xl:top-4 xl:self-start">
        <OrderSummary
          isRequest={form.isRequest}
          totals={form.totals}
          paidValue={form.paidValue}
          balanceDue={form.balanceDue}
          links={{ toMakeTotal: form.toMakeTotal, parent, requestsAdvance: form.requestsAdvance }}
        />
        {order && <OrderPathaoStatus order={order} />}
      </aside>
    </form>
  );
}
