"use client";

import { useState } from "react";

export default function CreateGroupForm() {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ name }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to create group");
        return;
      }

      setName("");
      window.location.reload();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="inline" style={{ alignItems: "flex-end" }}>
      <div style={{ minWidth: "240px" }}>
        <label className="small">Group name</label>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Coastal Portfolio" />
      </div>
      <button type="submit" disabled={loading}>
        {loading ? "Creating..." : "Create Group"}
      </button>
    </form>
  );
}