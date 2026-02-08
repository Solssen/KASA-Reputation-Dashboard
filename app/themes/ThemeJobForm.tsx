"use client";

import { useState } from "react";

type PlatformValue = "GOOGLE_MAPS" | "BOOKING" | "TRIPADVISOR" | "EXPEDIA" | "AIRBNB";

type Props = {
  hotels: { id: string; name: string; city: string }[];
  groups: { id: string; name: string }[];
  defaultHotelId?: string;
  defaultGroupId?: string;
  defaultPlatform: PlatformValue | "ALL";
  defaultStart: string;
  defaultEnd: string;
};

const PLATFORM_OPTIONS: Array<PlatformValue | "ALL"> = ["ALL", "BOOKING", "TRIPADVISOR", "EXPEDIA", "AIRBNB", "GOOGLE_MAPS"];

export default function ThemeJobForm(props: Props) {
  const [hotelId, setHotelId] = useState(props.defaultHotelId ?? "");
  const [groupId, setGroupId] = useState(props.defaultGroupId ?? "");
  const [platform, setPlatform] = useState<PlatformValue | "ALL">(props.defaultPlatform);
  const [start, setStart] = useState(props.defaultStart);
  const [end, setEnd] = useState(props.defaultEnd);
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!hotelId && !groupId) {
      alert("Select a property or group.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/themes/summarize", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          hotelId: hotelId || undefined,
          groupId: groupId || undefined,
          platform,
          rangeStart: `${start}T00:00:00.000Z`,
          rangeEnd: `${end}T23:59:59.999Z`,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        alert(payload.error ?? "Unable to enqueue theme job");
        return;
      }

      alert("Theme summary job queued.");
      window.location.reload();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-2">
      <div>
        <label className="small">Property (optional)</label>
        <select value={hotelId} onChange={(event) => setHotelId(event.target.value)}>
          <option value="">All properties</option>
          {props.hotels.map((hotel) => (
            <option key={hotel.id} value={hotel.id}>
              {hotel.name} ({hotel.city})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="small">Group (optional)</label>
        <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>
          <option value="">All groups</option>
          {props.groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="small">Platform</label>
        <select value={platform} onChange={(event) => setPlatform(event.target.value as PlatformValue | "ALL") }>
          {PLATFORM_OPTIONS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="small">Start Date</label>
        <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
      </div>
      <div>
        <label className="small">End Date</label>
        <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
      </div>
      <div className="inline" style={{ alignItems: "flex-end" }}>
        <button type="button" onClick={submit} disabled={loading}>
          {loading ? "Queueing..." : "Queue Theme Summary"}
        </button>
      </div>
    </div>
  );
}
