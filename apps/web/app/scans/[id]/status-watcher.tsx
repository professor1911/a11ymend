"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Polls the scan status and refreshes the server-rendered page when it changes.
 * The status line itself is a role="status" region, so changes are announced.
 */
export function StatusWatcher({ id, status, position }: { id: string; status: string; position: number | null }) {
  const router = useRouter();
  const last = useRef(`${status}:${position}`);

  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/scans/${id}`, { cache: "no-store" });
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { status: string; queuePosition: number | null };
        const key = `${data.status}:${data.queuePosition}`;
        if (key !== last.current) {
          last.current = key;
          router.refresh();
        }
        if (data.status === "done" || data.status === "failed") clearInterval(timer);
      } catch {
        // network hiccup: try again on the next tick
      }
    }, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [id, router]);

  return (
    <noscript>
      <p>
        javascript is off: <a href={`/scans/${id}`}>reload this page</a> to check again.
      </p>
    </noscript>
  );
}
