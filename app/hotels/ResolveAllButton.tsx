"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function ResolveAllButton({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("Resolve All (Queue)");

  async function run() {
    if (loading) {
      return;
    }

    setLoading(true);
    setLabel("Queueing...");

    try {
      const response = await fetch("/api/listings/resolve-all", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ hotelId }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; jobIds?: Array<string | number> };
      if (!response.ok) {
        alert(payload.error ?? "Unable to enqueue resolve-all");
        setLabel("Resolve All (Queue)");
        return;
      }

      const jobIds = (payload.jobIds ?? []).map((value) => String(value));
      if (jobIds.length === 0) {
        alert("Resolve jobs queued.");
        router.refresh();
        return;
      }

      const timeoutAt = Date.now() + 15 * 60 * 1000;
      while (Date.now() < timeoutAt) {
        await sleep(2200);

        const statuses = await Promise.all(
          jobIds.map(async (jobId) => {
            const statusResponse = await fetch(`/api/jobs/status?jobId=${encodeURIComponent(jobId)}`, {
              method: "GET",
              cache: "no-store",
            });
            if (!statusResponse.ok) {
              return null;
            }

            const statusPayload = (await statusResponse.json().catch(() => ({}))) as { job?: { status?: string } };
            return statusPayload.job?.status ?? null;
          }),
        );

        const completed = statuses.filter((status) => status === "completed").length;
        const terminalFailed = statuses.filter((status) => status === "failed_terminal").length;
        setLabel(`Resolving ${completed}/${jobIds.length}`);

        if (completed + terminalFailed >= jobIds.length) {
          router.refresh();
          return;
        }
      }

      alert("Resolve jobs are still running. Refresh in a moment.");
      setLabel("Resolve All (Queue)");
    } finally {
      setLoading(false);
    }
  }

  return (
    <button type="button" onClick={run} disabled={loading}>
      {loading ? <span className="spinner" aria-hidden="true" /> : null}
      {label}
    </button>
  );
}
