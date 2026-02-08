"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshTwice(router: ReturnType<typeof useRouter>) {
  router.refresh();
  await sleep(1200);
  router.refresh();
}

export default function AnalyzeReviewsButton({ listingId }: { listingId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("Review Analysis");
  const [progress, setProgress] = useState(0);

  async function run() {
    if (loading) {
      return;
    }

    setLoading(true);
    setLabel("Queueing...");
    setProgress(8);

    try {
      const response = await fetch("/api/themes/analyze-listing", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ listingId }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; jobId?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to queue review analysis");
        setLabel("Review Analysis");
        setProgress(0);
        return;
      }

      if (!payload.jobId) {
        setLabel("Review Analysis");
        setProgress(0);
        return;
      }

      const startTime = Date.now();
      const timeoutMs = 12 * 60 * 1000;
      const timeoutAt = Date.now() + 12 * 60 * 1000;
      while (Date.now() < timeoutAt) {
        const elapsed = Date.now() - startTime;
        const pct = Math.min(95, 15 + Math.round((elapsed / timeoutMs) * 80));
        setProgress(pct);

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
          setProgress(100);
          setLabel("Analysis Complete");
          await refreshTwice(router);
          return;
        }

        if (status === "failed_terminal") {
          alert(statusPayload.job?.error ?? "Review analysis failed");
          setLabel("Review Analysis");
          setProgress(0);
          return;
        }

        if (status === "retry_scheduled") {
          setLabel("Retry scheduled...");
        } else if (status === "running") {
          setLabel("Analyzing...");
        } else {
          setLabel("Queueing...");
        }
      }

      alert("Analysis job is still running. Check Themes page shortly.");
      setLabel("Review Analysis");
      setProgress(0);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="job-progress-wrap">
      <button type="button" onClick={run} disabled={loading}>
        {loading ? <span className="spinner" aria-hidden="true" /> : null}
        {label}
      </button>
      {loading ? (
        <div className="job-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}
    </div>
  );
}
