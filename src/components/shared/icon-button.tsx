import { EyeIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function EditButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} disabled={disabled} aria-label="Edit" className="mr-1">
      <PencilIcon strokeWidth={1.5} />
    </Button>
  );
}

export function ViewButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} disabled={disabled} aria-label="View" className="mr-1">
      <EyeIcon strokeWidth={1.5} />
    </Button>
  );
}

export function DeleteButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} disabled={disabled} aria-label="Delete">
      <Trash2Icon strokeWidth={1.5} />
    </Button>
  );
}
