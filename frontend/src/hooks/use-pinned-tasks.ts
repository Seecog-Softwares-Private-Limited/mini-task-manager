"use client";

import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { parseApiError } from "@/services/api/client";
import {
  fetchPinnedTasks,
  pinTask,
  reorderPinnedTasks,
  unpinTask,
  updatePinnedTask,
  type PinnedTask,
  type PinnedTaskPatch,
} from "@/services/api/pinned-tasks.api";

const NO_PINS: PinnedTask[] = [];

/** The current user's private pins for a project. Edits apply immediately and re-sync if saving fails. */
export function usePinnedTasks(projectId: string | null) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const queryKey = useMemo(() => ["pinned-tasks", projectId], [projectId]);

  const { data: pins = NO_PINS } = useQuery({
    queryKey,
    queryFn: () => fetchPinnedTasks(projectId!),
    enabled: !!projectId,
  });

  const apply = useCallback(
    async (
      optimistic: (pins: PinnedTask[]) => PinnedTask[],
      save: () => Promise<unknown>,
      errorTitle: string
    ) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<PinnedTask[]>(queryKey, (old) => optimistic(old ?? []));
      try {
        await save();
      } catch (err) {
        toast({ title: errorTitle, description: parseApiError(err), variant: "error" });
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    [queryClient, queryKey, toast]
  );

  const pin = useCallback(
    (taskId: string) =>
      apply(
        (old) =>
          old.some((p) => p.taskId === taskId)
            ? old
            : [...old, { taskId, note: "", color: "yellow", position: old.length }],
        () => pinTask(taskId),
        "Couldn't pin task"
      ),
    [apply]
  );

  const unpin = useCallback(
    (taskId: string) =>
      apply(
        (old) => old.filter((p) => p.taskId !== taskId),
        () => unpinTask(taskId),
        "Couldn't unpin task"
      ),
    [apply]
  );

  /** Undo an unpin: same note, color and place in the row. */
  const restore = useCallback(
    (pinned: PinnedTask, order: string[]) =>
      apply(
        (old) =>
          [...old.filter((p) => p.taskId !== pinned.taskId), pinned].sort(
            (a, b) => order.indexOf(a.taskId) - order.indexOf(b.taskId)
          ),
        async () => {
          await pinTask(pinned.taskId, { note: pinned.note, color: pinned.color });
          await reorderPinnedTasks(projectId!, order);
        },
        "Couldn't restore pin"
      ),
    [apply, projectId]
  );

  const update = useCallback(
    (taskId: string, patch: PinnedTaskPatch) =>
      apply(
        (old) => old.map((p) => (p.taskId === taskId ? { ...p, ...patch } : p)),
        () => updatePinnedTask(taskId, patch),
        "Couldn't save note"
      ),
    [apply]
  );

  const reorder = useCallback(
    (taskIds: string[]) =>
      apply(
        (old) => [...old].sort((a, b) => taskIds.indexOf(a.taskId) - taskIds.indexOf(b.taskId)),
        () => reorderPinnedTasks(projectId!, taskIds),
        "Couldn't reorder pins"
      ),
    [apply, projectId]
  );

  return { pins, pin, unpin, restore, update, reorder };
}
