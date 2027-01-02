import * as React from "react";
import { isTinyMceUiTarget } from "@/lib/tinymce-dialog";

/**
 * Lets TinyMCE's floating menus and its link dialog work inside a modal popup. They render at the
 * end of `<body>`, where the popup's focus trap would pull focus straight back out of them.
 */
export function useTinyMceInDialog(active: boolean) {
  React.useEffect(() => {
    if (!active) return;
    // The focus trap listens on `document`, so stopping at `<body>` hides these events from it only.
    const onFocusIn = (event: FocusEvent) => {
      if (isTinyMceUiTarget(event.target)) event.stopPropagation();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (isTinyMceUiTarget(event.relatedTarget)) event.stopPropagation();
    };
    document.body.addEventListener("focusin", onFocusIn);
    document.body.addEventListener("focusout", onFocusOut);
    return () => {
      document.body.removeEventListener("focusin", onFocusIn);
      document.body.removeEventListener("focusout", onFocusOut);
    };
  }, [active]);
}
