"use client";

import { useState } from "react";

export default function AssignHotelForm({
  groupId,
  hotels,
}: {
  groupId: string;
  hotels: { id: string; name: string; city: string }[];
}) {
  const [hotelId, setHotelId] = useState(hotels[0]?.id ?? "");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hotelId) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/groups/${groupId}/hotels`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({ hotelId }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to assign property");
        return;
      }

      window.location.reload();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="inline" style={{ marginTop: "0.5rem", flexWrap: "wrap" }}>
      <select value={hotelId} onChange={(event) => setHotelId(event.target.value)} style={{ minWidth: "260px" }}>
        {hotels.map((hotel) => (
          <option key={hotel.id} value={hotel.id}>
            {hotel.name} ({hotel.city})
          </option>
        ))}
      </select>
      <button type="submit" disabled={loading || hotels.length === 0}>
        {loading ? "Assigning..." : "Assign Property"}
      </button>
    </form>
  );
}
