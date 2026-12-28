"use client";

import { useEffect, useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, GripVertical, ListChecks, Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import { stripHtmlToPlainText } from "@/lib/project-description-plain";
import type { Task } from "@/types/api";
import type { SubtaskInfo } from "@/components/kanban/kanban-board";
import {
  PIN_COLORS,
  type PinColor,
  type PinnedTask,
  type PinnedTaskPatch,
} from "@/services/api/pinned-tasks.api";

const COLLAPSED_KEY = "pinned-notes-collapsed";
const NOTE_MAX_LENGTH = 280;
const SAVE_DELAY_MS = 700;

const NOTE_SURFACE: Record<PinColor, string> = {
  yellow: "bg-[#fef0a5] dark:bg-[#4a3d10]",
  pink: "bg-[#fdd9e2] dark:bg-[#4d1f2e]",
  blue: "bg-[#d3eafd] dark:bg-[#15395a]",
  green: "bg-[#d3f2dc] dark:bg-[#17432a]",
};
const SWATCH: Record<PinColor, string> = {
  yellow: "bg-[#e0ac00]",
  pink: "bg-[#e0587d]",
  blue: "bg-[#2f8fdc]",
  green: "bg-[#2f9e57]",
};
const TILT = ["-rotate-1", "rotate-[0.8deg]", "-rotate-[0.6deg]"];
const NOTE_INK = "text-[#292211] dark:text-[#fbf6e6]";
const NOTE_INK_SOFT = "text-[#574d36] dark:text-[#ddd5bd]";
const NOTE_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1";

export interface PinnedNote {
  pin: PinnedTask;
  task: Task;
}

interface PinnedNotesProps {
  notes: PinnedNote[];
  subtaskMap: Record<string, SubtaskInfo>;
  canMarkDone: (task: Task) => boolean;
  onOpen: (task: Task) => void;
  onUnpin: (note: PinnedNote) => void;
  onMarkDone: (note: PinnedNote) => void;
  onUpdate: (taskId: string, patch: PinnedTaskPatch) => void;
  onReorder: (taskIds: string[]) => void;
}

function taskTitle(task: Task): string {
  return stripHtmlToPlainText(task.title) || "Untitled";
}

function dueLabel(dueDate?: string): { text: string; overdue: boolean } | null {
  const match = dueDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const due = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdue = due < today;
  const date = due.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { text: `${overdue ? "Overdue" : "Due"} ${date}`, overdue };
}

export function PinnedNotes({ notes, onReorder, ...noteProps }: PinnedNotesProps) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const ids = notes.map((n) => n.pin.taskId);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }

  return (
    <section aria-label="Pinned tasks" className="shrink-0" data-cy="pinned-notes">
      <div className="flex min-h-[26px] items-center gap-2 px-1">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Pin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
          Pinned
        </h2>
        {notes.length === 0 ? (
          <span className="text-xs text-muted-foreground">
            Use the pin on any card to stick it here. Only you see your pins.
          </span>
        ) : (
          <>
            {collapsed ? (
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">
                {notes.map(({ pin, task }) => (
                  <button
                    key={pin.taskId}
                    type="button"
                    onClick={() => noteProps.onOpen(task)}
                    className={cn(
                      "max-w-[180px] shrink-0 truncate rounded px-2 py-0.5 text-xs font-medium",
                      NOTE_SURFACE[pin.color],
                      NOTE_INK,
                      NOTE_FOCUS
                    )}
                  >
                    {taskTitle(task)}
                  </button>
                ))}
              </div>
            ) : (
              <span className="flex-1 text-xs text-muted-foreground">Only you see your pins</span>
            )}
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                NOTE_FOCUS
              )}
            >
              {collapsed ? "Expand" : "Collapse"}
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition-transform", !collapsed && "rotate-180")}
                aria-hidden
              />
            </button>
          </>
        )}
      </div>

      {notes.length > 0 && !collapsed ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
            <div className="flex gap-3.5 overflow-x-auto px-1.5 pb-3 pt-3">
              {notes.map((note, index) => (
                <StickyNote key={note.pin.taskId} note={note} tilt={TILT[index % TILT.length]} {...noteProps} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      ) : null}
    </section>
  );
}

