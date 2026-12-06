"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A code box with a "Copy" button in the top-right corner.
 *
 * The button only renders once JavaScript runs (so there's never a button that does nothing).
 * If the Clipboard API is unavailable or refused, the code is selected instead so people can
 * press Ctrl+C. The result is announced through a status region for screen-reader users.
 */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("");
  const codeRef = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setReady(true);
    return () => clearTimeout(timer.current);
  }, []);

  function selectCode() {
    const node = codeRef.current;
    const selection = window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setStatus("Copied to clipboard");
    } catch {
      selectCode();
      setCopied(false);
      setStatus("Couldn't copy automatically. The commands are selected: press Ctrl+C (or ⌘C) to copy.");
    }
    timer.current = setTimeout(() => {
      setCopied(false);
      setStatus("");
    }, 2500);
  }

  return (
    <div className={ready ? "code-block has-copy" : "code-block"}>
      <pre className="wrap-code">
        <code ref={codeRef}>{code}</code>
      </pre>
      {ready && (
        <button type="button" className="copy-button" onClick={copy} aria-label={copied ? "Copied" : `Copy ${label}`}>
          {copied ? "Copied" : "Copy"}
        </button>
      )}
      <span role="status" className="visually-hidden">
        {status}
      </span>
    </div>
  );
}
