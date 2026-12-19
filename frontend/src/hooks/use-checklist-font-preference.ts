"use client";

import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchCurrentUserProfile, updateCurrentUserProfile } from "@/services/api/users.api";
import {
  CHECKLIST_FONT_FAMILY_DEFAULT,
  CHECKLIST_FONT_SIZE_DEFAULT,
  ensureChecklistFontLoaded,
  isChecklistFontFamily,
  isChecklistFontSize,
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

  const fontFamily: string = isChecklistFontFamily(data?.checklistFontFamily)
    ? data.checklistFontFamily
    : CHECKLIST_FONT_FAMILY_DEFAULT;
  const fontSize: number = isChecklistFontSize(data?.checklistFontSize)
    ? data.checklistFontSize
    : CHECKLIST_FONT_SIZE_DEFAULT;

  useEffect(() => {
    ensureChecklistFontLoaded(fontFamily);
  }, [fontFamily]);

  const mutation = useMutation({
    mutationFn: updateCurrentUserProfile,
    onSuccess: (updated) => {
      queryClient.setQueryData(QUERY_KEY, updated);
    },
  });

  return {
    fontFamily,
    fontSize,
    setFontFamily: (value: string) => mutation.mutate({ checklistFontFamily: value }),
    setFontSize: (value: number) => mutation.mutate({ checklistFontSize: value }),
    isSaving: mutation.isPending,
  };
}
