/** Rules from robots.txt that apply to a11ymend. */
export interface RobotsRules {
  /** True if the path (with query) may be visited. */
  isAllowed(pathAndQuery: string): boolean;
  /** Sitemap URLs listed in the file. */
  sitemaps: string[];
}

interface Rule {
  allow: boolean;
  pattern: string;
  regex: RegExp;
}

export const ALLOW_ALL: RobotsRules = { isAllowed: () => true, sitemaps: [] };

function toRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/**
 * Parse robots.txt (RFC 9309). Uses the groups for `agent` (a11ymend) if there are any, otherwise
 * the `*` groups. The longest matching rule wins; on a tie, Allow wins. Rules with `*` and `$` work.
 */
export function parseRobots(text: string, agent = "a11ymend"): RobotsRules {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  const sitemaps: string[] = [];
  let current: { agents: string[]; rules: Rule[] } | undefined;
  let lastWasAgent = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const field = (m[1] ?? "").toLowerCase();
    const value = (m[2] ?? "").trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === "sitemap") {
      if (value) sitemaps.push(value);
    } else if ((field === "allow" || field === "disallow") && current && value) {
      current.rules.push({ allow: field === "allow", pattern: value, regex: toRegex(value) });
    }
  }

  const name = agent.toLowerCase();
  const own = groups.filter((g) => g.agents.some((a) => a.split("/")[0]?.trim() === name));
  const matched = own.length ? own : groups.filter((g) => g.agents.includes("*"));
  const rules = matched.flatMap((g) => g.rules);

  return {
    sitemaps,
    isAllowed(pathAndQuery: string) {
      let best: Rule | undefined;
      for (const rule of rules) {
        if (!rule.regex.test(pathAndQuery)) continue;
        if (
          !best ||
          rule.pattern.length > best.pattern.length ||
          (rule.pattern.length === best.pattern.length && rule.allow)
        ) {
          best = rule;
        }
      }
      return best ? best.allow : true;
    },
  };
}
