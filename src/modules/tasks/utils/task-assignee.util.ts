import { formatUuid } from '../../../common/utils/uuid.util';
import { TaskEntity } from '../entities/task.entity';
import { RecurringTaskTemplateEntity } from '../entities/recurring-task-template.entity';

export function normalizeAssigneeUserId(id: string | Buffer | null | undefined): string | null {
  const formatted = formatUuid(id as string | Buffer | null | undefined);
  if (!formatted) return null;
  return formatted.trim().toLowerCase().replace(/-/g, '');
}

export function taskAssigneeUserIds(task: TaskEntity): string[] {
  const ids = new Set<string>();
  const add = (id: string | Buffer | null | undefined) => {
    const normalized = normalizeAssigneeUserId(id);
    if (normalized) ids.add(normalized);
  };
  for (const id of task.assigneeIds ?? []) add(id);
  add(task.assigneeId);
  return Array.from(ids);
}

function subtaskAssigneeUserIds(task: TaskEntity): string[] {
  const ids = new Set<string>();
  const add = (id: string | Buffer | null | undefined) => {
    const normalized = normalizeAssigneeUserId(id);
    if (normalized) ids.add(normalized);
  };
  for (const subtask of task.subtasks ?? []) {
    add(subtask.assigneeId);
    for (const id of subtask.assigneeIds ?? []) add(id);
  }
  return Array.from(ids);
}

/** True if the user is assigned to the task itself, or to any of its subtasks. */
export function taskOrSubtaskAssignedTo(task: TaskEntity, userId: string): boolean {
  const target = normalizeAssigneeUserId(userId);
  if (!target) return false;
  if (taskAssigneeUserIds(task).includes(target)) return true;
  return subtaskAssigneeUserIds(task).includes(target);
}

/**
 * Shared project-visibility filter: drops items whose project the user has
 * no access to at all, passes through items in a fully-visible project, and
 * otherwise keeps only items the user is assigned to. Used for both tasks
 * and recurring templates so the "missing scope -> exclude" /
 * "fullVisibility -> include" gate lives in exactly one place.
 */
export function filterByProjectVisibility<T extends { projectId: string }>(
  items: T[],
  scopes: Map<string, { fullVisibility: boolean }>,
  userId: string,
  isAssignedTo: (item: T, userId: string) => boolean,
): T[] {
  return items.filter((item) => {
    const scope = scopes.get(item.projectId);
    if (!scope) return false;
    if (scope.fullVisibility) return true;
    return isAssignedTo(item, userId);
  });
}

/** True if the user is assigned to the recurring template itself, or to any of its template subtasks. */
export function templateOrSubtaskAssignedTo(
  template: RecurringTaskTemplateEntity,
  userId: string,
): boolean {
  const target = normalizeAssigneeUserId(userId);
  if (!target) return false;
  const ids = new Set<string>();
  const add = (id: string | Buffer | null | undefined) => {
    const normalized = normalizeAssigneeUserId(id);
    if (normalized) ids.add(normalized);
  };
  for (const id of template.assigneeIds ?? []) add(id);
  add(template.assigneeId);
  for (const subtask of template.templateSubtasks ?? []) {
    add(subtask.assigneeId);
    for (const id of subtask.assigneeIds ?? []) add(id);
  }
  return ids.has(target);
}
