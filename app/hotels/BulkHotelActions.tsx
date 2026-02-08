"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type GroupOption = {
  id: string;
  name: string;
};

function queryCheckboxes() {
  if (typeof document === "undefined") {
    return [] as HTMLInputElement[];
  }

  return Array.from(document.querySelectorAll<HTMLInputElement>(".hotel-select-checkbox"));
}

function selectedHotelIds() {
  return queryCheckboxes()
    .filter((checkbox) => checkbox.checked)
    .map((checkbox) => checkbox.value);
}

function setAllChecked(checked: boolean) {
  for (const checkbox of queryCheckboxes()) {
    checkbox.checked = checked;
  }
}

export default function BulkHotelActions({
  groups,
  totalHotels,
}: {
  groups: GroupOption[];
  totalHotels: number;
}) {
  const router = useRouter();
  const [selectedCount, setSelectedCount] = useState(0);
  const [loading, setLoading] = useState<
    null | "resolveSelected" | "resolveAll" | "assignGroup" | "createGroup" | "exportCsv" | "exportXlsx"
  >(null);
  const [groupOptions, setGroupOptions] = useState(groups);
  const [targetGroupId, setTargetGroupId] = useState(groups[0]?.id ?? "");
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  useEffect(() => {
    const onChange = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }

      if (!target.classList.contains("hotel-select-checkbox")) {
        return;
      }

      setSelectedCount(selectedHotelIds().length);
    };

    setSelectedCount(selectedHotelIds().length);
    document.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("change", onChange);
    };
  }, []);

  const allSelected = useMemo(() => totalHotels > 0 && selectedCount >= totalHotels, [selectedCount, totalHotels]);

  async function resolveSelected() {
    const hotelIds = selectedHotelIds();
    if (hotelIds.length === 0) {
      alert("Select at least one property first.");
      return;
    }

    setLoading("resolveSelected");
    try {
      const response = await fetch("/api/hotels/bulk-resolve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "selected",
          hotelIds,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; queuedHotels?: number; queuedJobs?: number };
      if (!response.ok) {
        alert(payload.error ?? "Unable to queue selected resolve jobs");
        return;
      }

      alert(`Queued ${payload.queuedJobs ?? 0} resolve jobs for ${payload.queuedHotels ?? 0} properties.`);
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function resolveAll() {
    setLoading("resolveAll");
    try {
      const response = await fetch("/api/hotels/bulk-resolve", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          scope: "all",
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; queuedHotels?: number; queuedJobs?: number };
      if (!response.ok) {
        alert(payload.error ?? "Unable to queue resolve jobs for all properties");
        return;
      }

      alert(`Queued ${payload.queuedJobs ?? 0} resolve jobs for ${payload.queuedHotels ?? 0} properties.`);
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function assignToGroup() {
    const hotelIds = selectedHotelIds();
    if (hotelIds.length === 0) {
      alert("Select at least one property first.");
      return;
    }

    if (!targetGroupId) {
      alert("Select a group first.");
      return;
    }

    setLoading("assignGroup");
    try {
      const response = await fetch("/api/hotels/bulk-assign-group", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          groupId: targetGroupId,
          hotelIds,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string; inserted?: number };
      if (!response.ok) {
        alert(payload.error ?? "Unable to assign selected properties to group");
        return;
      }

      alert(`Group assignment completed. New links inserted: ${payload.inserted ?? 0}.`);
      router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function createGroup() {
    const name = newGroupName.trim();
    if (!name) {
      alert("Enter a group name.");
      return;
    }

    setLoading("createGroup");
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          name,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        group?: { id: string; name: string };
      };
      if (!response.ok || !payload.group) {
        alert(payload.error ?? "Unable to create group");
        return;
      }

      const next = [...groupOptions];
      if (!next.some((group) => group.id === payload.group?.id)) {
        next.push(payload.group);
        next.sort((a, b) => a.name.localeCompare(b.name));
      }

      setGroupOptions(next);
      setTargetGroupId(payload.group.id);
      setNewGroupName("");
      setShowCreateGroup(false);
    } finally {
      setLoading(null);
    }
  }

  async function exportSelected(format: "csv" | "xlsx") {
    const hotelIds = selectedHotelIds();
    if (hotelIds.length === 0) {
      alert("Select at least one property first.");
      return;
    }

    setLoading(format === "csv" ? "exportCsv" : "exportXlsx");
    try {
      const response = await fetch("/api/hotels/export-summary", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          hotelIds,
          format,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        alert(payload.error ?? "Unable to export selected properties");
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = filenameMatch?.[1] ?? `properties-selected-summary.${format}`;

      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="card" style={{ marginBottom: "0.75rem" }}>
      <div className="inline" style={{ gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          onClick={() => {
            setAllChecked(!allSelected);
            setSelectedCount(!allSelected ? totalHotels : 0);
          }}
        >
          {allSelected ? "Unselect All" : "Select All"}
        </button>

        <span className="small">Selected: {selectedCount}</span>

        <button type="button" onClick={resolveSelected} disabled={loading !== null}>
          {loading === "resolveSelected" ? "Queueing..." : "Resolve Selected"}
        </button>

        <button type="button" onClick={resolveAll} disabled={loading !== null}>
          {loading === "resolveAll" ? "Queueing..." : "Resolve All"}
        </button>

        <button type="button" onClick={() => exportSelected("csv")} disabled={loading !== null}>
          {loading === "exportCsv" ? "Exporting..." : "Export Selected CSV"}
        </button>

        <button type="button" onClick={() => exportSelected("xlsx")} disabled={loading !== null}>
          {loading === "exportXlsx" ? "Exporting..." : "Export Selected XLSX"}
        </button>

        <select value={targetGroupId} onChange={(event) => setTargetGroupId(event.target.value)} style={{ minWidth: "220px" }}>
          <option value="">Select group...</option>
          {groupOptions.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>

        <button type="button" onClick={assignToGroup} disabled={loading !== null || !targetGroupId}>
          {loading === "assignGroup" ? "Saving..." : "Send to Group"}
        </button>

        <button type="button" onClick={() => setShowCreateGroup((prev) => !prev)}>
          {showCreateGroup ? "Cancel New Group" : "Make New Group"}
        </button>
      </div>

      {showCreateGroup ? (
        <div className="inline" style={{ gap: "0.5rem", marginTop: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
          <input
            value={newGroupName}
            onChange={(event) => setNewGroupName(event.target.value)}
            placeholder="New group name"
            style={{ maxWidth: "320px" }}
          />
          <button type="button" onClick={createGroup} disabled={loading !== null}>
            {loading === "createGroup" ? "Creating..." : "Save Group"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
