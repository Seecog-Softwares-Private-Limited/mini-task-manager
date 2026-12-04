"use client";

import { cn } from "@/lib/utils";
import { stripHtmlToPlainText } from "@/lib/project-description-plain";
import type { WorkflowStatus } from "@/types/api";
import type { AssigneeMap, SubtaskInfo } from "./kanban-board";
import type { TaskCardTask } from "./task-card";
import type { BoardPermissions } from "@/hooks/use-board-permissions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Calendar,
  Hash,
  AlertCircle,
  GitBranch,
  CheckSquare2,
  Inbox,
  Repeat,
} from "lucide-react";
import { isRecurringTask, recurrenceTypeColumnLabel } from "@/lib/recurrence-display";

// Same soft-tinted chip palette as the kanban card's priority badge, so the
// table and card views read as the same design system rather than two apps.
const PRIORITY_CONFIG: Record<string, { dot: string; badgeBg: string; badgeText: string; label: string }> = {
  CRITICAL: {
    dot: "bg-violet-600 dark:bg-violet-400",
    badgeBg: "bg-violet-500/[0.09]",
    badgeText: "text-violet-900 dark:text-violet-100",
    label: "Critical",
  },
  HIGH: {
    dot: "bg-rose-500 dark:bg-rose-400",
    badgeBg: "bg-rose-500/[0.09]",
    badgeText: "text-rose-900 dark:text-rose-100",
    label: "High",
  },
  MEDIUM: {
    dot: "bg-amber-500 dark:bg-amber-400",
    badgeBg: "bg-amber-500/[0.14]",
    badgeText: "text-amber-950 dark:text-amber-50",
    label: "Medium",
  },
  LOW: {
    dot: "bg-emerald-500 dark:bg-emerald-400",
    badgeBg: "bg-emerald-500/[0.09]",
    badgeText: "text-emerald-900 dark:text-emerald-100",
    label: "Low",
  },
};

const STATUS_CHIP_COLORS = [
  { dot: "bg-blue-500", badgeBg: "bg-blue-500/[0.09]", badgeText: "text-blue-900 dark:text-blue-100" },
  { dot: "bg-amber-500", badgeBg: "bg-amber-500/[0.14]", badgeText: "text-amber-950 dark:text-amber-50" },
  { dot: "bg-purple-500", badgeBg: "bg-purple-500/[0.09]", badgeText: "text-purple-900 dark:text-purple-100" },
  { dot: "bg-emerald-500", badgeBg: "bg-emerald-500/[0.09]", badgeText: "text-emerald-900 dark:text-emerald-100" },
  { dot: "bg-red-500", badgeBg: "bg-red-500/[0.09]", badgeText: "text-red-900 dark:text-red-100" },
  { dot: "bg-cyan-500", badgeBg: "bg-cyan-500/[0.09]", badgeText: "text-cyan-900 dark:text-cyan-100" },
];

interface BoardTableViewProps {
  tasks: TaskCardTask[];
  statuses: WorkflowStatus[];
  assigneeMap?: AssigneeMap;
  subtaskMap?: Record<string, SubtaskInfo>;
  onTaskClick?: (task: TaskCardTask) => void;
  isSelectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (taskId: string) => void;
  permissions?: BoardPermissions;
  className?: string;
}

