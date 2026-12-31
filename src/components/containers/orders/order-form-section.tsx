import type { ReactNode } from "react";
import { Panel } from "@/components/shared/panel";

const iconBoxClass = "flex size-7 shrink-0 items-center justify-center border border-accent-300 bg-accent-50 text-accent-700";

// One titled block of the order editor, so related fields read as a group.
export function OrderFormSection({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Panel className="p-5 sm:p-6">
      <section className="flex min-w-0 flex-col gap-4">
        <header className="flex items-start gap-3">
          <span aria-hidden="true" className={iconBoxClass}>
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="font-condensed text-17 leading-tight font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-12 leading-normal text-ink/60">{description}</p>}
          </div>
        </header>
        <div className="flex min-w-0 flex-col gap-4 border-t border-line-soft pt-4">{children}</div>
      </section>
    </Panel>
  );
}
