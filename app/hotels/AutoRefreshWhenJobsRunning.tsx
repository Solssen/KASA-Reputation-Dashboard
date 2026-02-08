"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

type Props = {
  enabled: boolean;
  intervalMs?: number;
};

export default function AutoRefreshWhenJobsRunning({ enabled, intervalMs = 3000 }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!enabled) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    const runRefresh = () => {
      startTransition(() => {
        router.refresh();
      });
    };

    // Immediate kick so UI reflects state quickly after enqueue.
    runRefresh();
    intervalRef.current = setInterval(runRefresh, intervalMs);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, intervalMs, router, startTransition]);

  return null;
}

