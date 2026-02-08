"use client";

import { useState } from "react";

export default function LockListingForm({ listingId, initialUrl }: { listingId: string; initialUrl?: string | null }) {
  const [listingUrl, setListingUrl] = useState(initialUrl ?? "");
  const [lock, setLock] = useState(true);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!lock) {
      alert("Lock toggle must be enabled for this action.");
      return;
    }

    if (!listingUrl.trim()) {
      alert("Please enter a listing URL.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/listings/lock", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          listingId,
          listingUrl,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to lock listing");
        return;
      }

      window.location.reload();
    } finally {
      setLoading(false);
    }
  }

  async function disregard() {
    const confirmed = window.confirm(
      "Disregard this listing? It will be marked as ignored and shown as a red X on the properties table.",
    );
    if (!confirmed) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/listings/disregard", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          listingId,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to disregard listing");
        return;
      }

      window.location.reload();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid" style={{ gap: "0.4rem" }}>
      <input
        value={listingUrl}
        onChange={(event) => setListingUrl(event.target.value)}
        placeholder="https://..."
      />
      <label className="inline small">
        <input
          type="checkbox"
          checked={lock}
          onChange={(event) => setLock(event.target.checked)}
          style={{ width: "auto" }}
        />
        Lock listing
      </label>
      <button type="submit" disabled={loading}>
        {loading ? "Saving..." : "Save URL + Lock"}
      </button>
      <button
        type="button"
        disabled={loading}
        onClick={disregard}
        style={{ background: "#b42318", color: "#ffffff", borderColor: "#b42318" }}
      >
        {loading ? "Saving..." : "Disregard"}
      </button>
    </form>
  );
}
