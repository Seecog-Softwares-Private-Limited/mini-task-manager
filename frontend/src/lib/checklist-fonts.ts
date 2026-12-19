import type { CSSProperties } from "react";

export type ChecklistFontFamily = "default" | "serif" | "mono" | "rounded";
export type ChecklistFontSize = "sm" | "md" | "lg" | "xl";

export const CHECKLIST_FONT_FAMILY_OPTIONS: { value: ChecklistFontFamily; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Monospace" },
  { value: "rounded", label: "Rounded" },
];

export const CHECKLIST_FONT_SIZE_OPTIONS: { value: ChecklistFontSize; label: string }[] = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
  { value: "xl", label: "Extra large" },
];

const FONT_FAMILY_CSS_VAR: Record<ChecklistFontFamily, string | undefined> = {
  default: undefined,
  serif: "var(--font-checklist-serif)",
  mono: "var(--font-checklist-mono)",
  rounded: "var(--font-checklist-rounded)",
};

const FONT_SIZE_PX: Record<ChecklistFontSize, string> = {
  sm: "12px",
  md: "13px",
  lg: "15px",
  xl: "17px",
};

export function isChecklistFontFamily(value: unknown): value is ChecklistFontFamily {
  return CHECKLIST_FONT_FAMILY_OPTIONS.some((option) => option.value === value);
}

export function isChecklistFontSize(value: unknown): value is ChecklistFontSize {
  return CHECKLIST_FONT_SIZE_OPTIONS.some((option) => option.value === value);
}

/** Inline style for checklist item titles, from a user's font family + size preference. */
export function getChecklistFontStyle(
  family: ChecklistFontFamily,
  size: ChecklistFontSize
): CSSProperties {
  const fontFamily = FONT_FAMILY_CSS_VAR[family];
  return {
    ...(fontFamily ? { fontFamily } : {}),
    fontSize: FONT_SIZE_PX[size],
  };
}