export function BoardTableView({
  tasks,
  statuses,
  assigneeMap,
  subtaskMap,
  onTaskClick,
  isSelectionMode,
  selectedIds,
  onToggleSelect,
  permissions,
  className,
}: BoardTableViewProps) {
  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-muted/10 py-14 text-center">
        <Inbox className="h-8 w-8 text-muted-foreground/20 mb-2" />
        <p className="text-sm font-medium text-muted-foreground">No tasks to display</p>
        <p className="text-xs text-muted-foreground/60 mt-1">
          {permissions?.isViewer
            ? "No tasks have been created for this project yet."
            : "Create a task to get started."}
        </p>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn("rounded-2xl border border-border/55 bg-card shadow-sm overflow-hidden", className)}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/55 bg-muted/40">
                {isSelectionMode && (
                  <th className="w-10 py-3.5 px-3">
                    <span className="sr-only">Select</span>
                  </th>
                )}
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4 w-[30%]">Task</th>
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4">Type</th>
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4">Status</th>
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4">Priority</th>
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4">Assignee</th>
                <th className="text-left font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4">Due Date</th>
                <th className="text-center font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4 w-16">SP</th>
                <th className="text-center font-semibold text-muted-foreground text-xs tracking-wide py-3.5 px-4 w-20">Subtasks</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => {
                const priority = PRIORITY_CONFIG[task.priority] ?? PRIORITY_CONFIG.MEDIUM;
                const status = statuses.find((s) => s.id === task.statusId);
                const statusIdx = statuses.findIndex((s) => s.id === task.statusId);
                const assignee = task.assigneeId ? assigneeMap?.[task.assigneeId] : null;
                const isOverdue = task.dueDate && new Date(task.dueDate) < new Date();
                // subtaskMap only covers parentTaskId-based child tasks; most
                // tasks carry their checklist subtasks via checklistTotal/
                // checklistCompleted (or the embedded subtasks array) instead,
                // same fallback chain as the kanban card uses.
                const subTotal =
                  subtaskMap?.[task.id]?.total ??
                  task.checklistTotal ??
                  (Array.isArray(task.subtasks) ? task.subtasks.length : 0);
                const subCompleted =
                  subtaskMap?.[task.id]?.completed ??
                  task.checklistCompleted ??
                  (Array.isArray(task.subtasks) ? task.subtasks.filter((s) => s.completed).length : 0);
                const sub = subTotal > 0 ? { total: subTotal, completed: subCompleted } : null;
                const isSelected = selectedIds?.has(task.id);

                return (
                  <tr
                    key={task.id}
                    onClick={() => {
                      if (isSelectionMode && onToggleSelect) {
                        onToggleSelect(task.id);
                      } else {
                        onTaskClick?.(task);
                      }
                    }}
                    className={cn(
                      "border-b border-border/40 last:border-0 hover:bg-muted/40 hover:shadow-[inset_0_0_0_1px_rgba(0,0,0,0.03)] cursor-pointer transition-colors group",
                      isSelected && "bg-primary/[0.03] hover:bg-primary/[0.06]"
                    )}
                  >
                    {/* Selection checkbox */}
                    {isSelectionMode && (
                      <td className="py-3 px-3">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSelect?.(task.id);
                          }}
                          className={cn(
                            "flex h-5 w-5 items-center justify-center rounded border-2 transition-all",
                            isSelected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-muted-foreground/30 hover:border-primary/50 bg-background"
                          )}
                          aria-label={isSelected ? "Deselect task" : "Select task"}
                        >
                          {isSelected && <CheckSquare2 className="h-3 w-3" />}
                        </button>
                      </td>
                    )}

                    {/* Task */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", priority.dot)} />
                        <div className="min-w-0">
                          <p className="line-clamp-2 text-[14px] font-semibold leading-[1.35] tracking-[-0.01em] group-hover:text-primary transition-colors duration-200">
                            {stripHtmlToPlainText(task.title) || "Untitled"}
                          </p>
                          {task.description && (
                            <p className="mt-0.5 line-clamp-2 max-w-xs text-[13px] font-normal leading-[1.45] text-muted-foreground">
                              {stripHtmlToPlainText(task.description)}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Type */}
                    <td className="py-3 px-4">
                      {isRecurringTask(task) ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:text-indigo-200">
                          <Repeat className="h-3 w-3 shrink-0 opacity-80" aria-hidden />
                          {recurrenceTypeColumnLabel(task)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">One-time</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      {(() => {
                        const statusChip = STATUS_CHIP_COLORS[statusIdx >= 0 ? statusIdx % STATUS_CHIP_COLORS.length : 0];
                        return (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium",
                              statusChip.badgeBg,
                              statusChip.badgeText
                            )}
                          >
                            <span className={cn("h-1.5 w-1.5 rounded-full", statusChip.dot)} />
                            {status?.name ?? "—"}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Priority */}
                    <td className="py-3 px-4">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium",
                          priority.badgeBg,
                          priority.badgeText
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", priority.dot)} />
                        {priority.label}
                      </span>
                    </td>

                    {/* Assignee */}
                    <td className="py-3 px-4">
                      {assignee ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="flex items-center gap-2">
                              <Avatar className="h-5 w-5">
                                <AvatarImage src={assignee.avatarUrl} />
                                <AvatarFallback className="text-[8px]">
                                  {assignee.name.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-xs truncate max-w-[100px]">{assignee.name}</span>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="text-xs">{assignee.name}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    {/* Due date */}
                    <td className="py-3 px-4">
                      {task.dueDate ? (
                        <span className={cn("inline-flex items-center gap-1 text-xs", isOverdue && "text-red-500 font-medium")}>
                          {isOverdue ? <AlertCircle className="h-3 w-3" /> : <Calendar className="h-3 w-3 text-muted-foreground" />}
                          {new Date(task.dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    {/* Story points */}
                    <td className="py-3 px-4 text-center">
                      {task.storyPoints != null && task.storyPoints > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          <Hash className="h-3 w-3" />{task.storyPoints}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground/60">—</span>
                      )}
                    </td>

                    {/* Subtask progress */}
                    <td className="py-3 px-4 text-center">
                      {sub && sub.total > 0 ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                              sub.completed === sub.total
                                ? "bg-emerald-500/[0.09] text-emerald-900 dark:text-emerald-100"
                                : "bg-muted/60 text-muted-foreground"
                            )}>
                              <GitBranch className="h-3 w-3" />
                              {sub.completed}/{sub.total}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="text-xs">
                            {sub.completed === sub.total ? "All subtasks complete" : `${sub.completed} of ${sub.total} subtasks done`}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="text-xs text-muted-foreground/60">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </TooltipProvider>
  );
}
