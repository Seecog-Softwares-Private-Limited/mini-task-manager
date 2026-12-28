"use client";

import { cn } from "@/lib/utils";
import { APP_CHIP_BASE, APP_CHIP_ICON } from "@/lib/ui/design-tokens";
import { useCountUp } from "@/hooks/use-count-up";
import type { BoardStats } from "./kanban-board";
import { AlertCircle, CheckCircle2, Clock, ListTodo, Pin, Repeat } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface BoardStatsBarProps {
  stats: BoardStats;
  className?: string;
  onRecurringFilterClick?: () => void;
  hideRecurringStat?: boolean;
  pinnedCount?: number;
  pinnedOnly?: boolean;
  onPinnedFilterClick?: () => void;
}

type StatItem = {
  key: string;
  label: string;
  value: string | number;
  icon: typeof ListTodo;
  tone: "neutral" | "amber" | "warning" | "success" | "indigo";
  tooltip: string;
  onClick?: () => void;
  /** Set for chips that toggle a filter. */
  active?: boolean;
};

const STAT_CHIP = cn(
  APP_CHIP_BASE,
  "border-border/45 bg-background/80 tabular-nums shadow-sm"
);

const TONE_STYLES = {
  neutral: {
    chip: "hover:bg-muted/40",
    icon: "text-muted-foreground",
    value: "text-foreground",
    label: "text-muted-foreground",
  },
  amber: {
    chip: "border-amber-200/40 bg-amber-50/50 hover:bg-amber-50/70 dark:border-amber-500/15 dark:bg-amber-500/8",
    icon: "text-amber-600 dark:text-amber-400",
    value: "text-amber-800 dark:text-amber-300",
    label: "text-amber-700/80 dark:text-amber-400/80",
  },
  warning: {
    chip: "border-orange-200/45 bg-orange-50/45 hover:bg-orange-50/65 dark:border-orange-500/15 dark:bg-orange-500/8",
    icon: "text-orange-600 dark:text-orange-400",
    value: "text-orange-800 dark:text-orange-300",
    label: "text-orange-700/80 dark:text-orange-400/80",
  },
  success: {
    chip: "border-emerald-200/40 bg-emerald-50/45 hover:bg-emerald-50/65 dark:border-emerald-500/15 dark:bg-emerald-500/8",
    icon: "text-emerald-600 dark:text-emerald-400",
    value: "text-emerald-800 dark:text-emerald-300",
    label: "text-emerald-700/80 dark:text-emerald-400/80",
  },
  indigo: {
    chip: "border-sky-200/40 bg-sky-50/45 hover:bg-sky-50/65 dark:border-sky-500/15 dark:bg-sky-500/8",
    icon: "text-sky-600 dark:text-sky-400",
    value: "text-sky-800 dark:text-sky-300",
    label: "text-sky-700/80 dark:text-sky-400/80",
  },
} as const;

