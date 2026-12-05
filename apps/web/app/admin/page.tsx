import type { Metadata } from "next";
import { config } from "../../lib/config";
import { hostOf, seconds, utc } from "../../lib/format";
import { app } from "../../lib/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const DAY = 24 * 60 * 60 * 1000;

/** Protected by HTTP Basic Auth in proxy.ts. */
export default function Admin() {
  const { store, queue } = app();
  const now = Date.now();
  const day = store.counts(now - DAY);
  const recent = store.recentScans(50);
  const failures = store.failures(50);
  const rules = store.topRules(now - config.retentionDays * DAY, 20);
  const reports = store.recentFeedback(50);
  const q = queue.stats;

  return (
    <>
      <h1>Admin</h1>
      <p>
        Last 24 hours: {day.total} scans · {day.done} done · {day.failed} failed · queue: {q.running} running,{" "}
        {q.waiting}/{q.maxWaiting} waiting
      </p>

      <h2>Recent scans</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">time</th>
              <th scope="col">url</th>
              <th scope="col">status</th>
              <th scope="col" className="num">
                time taken
              </th>
              <th scope="col" className="num">
                issues
              </th>
            </tr>
          </thead>
          <tbody>
            {recent.map((s) => (
              <tr key={s.id}>
                <td>{utc(s.createdAt)}</td>
                <td>
                  <a href={`/scans/${s.id}`}>{hostOf(s.url)}</a>
                </td>
                <td className={s.status === "failed" ? "alert" : undefined}>{s.status}</td>
                <td className="num">{seconds(s.durationMs)}</td>
                <td className="num">{s.total ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {recent.length === 0 && <p>No scans yet.</p>}

      <h2>Failures</h2>
      {failures.length === 0 ? (
        <p>No failures.</p>
      ) : (
        <ol className="issue-list">
          {failures.map((s) => (
            <li key={s.id} className="issue">
              <p>
                {utc(s.createdAt)} · <a href={`/scans/${s.id}`}>{hostOf(s.url)}</a> · step: {s.errorStep} · code:{" "}
                {s.errorCode}
              </p>
              <pre className="wrap-code">
                <code>{s.errorMessage}</code>
              </pre>
              {s.errorStack && (
                <details>
                  <summary>Stack trace</summary>
                  <pre className="wrap-code">
                    <code>{s.errorStack}</code>
                  </pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}

      <h2>Top rules, last {config.retentionDays} days</h2>
      {rules.length === 0 ? (
        <p>No finished scans yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">rule</th>
                <th scope="col" className="num">
                  issues
                </th>
                <th scope="col" className="num">
                  scans
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.ruleId}>
                  <td>{r.ruleId}</td>
                  <td className="num">{r.issues}</td>
                  <td className="num">{r.scans}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Wrong-result reports</h2>
      {reports.length === 0 ? (
        <p>No reports yet.</p>
      ) : (
        <ol className="issue-list">
          {reports.map((r) => (
            <li key={r.id} className="issue">
              <p>
                {utc(r.createdAt)} · <a href={`/scans/${r.scanId}`}>{hostOf(r.url)}</a> · rule: {r.ruleId} ·
                fingerprint: <code>{r.fingerprint}</code>
              </p>
              <p>{r.comment ? `Comment: ${r.comment}` : "No comment"}</p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
