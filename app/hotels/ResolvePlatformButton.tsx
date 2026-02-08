"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function ResolvePlatformButton({
  hotelId,
  platformLabel,
  platformValue,
}: {
  hotelId: string;
  platformLabel: string;
  platformValue: "BOOKING" | "TRIPADVISOR" | "EXPEDIA" | "AIRBNB" | "GOOGLE_MAPS";
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState(`Resolve ${platformLabel}`);

  async function run() {
    if (loading) {
      return;
    }

    setLoading(true);
    setLabel("Queueing...");

    try {
      const response = await fetch("/api/jobs/resolve-platform", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          hotelId,
          platform: platformValue,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; jobId?: string };
      if (!response.ok || !payload.jobId) {
        alert(payload.error ?? "Resolve failed");
        setLabel(`Resolve ${platformLabel}`);
        return;
      }

      const timeoutAt = Date.now() + 10 * 60 * 1000;
      while (Date.now() < timeoutAt) {
        await sleep(2000);

        const statusResponse = await fetch(`/api/jobs/status?jobId=${encodeURIComponent(payload.jobId)}`, {
          method: "GET",
          cache: "no-store",
        });

        if (!statusResponse.ok) {
          continue;
        }

        const statusPayload = (await statusResponse.json().catch(() => ({}))) as {
          job?: { status?: string; error?: string | null };
        };
        const status = statusPayload.job?.status;

        if (status === "completed") {
          setLabel("Resolved");
          router.refresh();
          return;
        }

        if (status === "failed_terminal") {
          alert(statusPayload.job?.error ?? "Resolve failed");
          setLabel(`Resolve ${platformLabel}`);
          return;
        }

        if (status === "retry_scheduled") {
          setLabel("Retry scheduled...");
        } else if (status === "running") {
          setLabel("Resolving...");
        } else {
          setLabel("Queueing...");
        }
      }

      alert("Resolve job is still running. Refresh in a moment.");
      setLabel(`Resolve ${platformLabel}`);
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
