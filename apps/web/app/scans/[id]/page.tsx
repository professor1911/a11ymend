import type { Issue, IssueGroup, ScanResult } from "@a11ymend/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadCore } from "../../../lib/core";
import { FIX_LABEL, hostOf, IMPACT_ORDER, isUrgent, plural, seconds, utc } from "../../../lib/format";
import { trustedHelpUrl } from "../../../lib/safe-url";
import { getScanView, type ScanView } from "../../../lib/service";
import { wcagName, wcagUrl } from "../../../lib/wcag";
import { ReportWrong } from "./report-wrong";
import { StatusWatcher } from "./status-watcher";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** Elements shown per group. The JSON download always has all of them. */
const MAX_ISSUES_PER_GROUP = 25;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = getScanView((await params).id);
  return {
    title: view ? `Results for ${hostOf(view.url)}` : "Scan not found",
    robots: { index: false, follow: false },
  };
}

export default async function ScanPage({ params }: Props) {
  const { id } = await params;
  const view = getScanView(id);
  if (!view) notFound();
  const pending = view.status === "queued" || view.status === "running";

  return (
    <>
      <header className="result-head">
        <p className="eyebrow">Results for</p>
        <h1 className="result-url" title={view.url}>
          {hostOf(view.url)}
        </h1>
        <p role="status" className="status">
          {statusLine(view)}
        </p>
        {view.status === "done" && view.result && (
          <p className="meta">
            {utc(view.result.scannedAt)} · {seconds(view.durationMs)} ·{" "}
            <a href={`/api/scans/${id}/report.json`} download={`a11ymend-${id}.json`}>
              Download JSON
            </a>
          </p>
        )}
      </header>

      {pending && (
        <>
          <p>This page updates by itself. Scans take up to 30 seconds.</p>
          <StatusWatcher id={id} status={view.status} position={view.position} />
        </>
      )}

      {view.status === "failed" && (
        <>
          <p className="form-error">{sentence(view.publicError)}</p>
          <p>
            <a href="/">Scan another page</a>
          </p>
        </>
      )}

      {view.status === "done" && view.result && (
        <Results id={id} result={view.result} reviewGroups={(await loadCore()).groupIssues(view.result.needsReview)} />
      )}
    </>
  );
}

function statusLine(view: ScanView): string {
  switch (view.status) {
    case "queued":
      return view.position ? `Queued: ${view.position} of ${view.maxQueued} waiting` : "Queued";
    case "running":
      return "Scanning…";
    case "done":
      return "Scan finished.";
    case "failed":
      return "Scan failed.";
  }
}

function sentence(text: string | null): string {
  if (!text) return "";
  const t = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function Results({ id, result, reviewGroups }: { id: string; result: ScanResult; reviewGroups: IssueGroup[] }) {
  const { summary } = result;
  return (
    <>
      <p className="counts">
        {IMPACT_ORDER.map((impact, i) => (
          <span key={impact}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <span className={isUrgent(impact) && summary.byImpact[impact] > 0 ? "urgent" : undefined}>
              <span className="num">{summary.byImpact[impact]}</span> {impact}
            </span>
          </span>
        ))}
      </p>

      <section aria-labelledby="issues">
        <h2 id="issues">Issues</h2>
        {summary.total === 0 ? (
          <p>No automatically detectable issues for the selected rules. Manual testing is still needed.</p>
        ) : (
          <>
            <p className="note">
              {plural(summary.total, "issue")} in {plural(result.groups.length, "group")}. Open a group to see each
              element.
            </p>
            <div className="groups">
              {result.groups.map((group) => (
                <Group key={group.key} id={id} group={group} issues={result.issues} />
              ))}
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="review">
        <h2 id="review">Needs manual review</h2>
        {result.needsReview.length === 0 ? (
          <p>Nothing was flagged for manual review.</p>
        ) : (
          <>
            <p className="note">
              axe-core couldn't decide these on its own, for example text over an image. Check each one by hand. They
              aren't counted as issues.
            </p>
            <div className="groups">
              {reviewGroups.map((group) => (
                <Group key={group.key} id={id} group={group} issues={result.needsReview} />
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

function Group({ id, group, issues }: { id: string; group: IssueGroup; issues: Issue[] }) {
  const byFingerprint = new Map(issues.map((i) => [i.fingerprint, i]));
  const members = group.fingerprints.map((f) => byFingerprint.get(f)).filter((i): i is Issue => !!i);
  const shown = members.slice(0, MAX_ISSUES_PER_GROUP);
  const docs = trustedHelpUrl(group.helpUrl);
  // axe: "Fix any of the following:\n  condition\n  condition" -> lead line + list
  const [howToLead, ...howToItems] = (members[0]?.failureSummary ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <details className="group">
      <summary>
        <span className="group-title">
          <span className="rule">{group.ruleId}</span>
          <span className="fix">{FIX_LABEL[group.fixType] ?? group.description}</span>
        </span>
        <span className={`num${isUrgent(group.impact) ? " urgent" : ""}`}>{group.count}</span>
      </summary>
      <div className="group-body">
        <p className="note links">
          Impact: <span className={isUrgent(group.impact) ? "urgent" : undefined}>{group.impact}</span>
          {group.wcag.length > 0 && (
            <>
              {" · WCAG "}
              {group.wcag.map((c, i) => (
                <span key={c}>
                  {i > 0 && ", "}
                  <a href={wcagUrl(c)} title={wcagName(c)}>
                    {c}
                  </a>
                </span>
              ))}
            </>
          )}
          {docs && (
            <>
              {" · "}
              <a href={docs}>Rule docs</a>
            </>
          )}
        </p>
        {howToLead && <p>{howToLead}</p>}
        {howToItems.length > 0 && (
          <ul>
            {howToItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
        {group.suggestion && (
          <p>
            Fix: <code>{group.suggestion}</code>
          </p>
        )}
        <ol className="elements">
          {shown.map((issue) => (
            <li key={issue.fingerprint}>
              <code className="selector">{issue.selector}</code>
              {/* Focusable so keyboard users can scroll long snippets sideways (WCAG 2.1.1). */}
              {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard-reachable */}
              <pre tabIndex={0}>
                <code>{issue.html}</code>
              </pre>
              {issue.fix && <p className="note">Why: {issue.fix.reason}</p>}
              <ReportWrong scanId={id} fingerprint={issue.fingerprint} ruleId={issue.ruleId} />
            </li>
          ))}
        </ol>
        {members.length > shown.length && (
          <p className="note">{members.length - shown.length} more in the JSON download.</p>
        )}
      </div>
    </details>
  );
}
