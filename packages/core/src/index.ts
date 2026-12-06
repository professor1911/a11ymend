export { DEFAULT_TAGS, DEFAULT_TIMEOUT_MS, DEFAULT_VIEWPORT, DISCLAIMER, THIRD_PARTY_SELECTORS } from "./constants";
export type { ImageFacts } from "./fixhints";
export { addImageFixHints, classifyImage } from "./fixhints";
export { elementPattern, fingerprint, groupIssues, sortIssues, summarize, wcagCriteria } from "./normalize";
export { CSP_BLOCKED_MESSAGE, launchBrowser, resolveConfig, scan } from "./scan";
export { pageKey, resolveTarget } from "./target";
export type {
  FixHint,
  FixType,
  Impact,
  Issue,
  IssueGroup,
  ScanConfig,
  ScanErrorCode,
  ScanOptions,
  ScanResult,
  ScanStep,
  ScanSummary,
} from "./types";
export { IMPACTS, ScanError } from "./types";
export { VERSION } from "./version";
