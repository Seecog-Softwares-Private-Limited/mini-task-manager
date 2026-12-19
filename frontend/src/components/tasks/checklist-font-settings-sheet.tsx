"use client";

import { Type } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useChecklistFontPreference } from "@/hooks/use-checklist-font-preference";
import {
  CHECKLIST_FONT_FAMILY_OPTIONS,
  CHECKLIST_FONT_SIZE_OPTIONS,
  getChecklistFontStyle,
  isChecklistFontFamily,
  isChecklistFontSize,
} from "@/lib/checklist-fonts";

interface ChecklistFontSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Bottom sheet for the per-account checklist font family + size preference. */
export function ChecklistFontSettingsSheet({ open, onOpenChange }: ChecklistFontSettingsSheetProps) {
  const { fontFamily, fontSize, setFontFamily, setFontSize } = useChecklistFontPreference();
  const previewStyle = getChecklistFontStyle(fontFamily, fontSize);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-w-md rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Checklist font</SheetTitle>
          <SheetDescription>
            Only changes how checklist items look for you — other people on this task keep their own setting.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-2 space-y-4">
          <div className="space-y-1.5">
            <Label>Font family</Label>
            <Select
              value={fontFamily}
              onValueChange={(value) => {
                if (isChecklistFontFamily(value)) setFontFamily(value);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECKLIST_FONT_FAMILY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Font size</Label>
            <Select
              value={fontSize}
              onValueChange={(value) => {
                if (isChecklistFontSize(value)) setFontSize(value);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECKLIST_FONT_SIZE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-lg border bg-muted/30 px-3.5 py-2.5">
            <p className="mb-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground/70">
              Preview
            </p>
            <p style={previewStyle} className="font-medium text-foreground/90">
              Pack the delivery boxes for tomorrow
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

interface ChecklistFontSettingsButtonProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Small icon button that opens {@link ChecklistFontSettingsSheet}. */
export function ChecklistFontSettingsButton({ open, onOpenChange }: ChecklistFontSettingsButtonProps) {
  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        aria-label="Checklist font settings"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground/50 transition-colors hover:bg-violet-500/10 hover:text-violet-600 dark:hover:text-violet-400"
      >
        <Type className="h-3.5 w-3.5" aria-hidden />
      </button>
      <ChecklistFontSettingsSheet open={open} onOpenChange={onOpenChange} />
    </>
  );
}
