"use client";

export default function LocalDateTime({ iso }: { iso: string }) {
  const date = new Date(iso);
  const formatted = Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(date);

  return (
    <time dateTime={iso} suppressHydrationWarning>
      {formatted}
    </time>
  );
}
