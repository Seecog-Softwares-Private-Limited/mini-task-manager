"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/hooks/use-permissions";
import { AiEditField, FormatDescriptionButton, type AiEditFieldHandle } from "@/components/tasks/subtasks/ai-edit-field";
import { DescriptionViewDialog } from "@/components/tasks/subtasks/description-view-dialog";
import { SubtaskAssigneeSelector } from "@/components/tasks/subtask-assignee-selector";
import { SubtaskDueDatePicker } from "@/components/tasks/subtask-due-date-picker";
import { SubtaskStatusSelector } from "@/components/tasks/subtask-status-selector";
import {
  SubtaskPrioritySelector,
  resolveSubtaskPriority,
  type SubtaskPriority,
} from "@/components/tasks/subtask-priority-selector";
import {
  SubtaskAttachmentsSection,
  type PendingSubtaskAttachment,
} from "@/components/tasks/subtasks/subtask-attachments-section";
import { getClipboardImageFile, validateTaskPasteImageFile } from "@/lib/task-clipboard-image";
import { normalizePastedScreenshotFile } from "@/lib/screenshot-filename";
import { resolveSubtaskStatus, subtaskWithStatus, type SubtaskStatus } from "@/lib/subtask-status";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/hooks/use-auth";
import type { TaskSubtask, OrgMember } from "@/types/api";
import { generateClientId } from "@/lib/generate-client-id";
import { uploadEntityAttachment } from "@/services/api/entity-attachments.api";
import { useQueryClient } from "@tanstack/react-query";
import { parseApiError } from "@/services/api/client";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SUBTASK_TITLE_MAX_LENGTH, clampSubtaskTitle } from "@/lib/subtask-limits";
import { cn } from "@/lib/utils";
import { ICON_TONE } from "@/lib/icon-tones";
import { getSubtaskAssigneeIds, subtaskAssigneesEqual, withSubtaskAssignees } from "@/lib/subtask-assignees";
import { Bell, Check, ChevronDown, MessageSquare, StickyNote } from "lucide-react";
import { AssignmentAuditCard } from "@/components/tasks/assignment-audit-card";

const SubtaskDescriptionEditor = dynamic(
  () =>
    import("@/components/tasks/subtasks/subtask-description-editor").then(
      (mod) => mod.SubtaskDescriptionEditor
    ),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-[220px] animate-pulse rounded-xl bg-muted/30 ring-1 ring-border/20"
        aria-hidden
      />
    ),
  }
);

type MemberHint = { id: string; name: string; email?: string; avatarUrl?: string };

/** Above sheet/drawer overlay (z-50). */
const DROPDOWN_Z = "z-[110]";

/** Matches the Status/Priority "field" variant shell for visual consistency. */
const FIELD_SHELL =
  "h-11 w-full justify-between rounded-xl border-0 bg-white/85 px-4 text-sm font-semibold tracking-tight text-foreground shadow-[inset_0_0_0_1px_rgba(15,23,42,0.08)] transition-[background-color,box-shadow] hover:bg-white hover:!text-foreground hover:shadow-[inset_0_0_0_1px_rgba(15,23,42,0.12),0_4px_12px_-6px_rgba(15,23,42,0.12)] data-[state=open]:!text-foreground focus-visible:!text-foreground dark:bg-white/[0.06] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] dark:hover:bg-white/[0.1] dark:hover:!text-foreground dark:data-[state=open]:!text-foreground";

/** Matches the modal's refined input shell (see globals `.td-input-shell`). */
const PANEL_TEXTAREA_SHELL =
  "td-input-shell rounded-xl border-0 shadow-[inset_0_0_0_1px_rgba(15,23,42,0.08)] transition-shadow focus-visible:shadow-[inset_0_0_0_1px_rgba(15,23,42,0.12)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]";

const NOTIFY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Off" },
  { value: "0", label: "At due time" },
  { value: "5", label: "5 minutes before" },
  { value: "15", label: "15 minutes before" },
  { value: "30", label: "30 minutes before" },
  { value: "60", label: "1 hour before" },
  { value: "120", label: "2 hours before" },
];

