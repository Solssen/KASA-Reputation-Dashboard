"use client";

import { useEffect, useState } from "react";

type Props = {
  hotelName: string;
  platformLabel: string;
  summaryText: string;
  rangeLabel: string;
  createdAtIso: string;
};

export default function ViewAnalysisButton(props: Props) {
  const [open, setOpen] = useState(false);
  const createdAtText = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(props.createdAtIso));

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        View Analysis
      </button>
      {open ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`${props.platformLabel} analysis for ${props.hotelName}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h3>Review Analysis</h3>
              <button type="button" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
            <p className="small">
              {props.hotelName} | {props.platformLabel}
            </p>
            <p className="small">Range: {props.rangeLabel}</p>
            <p className="small">Generated: {createdAtText}</p>
            <div className="modal-body">
              <pre>{props.summaryText}</pre>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
