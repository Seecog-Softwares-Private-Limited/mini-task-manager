"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedbackFormDialog } from "@/components/feedbacks/feedback-form-dialog";
import { cn } from "@/lib/utils";

type FeedbackTriggerButtonProps = {
  className?: string;
  showLabel?: boolean;
};

/** Header control for customers to submit feedback (visible to super admins only after submit). */
export function FeedbackTriggerButton({
  className,
  showLabel = false,
}: FeedbackTriggerButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size={showLabel ? "sm" : "icon"}
        className={cn(
          "relative shrink-0 text-sky-600 hover:bg-sky-500/10 hover:text-sky-700 dark:text-sky-300 dark:hover:text-sky-200",
          showLabel && "gap-1.5 px-2.5",
          className
        )}
        onClick={() => setOpen(true)}
        aria-label="Send feedback"
        title="Send feedback"
      >
        <span className="relative inline-flex">
          <Sparkles className="h-[18px] w-[18px]" />
          <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-amber-400 ring-2 ring-background" />
        </span>
        {showLabel ? <span className="text-sm font-medium">Feedback</span> : null}
      </Button>
      <FeedbackFormDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
