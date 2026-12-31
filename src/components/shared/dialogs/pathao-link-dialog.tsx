"use client";

import { useId } from "react";
import { useSubmitPathaoLink } from "@/hooks/mutations/use-order-mutations";
import { useDialogStore } from "@/stores/use-dialog-store";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DialogOverlay } from "./dialog-overlay";

// Attaches an existing Pathao parcel to an order that was booked outside the app.
export function PathaoLinkDialog() {
  const submitLink = useSubmitPathaoLink();
  const target = useDialogStore((state) => state.pathaoLinkTarget);
  const id = useId();
  if (!target) return null;

  function handleSubmit(fd: FormData) {
    return submitLink(String(fd.get("consignmentId") || ""));
  }

  return (
    <DialogOverlay
      title={`Link Pathao parcel · ${target.orderNumber}`}
      description="Attach an existing Pathao consignment ID to this order. No new parcel is created."
      className="max-w-110"
      onSubmit={handleSubmit}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-consignment`}>Consignment ID</FieldLabel>
        <Input
          id={`${id}-consignment`}
          type="text"
          name="consignmentId"
          required
          maxLength={100}
          autoComplete="off"
          pattern="[A-Za-z0-9_-]+"
          placeholder="e.g. D7A0F2"
        />
        <FieldDescription>Find it in the Pathao merchant panel. Its current status is fetched when you link it.</FieldDescription>
      </Field>
    </DialogOverlay>
  );
}