function formatDailyDueSummary(dueDate?: string, dueTime?: string): string {
  const timePart = dueTime?.trim() ? ` · ${dueTime.trim()}` : "";
  if (!dueDate?.trim()) {
    return dueTime?.trim() ? `Due ${dueTime.trim()}` : "No due date";
  }
  const parsed = new Date(`${dueDate.trim()}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return `Due ${dueDate}${timePart}`;
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const dayMs = 24 * 60 * 60 * 1000;
  if (day.getTime() === today.getTime()) return `Due today${timePart}`;
  if (day.getTime() === today.getTime() + dayMs) return `Due tomorrow${timePart}`;
  return `Due ${parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" })}${timePart}`;
}

function formatDailyStatusLabel(status: SubtaskStatus): string {
  switch (status) {
    case "DONE":
      return "Done";
    case "IN_PROGRESS":
      return "In progress";
    default:
      return "To Do";
  }
}

export type SubtaskDraft = Pick<
  TaskSubtask,
  | "id"
  | "title"
  | "description"
  | "completed"
  | "assigneeId"
  | "assigneeIds"
  | "dueDate"
  | "dueTime"
  | "notifyMinutesBefore"
  | "status"
  | "priority"
  | "requireLocation"
  | "completionRecord"
  | "reporterId"
  | "createdAt"
  | "updatedAt"
  | "updatedBy"
  | "assignedAt"
  | "completedAt"
>;

interface SubtaskDetailPanelProps {
  draft: SubtaskDraft;
  projectId: string;
  organizationId?: string;
  taskId?: string;
  prefetchedOrgMembers?: OrgMember[];
  knownMembers?: MemberHint[];
  taskAssigneesOnly?: boolean;
  persistAttachments?: boolean;
  pendingAttachments?: PendingSubtaskAttachment[];
  onPendingAttachmentsChange?: (items: PendingSubtaskAttachment[]) => void;
  disabled?: boolean;
  /** View-only: fields read-only, attachments viewable, no save. */
  readOnly?: boolean;
  /** Owner/admin or task/subtask creator may change require location. */
  canEditRequireLocation?: boolean;
  saving?: boolean;
  onSave: (draft: SubtaskDraft) => void;
  /** Saves only the description, from its popup. Other unsaved edits stay in the draft. */
  onSaveDescription?: (subtaskId: string, html: string) => Promise<unknown>;
  /** Sync draft to parent form/state while editing (e.g. create-task flow). */
  onDraftChange?: (draft: SubtaskDraft) => void;
  /** Notifies parent when unsaved field edits exist (edit-task flow). */
  onDirtyChange?: (dirty: boolean) => void;
  onCancel?: () => void;
  /** Opens threaded checklist comments (planner notes). */
  onOpenNotes?: () => void;
  /** Preview text when notes exist on this checklist item. */
  notePreview?: string | null;
  /**
   * Daily recurring run: hide setup fields; completion ritual only.
   * Title/priority/assignees/due/location stay on the series template.
   */
  dailyRunMode?: boolean;
  /** Optional assignee names for the daily summary strip. */
  assigneeLabels?: string[];
}

export function SubtaskDetailPanel({
  draft: initialDraft,
  projectId,
  organizationId,
  taskId,
  prefetchedOrgMembers,
  knownMembers,
  taskAssigneesOnly,
  persistAttachments = true,
  pendingAttachments = [],
  onPendingAttachmentsChange,
  disabled,
  readOnly,
  canEditRequireLocation = false,
  saving,
  onSave,
  onSaveDescription,
  onDraftChange,
  onDirtyChange,
  onCancel,
  onOpenNotes,
  notePreview,
  dailyRunMode = false,
  assigneeLabels,
}: SubtaskDetailPanelProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { canUseAi } = usePermissions();
  const queryClient = useQueryClient();
  const [draft, setDraft] = React.useState(initialDraft);
  const [aiBusy, setAiBusy] = React.useState(false);
  const aiEditRef = React.useRef<AiEditFieldHandle>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = React.useState(false);
  const baselineRef = React.useRef(initialDraft);
  const titleRef = React.useRef<HTMLTextAreaElement>(null);

  React.useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft.title]);
  const attachmentQueryKey = ["entity-attachments", "SUBTASK", initialDraft.id];
  const fieldsDisabled = Boolean(disabled || readOnly);
  const locationDisabled = Boolean(fieldsDisabled || !canEditRequireLocation);
  const attachmentsManageDisabled = Boolean(disabled || readOnly);

  const draftsEqual = React.useCallback((a: SubtaskDraft, b: SubtaskDraft) => {
    return (
      a.title === b.title &&
      (a.description ?? "") === (b.description ?? "") &&
      a.completed === b.completed &&
      subtaskAssigneesEqual(a, b) &&
      a.dueDate === b.dueDate &&
      (a.dueTime ?? "") === (b.dueTime ?? "") &&
      (a.notifyMinutesBefore ?? null) === (b.notifyMinutesBefore ?? null) &&
      resolveSubtaskStatus(a) === resolveSubtaskStatus(b) &&
      resolveSubtaskPriority(a.priority) === resolveSubtaskPriority(b.priority) &&
      Boolean(a.requireLocation) === Boolean(b.requireLocation)
    );
  }, []);

  React.useEffect(() => {
    const normalized = {
      ...initialDraft,
      title: clampSubtaskTitle(initialDraft.title),
      status: resolveSubtaskStatus(initialDraft),
      completed: resolveSubtaskStatus(initialDraft) === "DONE",
      priority: resolveSubtaskPriority(initialDraft.priority),
      requireLocation: initialDraft.requireLocation === true,
    };
    // Only reset from props when switching subtasks or when local draft is clean.
    const dirty = !draftsEqual(draft, baselineRef.current);
    if (initialDraft.id !== baselineRef.current.id || !dirty) {
      setDraft(normalized);
      baselineRef.current = normalized;
    }
    // Intentionally omit `draft` from deps — we only react to parent prop changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialDraft.id,
    initialDraft.title,
    initialDraft.description,
    initialDraft.completed,
    initialDraft.assigneeId,
    initialDraft.assigneeIds,
    initialDraft.dueDate,
    initialDraft.dueTime,
    initialDraft.notifyMinutesBefore,
    initialDraft.status,
    initialDraft.priority,
    initialDraft.requireLocation,
    draftsEqual,
  ]);

  React.useEffect(() => {
    onDirtyChange?.(!draftsEqual(draft, baselineRef.current));
  }, [draft, draftsEqual, onDirtyChange]);

  const update = <K extends keyof SubtaskDraft>(key: K, value: SubtaskDraft[K]) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      onDraftChange?.(next);
      return next;
    });
  };

  const saveDescription = async (html: string) => {
    await onSaveDescription?.(draft.id, html);
    baselineRef.current = { ...baselineRef.current, description: html };
    update("description", html);
  };

  const handleStatusChange = (status: SubtaskStatus) => {
    setDraft((prev) => {
      const next = subtaskWithStatus(prev, status, {
        id: user?.id ?? "",
        name: user?.fullName ?? user?.email ?? "",
      });
      onDraftChange?.(next);
      return next;
    });
  };

  const handleDescriptionPaste = (event: ClipboardEvent) => {
    const image = getClipboardImageFile(event.clipboardData);
    if (!image) return;
    event.preventDefault();
    event.stopPropagation();
    const err = validateTaskPasteImageFile(image);
    if (err) {
      toast({ title: "Paste failed", description: err, variant: "error" });
      return;
    }
    const file = normalizePastedScreenshotFile(image);

    if (persistAttachments) {
      void uploadEntityAttachment("SUBTASK", draft.id, file, taskId)
        .then(() => {
          queryClient.invalidateQueries({ queryKey: attachmentQueryKey });
          toast({ title: "Screenshot attached", variant: "success" });
        })
        .catch((uploadErr) => {
          toast({
            title: "Paste upload failed",
            description: parseApiError(uploadErr),
            variant: "error",
          });
        });
      return;
    }

    if (!onPendingAttachmentsChange) return;
    const clientId = generateClientId();
    const previewUrl = URL.createObjectURL(file);
    onPendingAttachmentsChange([
      ...pendingAttachments,
      { clientId, file, previewUrl },
    ]);
  };

  const status = resolveSubtaskStatus(draft);
  const isDone = status === "DONE";
  const assigneeSummary =
    assigneeLabels && assigneeLabels.length > 0
      ? assigneeLabels.length === 1
        ? assigneeLabels[0]
        : `${assigneeLabels[0]} +${assigneeLabels.length - 1}`
      : getSubtaskAssigneeIds(draft).length > 0
        ? `${getSubtaskAssigneeIds(draft).length} assigned`
        : "Unassigned";
  const dailySummary = `${formatDailyStatusLabel(status)} · ${formatDailyDueSummary(draft.dueDate, draft.dueTime)} · ${assigneeSummary}`;

  const commitDraft = (next: SubtaskDraft = draft) => {
    const nowIso = new Date().toISOString();
    const prevKey = getSubtaskAssigneeIds(initialDraft).slice().sort().join(",");
    const nextKey = getSubtaskAssigneeIds(next).slice().sort().join(",");
    const assigneesChanged = prevKey !== nextKey;
    onSave({
      ...next,
      title: clampSubtaskTitle(next.title.trim() || initialDraft.title),
      status: resolveSubtaskStatus(next),
      completed: resolveSubtaskStatus(next) === "DONE",
      priority: resolveSubtaskPriority(next.priority),
      requireLocation: next.requireLocation === true,
      // Any save bumps updatedAt so the row rises within its color group.
      updatedAt: nowIso,
      updatedBy: user?.id ?? next.updatedBy,
      assignedAt: assigneesChanged ? nowIso : next.assignedAt ?? initialDraft.assignedAt,
    });
  };

  const markDone = () => {
    const next = subtaskWithStatus(draft, "DONE", {
      id: user?.id ?? "",
      name: user?.fullName ?? user?.email ?? "",
    });
    setDraft(next);
    onDraftChange?.(next);
    commitDraft(next);
  };

  if (dailyRunMode) {
    return (
      <div className="mt-2 space-y-4 rounded-2xl border border-primary/15 bg-gradient-to-b from-primary/[0.04] to-background p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
        <div className="space-y-1">
          <Label className="text-xs font-semibold text-muted-foreground">
            Status & schedule
          </Label>
          <p className="text-sm font-semibold leading-snug text-foreground">{dailySummary}</p>
        </div>

        {onOpenNotes && taskId ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 w-full justify-start gap-2"
            onClick={onOpenNotes}
            disabled={Boolean(disabled)}
          >
            <StickyNote className={cn("h-3.5 w-3.5 shrink-0", ICON_TONE.amber)} />
            <span className="truncate">
              {notePreview?.trim() ? notePreview.trim() : "Add a note"}
            </span>
          </Button>
        ) : null}

        <SubtaskAttachmentsSection
          subtaskId={draft.id}
          taskId={taskId}
          persist={persistAttachments}
          pendingAttachments={pendingAttachments}
          onPendingChange={onPendingAttachmentsChange}
          disabled={attachmentsManageDisabled}
          sectionLabel="Proof"
          emptyLabel="No proof attached yet"
          persistHelpText="Optional photo or file before you mark done."
          collapseEmpty
        />

        <div className="flex items-center justify-end gap-2 border-t border-border/40 pt-3">
          {onCancel ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              disabled={saving}
            >
              Close
            </Button>
          ) : null}
          {!readOnly ? (
            <Button
              type="button"
              size="sm"
              className="min-w-[7.5rem]"
              disabled={disabled || saving || isDone}
              onClick={markDone}
            >
              {saving ? "Saving…" : isDone ? "Done" : "Mark done"}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-4 rounded-2xl border border-primary/15 bg-gradient-to-b from-primary/[0.04] to-background p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-semibold text-muted-foreground">Title</Label>
          {draft.title.length >= SUBTASK_TITLE_MAX_LENGTH - 20 ? (
            <span
              className={cn(
                "text-[11px] tabular-nums",
                draft.title.length >= SUBTASK_TITLE_MAX_LENGTH
                  ? "font-medium text-destructive"
                  : "text-muted-foreground"
              )}
              aria-live="polite"
            >
              {draft.title.length}/{SUBTASK_TITLE_MAX_LENGTH}
            </span>
          ) : null}
        </div>
        <Textarea
          ref={titleRef}
          value={draft.title}
          maxLength={SUBTASK_TITLE_MAX_LENGTH}
          onChange={(e) => update("title", clampSubtaskTitle(e.target.value))}
          disabled={fieldsDisabled}
          rows={1}
          className={cn(PANEL_TEXTAREA_SHELL, "min-h-10 resize-none overflow-hidden py-2.5 leading-snug")}
          placeholder="Subtask title"
          aria-describedby="subtask-title-limit-hint"
        />
        <p id="subtask-title-limit-hint" className="sr-only">
          Maximum {SUBTASK_TITLE_MAX_LENGTH} characters.
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-semibold text-muted-foreground">Description</Label>
          <div className="flex items-center gap-1">
            {canUseAi && !readOnly ? (
              <FormatDescriptionButton
                fieldRef={aiEditRef}
                value={draft.description ?? ""}
                busy={aiBusy}
                disabled={fieldsDisabled || saving}
              />
            ) : null}
            <DescriptionViewDialog
              key={draft.id}
              title={draft.title}
              value={draft.description ?? ""}
              onSave={onSaveDescription && !fieldsDisabled ? saveDescription : undefined}
              editDisabled={aiBusy || saving}
              canUseAi={canUseAi}
              attachments={
                <SubtaskAttachmentsSection
                  sectionLabel="Attachments"
                  subtaskId={draft.id}
                  taskId={taskId}
                  persist={persistAttachments}
                  pendingAttachments={pendingAttachments}
                  onPendingChange={onPendingAttachmentsChange}
                  disabled={attachmentsManageDisabled}
                />
              }
              renderEditor={(editorProps) => (
                <SubtaskDescriptionEditor {...editorProps} large onPaste={handleDescriptionPaste} />
              )}
            />
          </div>
        </div>
        <SubtaskDescriptionEditor
          value={draft.description ?? ""}
          onChange={(html) => update("description", html)}
          onPaste={handleDescriptionPaste}
          disabled={fieldsDisabled || aiBusy}
        />
        {canUseAi && !readOnly ? (
          <AiEditField
            key={draft.id}
            ref={aiEditRef}
            value={draft.description ?? ""}
            onChange={(html) => update("description", html)}
            onBusyChange={setAiBusy}
            disabled={fieldsDisabled || saving}
            className={PANEL_TEXTAREA_SHELL}
          />
        ) : null}
      </div>

      {onOpenNotes && taskId ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 w-full justify-start gap-2"
          onClick={onOpenNotes}
        >
          <MessageSquare className={cn("h-3.5 w-3.5 shrink-0", ICON_TONE.sky)} />
          <span className="truncate">
            {notePreview?.trim()
              ? `Comments · ${notePreview.trim()}`
              : "Comments & notes"}
          </span>
        </Button>
      ) : null}

      <SubtaskAttachmentsSection
        subtaskId={draft.id}
        taskId={taskId}
        persist={persistAttachments}
        pendingAttachments={pendingAttachments}
        onPendingChange={onPendingAttachmentsChange}
        disabled={attachmentsManageDisabled}
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="block text-xs font-medium text-muted-foreground">Status</Label>
          <SubtaskStatusSelector
            value={resolveSubtaskStatus(draft)}
            completed={draft.completed}
            onChange={handleStatusChange}
            disabled={fieldsDisabled}
            variant="field"
          />
        </div>
        <div className="space-y-1">
          <Label className="block text-xs font-medium text-muted-foreground">Priority</Label>
          <SubtaskPrioritySelector
            value={resolveSubtaskPriority(draft.priority)}
            onChange={(priority: SubtaskPriority) => update("priority", priority)}
            disabled={fieldsDisabled}
            variant="field"
          />
        </div>
        <div className="space-y-1">
          <Label className="block text-xs font-medium text-muted-foreground">Due date</Label>
          <SubtaskDueDatePicker
            value={draft.dueDate}
            dueTime={draft.dueTime}
            completed={draft.completed}
            variant="panel"
            onChange={(dueDate, nextDueTime) => {
              setDraft((prev) => {
                const next = {
                  ...prev,
                  dueDate,
                  dueTime: nextDueTime,
                  ...(nextDueTime
                    ? {}
                    : { notifyMinutesBefore: undefined }),
                };
                onDraftChange?.(next);
                return next;
              });
            }}
            disabled={fieldsDisabled}
          />
          {!dailyRunMode && (!draft.dueDate || !draft.dueTime) && !readOnly && (
            <p className="text-[11px] font-medium text-amber-700/90 dark:text-amber-400">
              Due date and time are required
            </p>
          )}
        </div>
        <div className="space-y-1">
          <Label className="block text-xs font-medium text-muted-foreground">Assignee</Label>
          <SubtaskAssigneeSelector
            projectId={projectId}
            organizationId={organizationId}
            prefetchedOrgMembers={prefetchedOrgMembers}
            knownMembers={knownMembers}
            taskAssigneesOnly={taskAssigneesOnly}
            value={getSubtaskAssigneeIds(draft)}
            onChange={(assigneeIds) =>
              setDraft((prev) => {
                const next = withSubtaskAssignees(prev, assigneeIds);
                onDraftChange?.(next);
                return next;
              })
            }
            disabled={fieldsDisabled}
            variant="panel"
          />
        </div>
        {draft.dueTime ? (
          <div className="space-y-1 sm:col-span-2">
            <Label className="block text-xs font-medium text-muted-foreground">
              Notify checklist members
            </Label>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  disabled={fieldsDisabled}
                  className={FIELD_SHELL}
                  aria-label="Notify checklist members"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Bell className={cn("h-4 w-4 shrink-0", ICON_TONE.amber)} aria-hidden />
                    <span className="truncate">
                      {NOTIFY_OPTIONS.find(
                        (o) =>
                          o.value ===
                          (draft.notifyMinutesBefore == null
                            ? ""
                            : String(draft.notifyMinutesBefore))
                      )?.label ?? "Off"}
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className={cn("w-[var(--radix-dropdown-menu-trigger-width)] min-w-[200px] p-1", DROPDOWN_Z)}
                sideOffset={6}
              >
                {NOTIFY_OPTIONS.map((option) => {
                  const isCurrent =
                    option.value ===
                    (draft.notifyMinutesBefore == null
                      ? ""
                      : String(draft.notifyMinutesBefore));
                  return (
                    <DropdownMenuItem
                      key={option.value}
                      onSelect={(event) => {
                        event.preventDefault();
                        update(
                          "notifyMinutesBefore",
                          option.value === "" ? undefined : Number(option.value)
                        );
                      }}
                      className="rounded-lg text-sm"
                    >
                      <span className="flex-1">{option.label}</span>
                      {isCurrent ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      <button
        type="button"
        role="checkbox"
        aria-checked={draft.requireLocation === true}
        disabled={locationDisabled}
        onClick={() => update("requireLocation", !(draft.requireLocation === true))}
        className={cn(
          "flex w-full items-start gap-2.5 rounded-md border border-border/50 bg-muted/10 px-2.5 py-2 text-left",
          locationDisabled ? "cursor-not-allowed opacity-70" : "cursor-pointer hover:bg-muted/20"
        )}
      >
        <span
          className={cn(
            "mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] border transition-colors",
            draft.requireLocation === true
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background"
          )}
          aria-hidden
        >
          {draft.requireLocation === true ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
        </span>
        <span className="space-y-0.5">
          <span className="block text-[12px] font-medium text-foreground">Require location</span>
          <span className="block text-[10px] text-muted-foreground">
            {canEditRequireLocation
              ? "Ask for GPS when this subtask is completed"
              : "Only the owner or creator can change this"}
          </span>
        </span>
      </button>

      <AssignmentAuditCard
        members={(prefetchedOrgMembers ?? []).map((m) => ({
          userId: m.userId,
          name: m.user?.fullName ?? m.user?.email ?? "Unknown",
          role: m.role,
          avatarUrl: m.user?.avatarUrl,
        }))}
        raisedByUserId={draft.reporterId}
        raisedAt={draft.createdAt}
        updatedByUserId={draft.updatedBy}
        updatedAt={draft.updatedAt ?? draft.createdAt}
        assigneeIds={getSubtaskAssigneeIds(draft)}
        assignedAt={draft.assignedAt}
      />

      <div className="flex items-center justify-end gap-2 border-t border-border/40 pt-3">
        {readOnly ? (
          onCancel ? (
            <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
              Close
            </Button>
          ) : null
        ) : (
          <>
            {onCancel ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (!draftsEqual(draft, baselineRef.current)) {
                    setDiscardConfirmOpen(true);
                    return;
                  }
                  onCancel();
                }}
                disabled={saving}
              >
                Cancel
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={
                disabled ||
                saving ||
                aiBusy ||
                !draft.title.trim() ||
                draft.title.length > SUBTASK_TITLE_MAX_LENGTH ||
                (!dailyRunMode && (!draft.dueDate || !draft.dueTime))
              }
              onClick={() => commitDraft()}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        )}
      </div>

      <ConfirmDialog
        open={discardConfirmOpen}
        onOpenChange={setDiscardConfirmOpen}
        title="Discard unsaved changes?"
        description="Title, description, and other field edits have not been saved. Attachments already uploaded will remain."
        confirmLabel="Discard"
        variant="destructive"
        icon="warning"
        elevated
        onConfirm={() => {
          setDraft(baselineRef.current);
          onDirtyChange?.(false);
          onCancel?.();
        }}
      />
    </div>
  );
}
