import * as React from "react";
import { isTinyMceUiTarget } from "@/lib/tinymce-dialog";

/** Lets the click that left the area land before the layout changes under it. */
const LEAVE_DELAY_MS = 320;

/**
 * Calls `onLeave` once the user clicks or tabs out of `areaRef`. The rich-text editor's floating
 * menus and the description popup count as inside, although they render elsewhere on the page.
 */
export function useLeaveArea(
  areaRef: React.RefObject<HTMLElement | null>,
  active: boolean,
  onLeave: () => void
) {
  const onLeaveRef = React.useRef(onLeave);
  onLeaveRef.current = onLeave;

  React.useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onInteract = (event: Event) => {
      const area = areaRef.current;
      const target = event.target;
      if (!area || !(target instanceof Node)) return;
      // Dialogs focus their own container when the focused element goes away; nobody left.
      if (event.type === "focusin" && target.contains(area)) return;
      clearTimeout(timer);
      if (
        area.contains(target) ||
        isTinyMceUiTarget(target) ||
        document.querySelector("[data-description-view]")
      ) {
        return;
      }
      timer = setTimeout(() => {
        // Clicks inside the editor's iframe are not seen here, but its focus is.
        if (!area.contains(document.activeElement)) onLeaveRef.current();
      }, LEAVE_DELAY_MS);
    };

    document.addEventListener("pointerdown", onInteract, true);
    document.addEventListener("focusin", onInteract, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onInteract, true);
      document.removeEventListener("focusin", onInteract, true);
    };
  }, [active, areaRef]);
}
