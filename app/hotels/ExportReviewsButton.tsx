"use client";

import { useState } from "react";

export default function ExportReviewsButton({ listingId }: { listingId: string }) {
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");

  function download() {
    const url = `/api/reviews/export?listingId=${encodeURIComponent(listingId)}&format=${format}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="inline" style={{ gap: "0.25rem" }}>
      <select
        value={format}
        onChange={(event) => setFormat(event.target.value as "csv" | "xlsx")}
        style={{ minWidth: "76px", width: "76px", padding: "0.25rem" }}
      >
        <option value="csv">CSV</option>
        <option value="xlsx">XLSX</option>
      </select>
      <button type="button" onClick={download}>
        Export Reviews
      </button>
    </div>
  );
}