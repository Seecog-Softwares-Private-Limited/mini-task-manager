import { apiClient } from "@/services/api/client";

export const PIN_COLORS = ["yellow", "pink", "blue", "green"] as const;
export type PinColor = (typeof PIN_COLORS)[number];

/** One of the current user's own pins — never another member's. */
export interface PinnedTask {
  taskId: string;
  note: string;
  color: PinColor;
  position: number;
}

export type PinnedTaskPatch = Partial<Pick<PinnedTask, "note" | "color">>;

export async function fetchPinnedTasks(projectId: string): Promise<PinnedTask[]> {
  const { data } = await apiClient.get<PinnedTask[]>("/pinned-tasks", { params: { projectId } });
  return data;
}

export async function pinTask(taskId: string, patch: PinnedTaskPatch = {}): Promise<PinnedTask> {
  const { data } = await apiClient.post<PinnedTask>(`/pinned-tasks/${taskId}`, patch);
  return data;
}

export async function updatePinnedTask(taskId: string, patch: PinnedTaskPatch): Promise<PinnedTask> {
  const { data } = await apiClient.patch<PinnedTask>(`/pinned-tasks/${taskId}`, patch);
  return data;
}

export async function unpinTask(taskId: string): Promise<void> {
  await apiClient.delete(`/pinned-tasks/${taskId}`);
}

export async function reorderPinnedTasks(projectId: string, taskIds: string[]): Promise<PinnedTask[]> {
  const { data } = await apiClient.put<PinnedTask[]>("/pinned-tasks/order", { projectId, taskIds });
  return data;
}
