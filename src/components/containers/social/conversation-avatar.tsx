/* eslint-disable @next/next/no-img-element -- Meta CDN URLs vary by host, so next/image can't allow-list them */
export function ConversationAvatar({ name, src }: { name: string; src: string | null }) {
  if (src) {
    return <img src={src} alt="" referrerPolicy="no-referrer" className="size-9 shrink-0 bg-ink/10 object-cover" />;
  }
  return (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center bg-ink/10 font-condensed text-14 font-semibold text-ink/60">
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