function StickyNote({
  note,
  tilt,
  subtaskMap,
  canMarkDone,
  onOpen,
  onUnpin,
  onMarkDone,
  onUpdate,
}: Omit<PinnedNotesProps, "notes" | "onReorder"> & { note: PinnedNote; tilt: string }) {
  const { pin, task } = note;
  const { listeners, attributes, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: pin.taskId });
  const { text, setText, discardPending } = useNoteText(pin, onUpdate);

  const title = taskTitle(task);
  const due = dueLabel(task.dueDate);
  const subtasks = subtaskMap[task.id];
  const subtaskTotal = subtasks?.total ?? task.subtasks?.length ?? 0;
  const subtaskDone = subtasks?.completed ?? task.subtasks?.filter((s) => s.completed).length ?? 0;
  const priority = task.priority
    ? task.priority.charAt(0).toUpperCase() + task.priority.slice(1).toLowerCase()
    : null;
  const stopDrag = (e: React.PointerEvent) => e.stopPropagation();

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("w-[204px] shrink-0", isDragging && "z-10")}
      data-cy={`pinned-note-${pin.taskId}`}
    >
      <article
        aria-label={`Pinned: ${title}`}
        onPointerDown={listeners?.onPointerDown as React.PointerEventHandler | undefined}
        className={cn(
          "relative flex h-[132px] cursor-grab flex-col gap-1 rounded-[3px] rounded-br-[12px] px-3 pb-1.5 pt-3",
          "shadow-[0_6px_12px_-5px_rgba(60,45,10,0.22)] transition-transform duration-200 motion-reduce:transition-none dark:shadow-[0_6px_12px_-5px_rgba(0,0,0,0.6)]",
          "hover:rotate-0",
          isDragging ? "rotate-0 cursor-grabbing opacity-90" : tilt,
          NOTE_SURFACE[pin.color],
          NOTE_INK
        )}
      >
        <button
          type="button"
          onPointerDown={stopDrag}
          onClick={() => {
            // Hand over unsaved text so Undo restores it, instead of saving to a pin that's gone.
            discardPending();
            onUnpin({ ...note, pin: { ...pin, note: text } });
          }}
          aria-label={`Unpin ${title}`}
          title="Unpin"
          className={cn("absolute -top-2.5 left-1/2 -ml-3 grid h-6 w-6 place-items-center rounded-full", NOTE_FOCUS)}
        >
          <span
            aria-hidden
            className="h-3.5 w-3.5 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff9aa2_0,#d92f3f_45%,#b3202f_100%)] shadow-[1px_3px_3px_rgba(0,0,0,0.3)]"
          />
        </button>

        <div className="flex items-start gap-1">
          <button
            type="button"
            onClick={() => onOpen(task)}
            title={title}
            className={cn(
              "min-w-0 flex-1 truncate rounded text-left text-sm font-semibold leading-tight hover:underline",
              NOTE_FOCUS
            )}
          >
            {title}
          </button>
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            onKeyDown={listeners?.onKeyDown as React.KeyboardEventHandler | undefined}
            aria-label={`Reorder ${title}`}
            className={cn("-mr-1 cursor-grab rounded opacity-60 hover:opacity-100", NOTE_FOCUS)}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPointerDown={stopDrag}
          maxLength={NOTE_MAX_LENGTH}
          aria-label={`Note for ${title}`}
          placeholder="Write a reminder…"
          className={cn(
            "min-h-0 w-full flex-1 cursor-text resize-none rounded bg-transparent text-xs leading-snug",
            "placeholder:text-[#574d36] dark:placeholder:text-[#ddd5bd]",
            NOTE_FOCUS
          )}
        />

        <p className={cn("flex gap-1.5 truncate text-[11px] font-medium", NOTE_INK_SOFT)}>
          {due ? <span className={cn(due.overdue && cn("font-semibold", NOTE_INK))}>{due.text}</span> : null}
          {priority ? <span>{priority}</span> : null}
          {subtaskTotal > 0 ? (
            <span className="inline-flex items-center gap-1" title={`${subtaskDone} of ${subtaskTotal} subtasks done`}>
              <ListChecks className="h-3 w-3" aria-hidden />
              {subtaskDone}/{subtaskTotal}
              <span className="sr-only"> subtasks</span>
            </span>
          ) : null}
        </p>

        <div className="-ml-1 flex items-center" onPointerDown={stopDrag}>
          {PIN_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => onUpdate(pin.taskId, { color })}
              aria-label={`Make note ${color}`}
              aria-pressed={pin.color === color}
              className={cn("grid h-6 w-6 place-items-center rounded-full", NOTE_FOCUS)}
            >
              <span
                className={cn(
                  "h-3 w-3 rounded-full",
                  SWATCH[color],
                  pin.color === color && "outline outline-[1.5px] outline-offset-2 outline-current"
                )}
              />
            </button>
          ))}
          {canMarkDone(task) ? (
            <button
              type="button"
              onClick={() => onMarkDone(note)}
              className={cn(
                "ml-auto rounded-md border border-current px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10",
                NOTE_FOCUS
              )}
            >
              Mark done
            </button>
          ) : null}
        </div>
      </article>
    </div>
  );
}

/** Local note text that saves shortly after typing stops, and on unmount if a save is still waiting. */
function useNoteText(pin: PinnedTask, onUpdate: PinnedNotesProps["onUpdate"]) {
  const [text, setTextState] = useState(pin.note);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(() => {});

  useEffect(() => {
    save.current = () => {
      clearTimeout(timer.current);
      if (pending.current === null) return;
      const note = pending.current;
      pending.current = null;
      onUpdate(pin.taskId, { note });
    };
  });

  useEffect(() => {
    if (pending.current === null) setTextState(pin.note);
  }, [pin.note]);

  useEffect(() => () => save.current(), []);

  function setText(value: string) {
    setTextState(value);
    pending.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), SAVE_DELAY_MS);
  }

  function discardPending() {
    clearTimeout(timer.current);
    pending.current = null;
  }

  return { text, setText, discardPending };
}
