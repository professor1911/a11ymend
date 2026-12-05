"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const INTERVAL_MS = 2000;
/** Scans end within 30 s plus queue time; stop asking after this. */
const GIVE_UP_MS = 3 * 60 * 1000;

/**
 * Polls the scan status and refreshes the server-rendered page when it changes.
 * Skips polls while the tab is hidden, and stops after GIVE_UP_MS.
 * The status line itself is a role="status" region, so changes are announced.
 */
export function StatusWatcher({ id, status, position }: { id: string; status: string; position: number | null }) {
  const router = useRouter();
  const last = useRef(`${status}:${position}`);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    let stopped = false;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > GIVE_UP_MS) {
        clearInterval(timer);
        setGaveUp(true);
        return;
      }
      if (document.hidden) return;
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
    }, INTERVAL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [id, router]);

  if (gaveUp) {
    return (
      <p>
        stopped checking. <a href={`/scans/${id}`}>reload this page</a> to see the latest status.
      </p>
    );
  }
  return (
    <noscript>
      <p>
        javascript is off: <a href={`/scans/${id}`}>reload this page</a> to check again.
      </p>
    </noscript>
  );
}
