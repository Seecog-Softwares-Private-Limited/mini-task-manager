import { formatUuid } from '../../../common/utils/uuid.util';
import { TaskEntity } from '../entities/task.entity';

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
