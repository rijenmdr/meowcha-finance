import { EyeIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/shared/spinner";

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

export function DeleteButton({
  onClick,
  disabled,
  loading,
}: {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      onClick={onClick}
      disabled={disabled || loading}
      aria-label={loading ? "Deleting" : "Delete"}
      aria-busy={loading || undefined}
    >
      {loading ? <Spinner /> : <Trash2Icon strokeWidth={1.5} />}
    </Button>
  );
}
