"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchCurrentUserProfile, updateCurrentUserProfile } from "@/services/api/users.api";
import {
  isChecklistFontFamily,
  isChecklistFontSize,
  type ChecklistFontFamily,
  type ChecklistFontSize,
} from "@/lib/checklist-fonts";

const QUERY_KEY = ["users", "me", "checklist-font"];

/** Per-user checklist font family + size preference, synced to the account. */
export function useChecklistFontPreference() {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchCurrentUserProfile,
    staleTime: 60_000,
  });

  const fontFamily: ChecklistFontFamily = isChecklistFontFamily(data?.checklistFontFamily)
    ? data.checklistFontFamily
    : "default";
  const fontSize: ChecklistFontSize = isChecklistFontSize(data?.checklistFontSize)
    ? data.checklistFontSize
    : "md";

  const mutation = useMutation({
    mutationFn: updateCurrentUserProfile,
    onSuccess: (updated) => {
      queryClient.setQueryData(QUERY_KEY, updated);
    },
  });

  return {
    fontFamily,
    fontSize,
    setFontFamily: (value: ChecklistFontFamily) => mutation.mutate({ checklistFontFamily: value }),
    setFontSize: (value: ChecklistFontSize) => mutation.mutate({ checklistFontSize: value }),
    isSaving: mutation.isPending,
  };
}