function StatChip({ item }: { item: StatItem }) {
  const tone = TONE_STYLES[item.tone];
  const content = (
    <>
      <item.icon className={cn(APP_CHIP_ICON, tone.icon)} />
      <span className={cn("font-semibold tabular-nums leading-none", tone.value)}>
        {item.value}
      </span>
      <span className={cn("hidden leading-none sm:inline", tone.label)}>{item.label}</span>
    </>
  );

  if (item.onClick) {
    return (
      <button
        type="button"
        onClick={item.onClick}
        aria-pressed={item.active}
        className={cn(
          STAT_CHIP,
          tone.chip,
          "cursor-pointer hover:brightness-[0.98]",
          item.active && "border-amber-500/70 ring-1 ring-amber-500/50 dark:border-amber-400/70"
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={cn(STAT_CHIP, tone.chip, "cursor-default")}>{content}</div>
  );
}

export function BoardStatsBar({
  stats,
  className,
  onRecurringFilterClick,
  hideRecurringStat = false,
  pinnedCount = 0,
  pinnedOnly = false,
  onPinnedFilterClick,
}: BoardStatsBarProps) {
  const total = useCountUp(stats.total);
  const inProgress = useCountUp(stats.inProgress);
  const overdue = useCountUp(stats.overdue);
  const completed = useCountUp(stats.completed);
  const completedPercent = useCountUp(stats.completedPercent);
  const recurring = useCountUp(stats.recurring);

  const overdueTone: StatItem["tone"] =
    stats.overdue > 0 ? (stats.overdue >= 5 ? "warning" : "amber") : "neutral";

  const doneTone: StatItem["tone"] =
    stats.completedPercent >= 75
      ? "success"
      : stats.completedPercent > 0
        ? "amber"
        : "neutral";

  const items: StatItem[] = [
    {
      key: "total",
      label: "Total",
      value: total,
      icon: ListTodo,
      tone: "neutral",
      tooltip: `${stats.total} total task${stats.total !== 1 ? "s" : ""} on this board`,
    },
    {
      key: "in-progress",
      label: "In progress",
      value: inProgress,
      icon: Clock,
      tone: stats.inProgress > 0 ? "amber" : "neutral",
      tooltip: `${stats.inProgress} task${stats.inProgress !== 1 ? "s" : ""} currently in progress`,
    },
    {
      key: "overdue",
      label: "Overdue",
      value: overdue,
      icon: AlertCircle,
      tone: overdueTone,
      tooltip:
        stats.overdue > 0
          ? `${stats.overdue} task${stats.overdue > 1 ? "s" : ""} past due date`
          : "No overdue tasks",
    },
    {
      key: "done",
      label: "Done",
      value: `${completedPercent}%`,
      icon: CheckCircle2,
      tone: doneTone,
      tooltip: `${stats.completed} of ${stats.total} tasks completed (${stats.completedPercent}%)`,
    },
    ...(pinnedCount > 0
      ? [
          {
            key: "pinned",
            label: pinnedOnly ? "Pinned only" : "Pinned",
            value: pinnedCount,
            icon: Pin,
            tone: "amber" as const,
            tooltip: pinnedOnly ? "Show all tasks" : "Show only your pinned tasks",
            onClick: onPinnedFilterClick,
            active: pinnedOnly,
          } satisfies StatItem,
        ]
      : []),
    ...(stats.recurring > 0 && !hideRecurringStat
      ? [
          {
            key: "recurring",
            label: "Recurring",
            value: recurring,
            icon: Repeat,
            tone: "indigo" as const,
            tooltip: `${stats.recurring} recurring occurrence${stats.recurring !== 1 ? "s" : ""}`,
            onClick: onRecurringFilterClick,
          } satisfies StatItem,
        ]
      : []),
  ];

  function getProgressColor(pct: number) {
    if (pct >= 75) return "bg-emerald-500";
    if (pct >= 40) return "bg-amber-500";
    if (pct > 0) return "bg-orange-400";
    return "bg-muted-foreground/20";
  }

  const progressLabel =
    stats.total > 0
      ? `${completedPercent}% done · ${completed}/${stats.total} tasks`
      : null;

  return (
    <TooltipProvider delayDuration={200}>
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5",
          className
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {items.map((item) => (
            <Tooltip key={item.key}>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <StatChip item={item} />
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-[220px] text-xs">{item.tooltip}</TooltipContent>
            </Tooltip>
          ))}
        </div>

        {stats.total > 0 && progressLabel && (
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="ml-auto flex min-w-0 max-w-full items-center gap-2 border-l border-border/40 pl-2">
                <div className="hidden h-1 w-14 shrink-0 overflow-hidden rounded-full bg-muted/70 sm:block lg:w-16">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-500 ease-out",
                      getProgressColor(stats.completedPercent)
                    )}
                    style={{ width: `${Math.min(completedPercent, 100)}%` }}
                  />
                </div>
                <span className="truncate text-[11px] font-medium tabular-nums text-muted-foreground">
                  {progressLabel}
                </span>
              </div>
            </TooltipTrigger>
            <TooltipContent className="text-xs">
              {stats.completed} of {stats.total} tasks completed ({stats.completedPercent}%)
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </TooltipProvider>
  );
}
