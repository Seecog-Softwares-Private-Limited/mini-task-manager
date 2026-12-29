/** Shared icon colours. Each action keeps one colour everywhere it appears. */
export type IconTone =
  | "violet"
  | "sky"
  | "blue"
  | "indigo"
  | "cyan"
  | "teal"
  | "emerald"
  | "amber"
  | "orange"
  | "rose"
  | "fuchsia"
  | "slate";

/** Colour for a plain icon. */
export const ICON_TONE: Record<IconTone, string> = {
  violet: "text-violet-600 dark:text-violet-400",
  sky: "text-sky-600 dark:text-sky-400",
  blue: "text-blue-600 dark:text-blue-400",
  indigo: "text-indigo-600 dark:text-indigo-400",
  cyan: "text-cyan-600 dark:text-cyan-400",
  teal: "text-teal-600 dark:text-teal-400",
  emerald: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  orange: "text-orange-600 dark:text-orange-400",
  rose: "text-rose-600 dark:text-rose-400",
  fuchsia: "text-fuchsia-600 dark:text-fuchsia-400",
  slate: "text-slate-600 dark:text-slate-400",
};

/** Soft tinted tile behind an icon. */
export const ICON_TILE: Record<IconTone, string> = {
  violet: "bg-gradient-to-br from-violet-500/20 to-violet-500/[0.07] text-violet-600 ring-1 ring-inset ring-violet-500/20 dark:text-violet-400",
  sky: "bg-gradient-to-br from-sky-500/20 to-sky-500/[0.07] text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:text-sky-400",
  blue: "bg-gradient-to-br from-blue-500/20 to-blue-500/[0.07] text-blue-600 ring-1 ring-inset ring-blue-500/20 dark:text-blue-400",
  indigo: "bg-gradient-to-br from-indigo-500/20 to-indigo-500/[0.07] text-indigo-600 ring-1 ring-inset ring-indigo-500/20 dark:text-indigo-400",
  cyan: "bg-gradient-to-br from-cyan-500/20 to-cyan-500/[0.07] text-cyan-600 ring-1 ring-inset ring-cyan-500/20 dark:text-cyan-400",
  teal: "bg-gradient-to-br from-teal-500/20 to-teal-500/[0.07] text-teal-600 ring-1 ring-inset ring-teal-500/20 dark:text-teal-400",
  emerald: "bg-gradient-to-br from-emerald-500/20 to-emerald-500/[0.07] text-emerald-600 ring-1 ring-inset ring-emerald-500/20 dark:text-emerald-400",
  amber: "bg-gradient-to-br from-amber-500/20 to-amber-500/[0.07] text-amber-600 ring-1 ring-inset ring-amber-500/20 dark:text-amber-400",
  orange: "bg-gradient-to-br from-orange-500/20 to-orange-500/[0.07] text-orange-600 ring-1 ring-inset ring-orange-500/20 dark:text-orange-400",
  rose: "bg-gradient-to-br from-rose-500/20 to-rose-500/[0.07] text-rose-600 ring-1 ring-inset ring-rose-500/20 dark:text-rose-400",
  fuchsia: "bg-gradient-to-br from-fuchsia-500/20 to-fuchsia-500/[0.07] text-fuchsia-600 ring-1 ring-inset ring-fuchsia-500/20 dark:text-fuchsia-400",
  slate: "bg-gradient-to-br from-slate-500/20 to-slate-500/[0.07] text-slate-600 ring-1 ring-inset ring-slate-500/20 dark:text-slate-400",
};

/** Extra classes when the tile is a button. */
export const ICON_TILE_BUTTON: Record<"violet" | "sky" | "emerald" | "amber" | "rose", string> = {
  violet: "hover:from-violet-500/30 hover:to-violet-500/15 hover:text-violet-700 dark:hover:text-violet-300",
  sky: "hover:from-sky-500/30 hover:to-sky-500/15 hover:text-sky-700 dark:hover:text-sky-300",
  emerald: "hover:from-emerald-500/30 hover:to-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300",
  amber: "hover:from-amber-500/30 hover:to-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300",
  rose: "hover:from-rose-500/30 hover:to-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300",
};
