import type { Issue, IssueGroup, ScanResult } from "@a11ymend/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadCore } from "../../../lib/core";
import { FIX_LABEL, hostOf, IMPACT_ORDER, isUrgent, plural, seconds, utc } from "../../../lib/format";
import { trustedHelpUrl } from "../../../lib/safe-url";
import { getScanView, type ScanView } from "../../../lib/service";
import { wcagName, wcagUrl } from "../../../lib/wcag";
import { Bracketed, Rule } from "../../ui";
import { ReportWrong } from "./report-wrong";
import { StatusWatcher } from "./status-watcher";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** Issues shown per group before "…n more". The JSON download always has all of them. */
const MAX_ISSUES_PER_GROUP = 25;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = getScanView((await params).id);
  return {
    title: view ? `results: ${hostOf(view.url)}` : "scan not found",
    robots: { index: false, follow: false },
  };
}

export default async function ScanPage({ params }: Props) {
  const { id } = await params;
  const view = getScanView(id);
  if (!view) notFound();

  return (
    <>
      <h1>scan results</h1>
      <p>
        <span className="prompt" aria-hidden="true">
          ${" "}
        </span>
        a11ymend scan {view.url}
      </p>
      <p role="status" className="status">
        {statusLine(view)}
      </p>
      {(view.status === "queued" || view.status === "running") && <Pending id={id} view={view} />}
      {view.status === "failed" && <Failed view={view} />}
      {view.status === "done" && view.result && (
        <Results id={id} result={view.result} reviewGroups={(await loadCore()).groupIssues(view.result.needsReview)} />
      )}
    </>
  );
}

function statusLine(view: ScanView): string {
  switch (view.status) {
    case "queued":
      return view.position ? `[queued ${view.position}/${view.maxQueued}]` : "[queued]";
    case "running":
      return "[scanning…]";
    case "done":
      return `[done ${seconds(view.durationMs)}]`;
    case "failed":
      return `[failed${view.durationMs ? ` ${seconds(view.durationMs)}` : ""}]`;
  }
}

function Pending({ id, view }: { id: string; view: ScanView }) {
  return (
    <>
      <p>this page updates by itself when the scan is done. scans take up to 30 seconds.</p>
      <StatusWatcher id={id} status={view.status} position={view.position} />
    </>
  );
}

function Failed({ view }: { view: ScanView }) {
  return (
    <>
      <p className="alert">error: {view.publicError}</p>
      <p>
        <a href="/">
          <Bracketed>scan another page</Bracketed>
        </a>
      </p>
    </>
  );
}

function Results({ id, result, reviewGroups }: { id: string; result: ScanResult; reviewGroups: IssueGroup[] }) {
  const { summary } = result;
  return (
    <>
      <p>
        {utc(result.scannedAt)} · axe-core {result.tool.axeVersion} · rules: {result.config.tags.join(", ")}
      </p>
      <p>
        <a href={`/api/scans/${id}/report.json`} download={`a11ymend-${id}.json`}>
          <Bracketed>download json</Bracketed>
        </a>
      </p>
      <p>
        <strong>note:</strong> {result.disclaimer}
      </p>

      <Rule />
      <h2>summary</h2>
      <dl className="counts">
        {IMPACT_ORDER.map((impact) => (
          <div key={impact}>
            <dt className={isUrgent(impact) && summary.byImpact[impact] > 0 ? "alert" : undefined}>{impact}</dt>
            <dd>{summary.byImpact[impact]}</dd>
          </div>
        ))}
        <dt>total</dt>
        <dd>{summary.total}</dd>
        <dt>needs review</dt>
        <dd>{result.needsReview.length}</dd>
      </dl>

      <Rule />
      <h2>issues</h2>
      {summary.total === 0 ? (
        <p className="ok">no automatically detectable issues for the selected rules. manual testing is still needed.</p>
      ) : (
        <>
          <p>
            {plural(summary.total, "issue")} in {plural(result.groups.length, "group")}. open a group to see each
            element.
          </p>
          {result.groups.map((group) => (
            <Group key={group.key} id={id} group={group} issues={result.issues} />
          ))}
        </>
      )}

      <Rule />
      <h2>needs manual review</h2>
      {result.needsReview.length === 0 ? (
        <p>nothing flagged for manual review.</p>
      ) : (
        <>
          <p>
            axe could not decide these on its own, for example text over an image. check each one by hand; they are not
            counted as issues.
          </p>
          {reviewGroups.map((group) => (
            <Group key={group.key} id={id} group={group} issues={result.needsReview} />
          ))}
        </>
      )}
    </>
  );
}

function Group({ id, group, issues }: { id: string; group: IssueGroup; issues: Issue[] }) {
  const byFingerprint = new Map(issues.map((i) => [i.fingerprint, i]));
  const members = group.fingerprints.map((f) => byFingerprint.get(f)).filter((i): i is Issue => !!i);
  const shown = members.slice(0, MAX_ISSUES_PER_GROUP);
  const label = FIX_LABEL[group.fixType];
  return (
    <details>
      <summary>
        <span className={isUrgent(group.impact) ? "alert" : undefined}>{group.impact.padEnd(8, "\u00a0")}</span>{" "}
        {group.ruleId}
        {label ? ` · ${label}` : ""} · {group.count}×
      </summary>
      <div className="group-body">
        <p>{group.description}</p>
        {group.wcag.length > 0 && (
          <p>
            wcag:{" "}
            {group.wcag.map((c, i) => (
              <span key={c}>
                {i > 0 && ", "}
                <a href={wcagUrl(c)}>
                  {c} {wcagName(c)}
                </a>
              </span>
            ))}
          </p>
        )}
        {trustedHelpUrl(group.helpUrl) && (
          <p>
            rule docs: <a href={trustedHelpUrl(group.helpUrl) as string}>{group.ruleId} on deque university</a>
          </p>
        )}
        {group.suggestion && (
          <p>
            fix: <code>{group.suggestion}</code>
          </p>
        )}
        {group.patterns.length > 1 && (
          <>
            <p>element patterns:</p>
            <ul>
              {group.patterns.map((p) => (
                <li key={p.pattern}>
                  {p.count}× <code>{p.pattern}</code>
                </li>
              ))}
            </ul>
          </>
        )}
        <ol className="issue-list">
          {shown.map((issue, n) => (
            <li key={issue.fingerprint} className="issue">
              <p>
                {n + 1}/{group.count} · selector: <code>{issue.selector}</code>
              </p>
              <pre>
                <code>{issue.html}</code>
              </pre>
              {issue.failureSummary && <p>{issue.failureSummary.replace(/\s*\n\s*/g, " · ")}</p>}
              {issue.fix && <p>why: {issue.fix.reason}</p>}
              <ReportWrong scanId={id} fingerprint={issue.fingerprint} ruleId={issue.ruleId} />
            </li>
          ))}
        </ol>
        {members.length > shown.length && <p>…{members.length - shown.length} more in the json download.</p>}
      </div>
    </details>
  );
}
