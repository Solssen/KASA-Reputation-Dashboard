"use client";

import { useState } from "react";

type ImportResponse = {
  inserted: number;
  updated: number;
  skipped: number;
  totalParsed: number;
};

export default function ImportPage() {
  const [status, setStatus] = useState<string>("");
  const [result, setResult] = useState<ImportResponse | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("Uploading...");
    setResult(null);

    const formData = new FormData(event.currentTarget);
    const response = await fetch("/api/hotels/import", {
      method: "POST",
      body: formData,
    });

    const payload = (await response.json().catch(() => ({}))) as Partial<ImportResponse> & { error?: string };

    if (!response.ok) {
      setStatus(`Failed: ${payload.error ?? "Unknown error"}`);
      return;
    }

    setResult({
      inserted: payload.inserted ?? 0,
      updated: payload.updated ?? 0,
      skipped: payload.skipped ?? 0,
      totalParsed: payload.totalParsed ?? 0,
    });
    setStatus("Import complete.");
    event.currentTarget.reset();
  }

  return (
    <section className="card">
      <h1>Import Properties</h1>
      <p className="small">
        Upload CSV/XLSX with headers <code>Name</code> and <code>City</code>. Optional headers: <code>State</code>, <code>Website</code>.
      </p>
      <p className="small">Header matching is case-insensitive and supports sheets with blank rows before the real header.</p>

      <form onSubmit={handleSubmit} className="grid" style={{ maxWidth: 520 }}>
        <input type="file" name="file" accept=".csv,.xlsx,.xls" required />
        <div className="actions">
          <button type="submit">Import</button>
        </div>
      </form>

      {status ? <p>{status}</p> : null}
      {result ? (
        <p>
          Inserted {result.inserted}, Updated {result.updated}, Skipped {result.skipped}, Parsed {result.totalParsed}.
        </p>
      ) : null}
    </section>
  );
}
