"use client";

import { useId } from "react";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";

interface NotificationSwitchRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function NotificationSwitchRow({ label, description, checked, disabled, onChange }: NotificationSwitchRowProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  return (
    <Field orientation="horizontal" className="items-center justify-between gap-4">
      <FieldContent>
        <FieldLabel htmlFor={id} className="text-13 font-medium text-ink">
          {label}
        </FieldLabel>
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      </FieldContent>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-describedby={descriptionId} />
    </Field>
  );
}
