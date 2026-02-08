"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RetryJobButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function retry() {
    if (loading) return;
    setLoading(true);

    try {
      const response = await fetch("/api/jobs/retry", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ jobId }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to retry job");
        return;
      }

      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button type="button" onClick={retry} disabled={loading}>
      {loading ? "Retrying..." : "Retry"}
    </button>
  );
}
