import type { Page } from "playwright";
import type { FixHint, Issue } from "./types";

/** What the browser knows about an image flagged by `image-alt`. */
export interface ImageFacts {
  /** File name of the image (no folders, no query string), e.g. "blank_5x5.gif". */
  fileName: string;
  /** Size on the page in CSS pixels. */
  renderedWidth: number;
  renderedHeight: number;
  /** Size of the image file in pixels; 0 if it did not load. */
  naturalWidth: number;
  naturalHeight: number;
  /** width/height attributes, if set. */
  widthAttr: number | null;
  heightAttr: number | null;
  /** The image is the only content of a link or button, so it names that control. */
  onlyContentOfControl: boolean;
}

/** Images this small (in either direction) are spacers, borders or lines, not content. */
const MAX_DECORATIVE_PX = 5;

/** File names typical of layout images: spacer.gif, blank_5x5.gif, border-top.png, line.jpg … */
const DECORATIVE_NAME =
  /(^|[^a-z])(spacer|blank|pixel|clear|transparent|shim|border|line|divider|separator|corner|bullet|dot)([^a-z]|$)/i;

const DECORATIVE = 'alt=""';
const DESCRIBE = "Add alt text that describes the image's content or purpose";

/**
 * Decide whether an image without alt text is decorative (fix: alt="") or content (fix: describe it).
 * Heuristic: the result says why, so a person or an AI fixer can check it.
 */
export function classifyImage(img: ImageFacts): FixHint {
  if (img.onlyContentOfControl) {
    return {
      type: "describe-image",
      suggestion: "Add alt text that says where the link goes or what the button does",
      reason: "the image is the only content of a link or button",
    };
  }
  const small = (w: number, h: number) => w > 0 && h > 0 && (w <= MAX_DECORATIVE_PX || h <= MAX_DECORATIVE_PX);
  if (small(img.naturalWidth, img.naturalHeight)) {
    return decorative(`image file is ${img.naturalWidth}×${img.naturalHeight} px`);
  }
  if (small(img.renderedWidth, img.renderedHeight)) {
    return decorative(`shown at ${Math.round(img.renderedWidth)}×${Math.round(img.renderedHeight)} px`);
  }
  if (img.widthAttr !== null && img.heightAttr !== null && small(img.widthAttr, img.heightAttr)) {
    return decorative(`width/height attributes are ${img.widthAttr}×${img.heightAttr}`);
  }
  if (DECORATIVE_NAME.test(img.fileName.replace(/\.[a-z0-9]+$/i, ""))) {
    return decorative(`file name "${img.fileName}" suggests a spacer or layout image`);
  }
  return { type: "describe-image", suggestion: DESCRIBE, reason: "the image appears to carry content" };
}

function decorative(reason: string): FixHint {
  return { type: "mark-decorative", suggestion: DECORATIVE, reason: `likely decorative: ${reason}` };
}

/** Measure the images behind `image-alt` issues in the page and attach a fix hint to each. */
export async function addImageFixHints(page: Page, issues: Issue[]): Promise<Issue[]> {
  const targets = issues.filter((i) => i.ruleId === "image-alt" && !i.selector.includes(" >>> "));
  if (targets.length === 0) return issues;

  const facts = await page.evaluate(
    (selectors: string[]) => {
      const num = (v: string | null) => (v !== null && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null);
      return selectors.map((sel) => {
        const el = document.querySelector(sel);
        if (!(el instanceof HTMLImageElement)) return null;
        const box = el.getBoundingClientRect();
        const src = el.currentSrc || el.getAttribute("src") || "";
        const fileName = decodeURIComponent(src.split(/[?#]/)[0]?.split("/").pop() ?? "");
        const control = el.closest("a[href], button");
        const onlyContentOfControl = control !== null && (control.textContent ?? "").trim() === "";
        return {
          fileName,
          renderedWidth: box.width,
          renderedHeight: box.height,
          naturalWidth: el.naturalWidth,
          naturalHeight: el.naturalHeight,
          widthAttr: num(el.getAttribute("width")),
          heightAttr: num(el.getAttribute("height")),
          onlyContentOfControl,
        };
      });
    },
    targets.map((t) => t.selector),
  );

  const hints = new Map<Issue, FixHint>();
  targets.forEach((issue, i) => {
    const f = facts[i];
    if (f) hints.set(issue, classifyImage(f));
  });
  return issues.map((issue) => {
    const fix = hints.get(issue);
    return fix ? { ...issue, fix } : issue;
  });
}
