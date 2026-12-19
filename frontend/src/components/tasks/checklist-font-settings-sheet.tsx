"use client";

import * as React from "react";
import { Check, ChevronDown, Minus, Plus, Search, Settings2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DropdownScrollList } from "@/components/ui/dropdown-scroll-list";
import { cn } from "@/lib/utils";
import { useChecklistFontPreference } from "@/hooks/use-checklist-font-preference";
import {
  CHECKLIST_FONT_FAMILY_OPTIONS,
  CHECKLIST_FONT_SIZE_MAX,
  CHECKLIST_FONT_SIZE_MIN,
  ensureAllChecklistFontsLoaded,
  getChecklistFontStyle,
} from "@/lib/checklist-fonts";

const POPOVER_Z = "z-[110]";

function FontFamilyPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    if (open) ensureAllChecklistFontsLoaded();
  }, [open]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q
      ? CHECKLIST_FONT_FAMILY_OPTIONS.filter((option) =>
          (option.value || "Default").toLowerCase().includes(q)
        )
      : CHECKLIST_FONT_FAMILY_OPTIONS;
    const groups = new Map<string, typeof base>();
    for (const option of base) {
      const key = option.value ? option.category : "Default";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(option);
    }
    return groups;
  }, [search]);

  const selectedLabel = value || "Default";

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-9 w-full items-center justify-between rounded-lg border border-input bg-background px-3 text-sm shadow-sm transition-colors hover:border-primary/30"
        >
          <span style={value ? { fontFamily: `"${value}", sans-serif` } : undefined} className="truncate">
            {selectedLabel}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={cn("w-[--radix-dropdown-menu-trigger-width] min-w-[260px] p-0", POPOVER_Z)}
        sideOffset={6}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${CHECKLIST_FONT_FAMILY_OPTIONS.length - 1}+ fonts...`}
              className="h-9 pl-8 text-xs"
              aria-label="Search fonts"
            />
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownScrollList className="max-h-72">
          {filtered.size === 0 && (
            <div className="px-2 py-3 text-center text-xs text-muted-foreground">No matching fonts</div>
          )}
          {Array.from(filtered.entries()).map(([category, options]) => (
            <React.Fragment key={category}>
              <DropdownMenuLabel className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                {category}
              </DropdownMenuLabel>
              {options.map((option) => {
                const checked = option.value === value;
                return (
                  <DropdownMenuItem
                    key={option.value || "__default"}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    className="rounded-md py-1.5"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        style={option.value ? { fontFamily: `"${option.value}", sans-serif` } : undefined}
                        className="truncate text-[13px]"
                      >
                        {option.value || "Default"}
                      </span>
                      {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />}
                    </div>
                  </DropdownMenuItem>
                );
              })}
            </React.Fragment>
          ))}
        </DropdownScrollList>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FontSizeStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label="Decrease font size"
        disabled={value <= CHECKLIST_FONT_SIZE_MIN}
        onClick={() => onChange(Math.max(CHECKLIST_FONT_SIZE_MIN, value - 1))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-input bg-background shadow-sm transition-colors hover:border-primary/30 disabled:opacity-40"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden />
      </button>
      <input
        type="range"
        min={CHECKLIST_FONT_SIZE_MIN}
        max={CHECKLIST_FONT_SIZE_MAX}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
        aria-label="Font size in pixels"
      />
      <button
        type="button"
        aria-label="Increase font size"
        disabled={value >= CHECKLIST_FONT_SIZE_MAX}
        onClick={() => onChange(Math.min(CHECKLIST_FONT_SIZE_MAX, value + 1))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-input bg-background shadow-sm transition-colors hover:border-primary/30 disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
      </button>
      <span className="w-12 shrink-0 text-right text-sm font-medium tabular-nums text-foreground/85">
        {value}px
      </span>
    </div>
  );
}

interface ChecklistFontSettingsButtonProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Colorful icon button that opens a compact anchored popover for the checklist font preference. */
export function ChecklistFontSettingsButton({ open, onOpenChange }: ChecklistFontSettingsButtonProps) {
  const { fontFamily, fontSize, setFontFamily, setFontSize } = useChecklistFontPreference();
  const previewStyle = getChecklistFontStyle(fontFamily, fontSize);

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Checklist font settings"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-sm shadow-violet-500/30 transition-all hover:shadow-md hover:shadow-violet-500/40 hover:brightness-110 active:scale-95"
        >
          <Settings2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className={cn("w-80 space-y-4 p-4", POPOVER_Z)}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold leading-tight">Checklist font</p>
            <p className="text-[11px] leading-tight text-muted-foreground">Only visible to you</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Font family</Label>
          <FontFamilyPicker value={fontFamily} onChange={setFontFamily} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Font size</Label>
          <FontSizeStepper value={fontSize} onChange={setFontSize} />
        </div>
        <div>
          <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground/60">
            Preview
          </p>
          <div className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-3 shadow-sm">
            <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] border border-border bg-background" />
            <span style={previewStyle} className="text-foreground/90">
              Pack the delivery boxes for tomorrow
            </span>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
