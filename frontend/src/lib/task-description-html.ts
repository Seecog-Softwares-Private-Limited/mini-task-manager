import { stripHtmlToPlainText } from "@/lib/project-description-plain";

const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "ul",
  "ol",
  "li",
  "a",
  "h1",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "code",
  "pre",
  "span",
];

const ALLOWED_ATTR = ["href", "class", "style"];

const PURIFY_OPTIONS = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOW_DATA_ATTR: false,
} as const;

/** Also keeps tables and images, for views that must show everything the editor shows. */
const FULL_CONTENT_PURIFY_OPTIONS = {
  ALLOWED_TAGS: [
    ...ALLOWED_TAGS,
    "h5", "h6", "div", "hr", "del", "sub", "sup", "img",
    "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
  ],
  ALLOWED_ATTR: [...ALLOWED_ATTR, "src", "alt", "colspan", "rowspan"],
  ALLOW_DATA_ATTR: false,
};

/** Matches a single CSS color value this app's color picker can produce. */
const SAFE_COLOR_VALUE = /^(#[0-9a-f]{3,8}|rgba?\([0-9.,\s%]+\)|hsla?\([0-9.,%\s]+\)|[a-z]+)$/i;

/**
 * The rich-text editor's "text color" button is the only feature that writes
 * a `style` attribute. Rather than trust arbitrary inline CSS from stored
 * descriptions, collapse every `style` attribute down to just its `color`
 * declaration (dropping anything else — position, background-image, etc.)
 * so a stored description can never carry layout/UI-redress tricks.
 */
function restrictStyleToColor(html: string): string {
  return html.replace(/\sstyle\s*=\s*"([^"]*)"/gi, (full, styleContent: string) => {
    const match = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleContent);
    if (!match) return "";
    const value = match[1].trim();
    if (!SAFE_COLOR_VALUE.test(value)) return "";
    return ` style="color: ${value};"`;
  });
}

/** SSR / build-time sanitizer — no jsdom (avoids ERR_REQUIRE_ESM on Linux CI). */
function sanitizeTaskDescriptionHtmlServer(html: string): string {
  if (!html?.trim()) return "";
  const cleaned = html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(
      /<\/?(script|style|iframe|object|embed|form|input|button|link|meta|base|svg|math)[^>]*>/gi,
      "",
    )
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
  return restrictStyleToColor(cleaned);
}

type DomPurifyLike = { sanitize: (html: string, cfg: typeof FULL_CONTENT_PURIFY_OPTIONS | typeof PURIFY_OPTIONS) => string };

let browserPurify: DomPurifyLike | null = null;

function getBrowserPurify(): DomPurifyLike {
  if (browserPurify) return browserPurify;
  // Lazy require — never loads jsdom; only evaluated in the browser.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  browserPurify = require("dompurify") as DomPurifyLike;
  return browserPurify;
}

/** Safe HTML for task description (read view). */
export function sanitizeTaskDescriptionHtml(
  html: string,
  { fullContent = false }: { fullContent?: boolean } = {},
): string {
  if (typeof window === "undefined") {
    return sanitizeTaskDescriptionHtmlServer(html);
  }
  return restrictStyleToColor(
    getBrowserPurify().sanitize(html, fullContent ? FULL_CONTENT_PURIFY_OPTIONS : PURIFY_OPTIONS),
  );
}

/** Rough plain-text length for “show more” / previews (works without DOM). */
export function taskDescriptionPlainLength(htmlOrText: string): number {
  return stripHtmlToPlainText(htmlOrText).length;
}

/** Detect stored rich text vs legacy plain description. */
export function taskDescriptionLooksLikeHtml(s: string): boolean {
  return /<[a-z][\s\S]*>/i.test(s.trim());
}

/** Normalize empty editor output for API / compare. */
export function normalizeDescriptionHtml(html: string): string {
  const t = html.trim();
  if (!t) return "";
  const plain = taskDescriptionPlainLength(t);
  if (plain === 0) return "";
  return t;
}
