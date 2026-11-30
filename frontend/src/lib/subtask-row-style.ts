import { isSubtaskOverdue, parseDueDateLocal } from "@/lib/subtask-due-date";
import { resolveSubtaskStatus, type SubtaskStatus } from "@/lib/subtask-status";
import { cn } from "@/lib/utils";

export interface SubtaskRowStyleInput {
  status?: SubtaskStatus | string;
  completed?: boolean;
  dueDate?: string;
  dueTime?: string;
  expanded?: boolean;
}

/** Neutral row chrome — status is signaled by the status pill's dot and the due-date tone. */
export function getSubtaskRowClassName(input: SubtaskRowStyleInput): string {
  return cn(
    "border border-border/60 bg-background shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-[box-shadow,border-color] duration-200 hover:border-border",
    input.expanded && "border-primary/25 ring-1 ring-primary/15 ring-offset-1 ring-offset-background"
  );
}

/** Tri-state due-date tone for a checklist row — mirrors the Kanban card's getDueDateTone. */
export function getSubtaskDueDateTone(input: SubtaskRowStyleInput): string {
  const done = input.completed || resolveSubtaskStatus(input) === "DONE";
  if (done) return "text-emerald-700/70 dark:text-emerald-400/80";
  if (!input.dueDate) return "text-muted-foreground/60";
  if (isSubtaskOverdue(input.dueDate, input)) {
    return "text-rose-600 font-semibold dark:text-rose-400";
  }
  const due = parseDueDateLocal(input.dueDate);
  if (due) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    if (due.getTime() === today.getTime()) {
      return "text-amber-700/90 font-medium dark:text-amber-400";
    }
  }
  return "text-muted-foreground/70";
}
