import type { Editor as TinyMceEditorType } from "tinymce";

/**
 * Curated text-color palette (muted, Notion-style tones rather than TinyMCE's
 * default saturated swatch grid) — picked for readability on both light and
 * dark content backgrounds.
 */
export const PREMIUM_TEXT_COLORS: Array<{ label: string; hex: string }> = [
  { label: "Black", hex: "#1F1F1F" },
  { label: "Gray", hex: "#9B9A97" },
  { label: "Brown", hex: "#9F6B53" },
  { label: "Orange", hex: "#D9730D" },
  { label: "Yellow", hex: "#CB912F" },
  { label: "Green", hex: "#448361" },
  { label: "Teal", hex: "#2B8A7A" },
  { label: "Blue", hex: "#337EA9" },
  { label: "Purple", hex: "#9065B0" },
  { label: "Pink", hex: "#C14C8A" },
  { label: "Red", hex: "#D44C47" },
];

const STYLE_ID = "premium-color-picker-styles";
const POPOVER_CLASS = "premium-color-popover";

// Hue columns × lightness rows for the "any color" spectrum grid — a tint-to-shade
// field (light at top, vivid in the middle, dark at bottom) spanning the full hue
// wheel, rather than just the 11 curated tones above.
const SPECTRUM_HUES = [0, 30, 60, 90, 150, 180, 210, 240, 270, 300, 330];
const SPECTRUM_LIGHTNESS = [90, 78, 64, 50, 36, 22];
const SPECTRUM_SATURATION = 68;

function hslToHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function ensureStylesInjected() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .${POPOVER_CLASS} {
      position: fixed;
      z-index: 2147483000;
      pointer-events: auto;
      padding: 10px;
      border-radius: 14px;
      background: var(--pcp-bg, #ffffff);
      border: 1px solid var(--pcp-border, rgba(0,0,0,0.08));
      box-shadow: 0 12px 32px -8px rgba(0,0,0,0.28), 0 2px 8px rgba(0,0,0,0.08);
      width: 220px;
      max-height: calc(100vh - 32px);
      overflow-y: auto;
    }
    .pcp-view {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .pcp-section-label {
      grid-column: 1 / -1;
      font-size: 11px;
      font-weight: 500;
      color: var(--pcp-default-fg, #8a8a86);
      margin: 6px 0 -2px;
    }
    .${POPOVER_CLASS}[data-theme="dark"] {
      --pcp-bg: #262626;
      --pcp-border: rgba(255,255,255,0.1);
      --pcp-ring: rgba(255,255,255,0.9);
    }
    .${POPOVER_CLASS} button.pcp-swatch {
      all: unset;
      box-sizing: border-box;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.08s ease, box-shadow 0.08s ease;
      border: 1px solid rgba(0,0,0,0.08);
    }
    .${POPOVER_CLASS} button.pcp-swatch:hover {
      transform: scale(1.08);
    }
    .${POPOVER_CLASS} button.pcp-swatch:active {
      transform: scale(0.96);
    }
    .${POPOVER_CLASS} button.pcp-swatch[data-selected="true"] {
      box-shadow: 0 0 0 2px var(--pcp-bg, #fff), 0 0 0 4px var(--pcp-ring, #111);
    }
    .${POPOVER_CLASS} button.pcp-swatch svg {
      width: 14px;
      height: 14px;
      filter: drop-shadow(0 1px 1px rgba(0,0,0,0.35));
    }
    .${POPOVER_CLASS} button.pcp-default {
      grid-column: span 4;
      width: 100%;
      height: 30px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      justify-content: center;
      background: var(--pcp-default-bg, rgba(0,0,0,0.04));
      color: var(--pcp-default-fg, #44403c);
      border: 1px solid transparent;
      margin-bottom: 2px;
    }
    .${POPOVER_CLASS}[data-theme="dark"] button.pcp-default {
      --pcp-default-bg: rgba(255,255,255,0.08);
      --pcp-default-fg: #e5e5e5;
    }
    .${POPOVER_CLASS} button.pcp-default:hover {
      filter: brightness(0.95);
    }
    .pcp-spectrum-grid {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: repeat(${SPECTRUM_HUES.length}, 1fr);
      gap: 2px;
    }
    .${POPOVER_CLASS} button.pcp-spectrum-cell {
      all: unset;
      box-sizing: border-box;
      width: 100%;
      aspect-ratio: 1;
      cursor: pointer;
      transition: transform 0.08s ease;
    }
    .${POPOVER_CLASS} button.pcp-spectrum-cell:first-child {
      border-radius: 4px 0 0 0;
    }
    .${POPOVER_CLASS} button.pcp-spectrum-cell:hover {
      transform: scale(1.15);
      position: relative;
      z-index: 1;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    }
  `;
  document.head.appendChild(style);
}

function closestColorLabel(hex: string): string {
  const match = PREMIUM_TEXT_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase());
  return match?.label ?? hex;
}

/**
 * Registers a "premiumforecolor" toolbar button — a small curated color
 * popover that replaces TinyMCE's default swatch dropdown (used instead of
 * `forecolor` in the toolbar string). Built as a plain fixed-position DOM
 * popover (not TinyMCE's internal floating menu) so a single click always
 * reaches the swatch's own handler directly, with no intermediate tap/menu
 * reposition step to race against.
 */
export function registerPremiumColorButton(editor: TinyMceEditorType) {
  let popoverEl: HTMLDivElement | null = null;
  let closeListenersAttached = false;

  function setEditAreaInert(inert: boolean) {
    // Any element containing an <iframe> gets promoted to its own compositing
    // layer that intercepts hit-testing as a unit. Disabling pointer-events on
    // a descendant just makes the browser fall back to the next enabled
    // ANCESTOR within that layer — confirmed by chasing this up through
    // .tox-edit-area, .tox-sidebar-wrap, and .tox-tinymce itself, and still
    // landing on the task-detail dialog that wraps the whole editor (also
    // promoted, since it transitively contains the same iframe). Walking up
    // one selector at a time doesn't terminate; disabling the entire page
    // does. The popover opts back in with pointer-events: auto (set where
    // it's created), which — per the CSS spec — overrides the inherited
    // `none` for itself and its own children regardless of what's disabled
    // above it. The "Text color" button can no longer toggle the popover
    // closed while it's open as a result; outside-click and Escape still do.
    document.body.style.pointerEvents = inert ? "none" : "";
  }

  function closePopover() {
    if (popoverEl) {
      popoverEl.remove();
      popoverEl = null;
      setEditAreaInert(false);
    }
  }

  function onDocPointerDown(e: PointerEvent) {
    if (!popoverEl) return;
    const target = e.target as Node;
    const btn = editor
      .getContainer()
      .querySelector('button[aria-label="Text color"]');
    if (popoverEl.contains(target) || (btn && btn.contains(target))) return;
    closePopover();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") closePopover();
  }

  function attachCloseListenersOnce() {
    if (closeListenersAttached) return;
    closeListenersAttached = true;
    document.addEventListener("pointerdown", onDocPointerDown, true);
    document.addEventListener("keydown", onKeydown, true);
    editor.on("remove", () => {
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("keydown", onKeydown, true);
      closePopover();
    });
  }

  editor.ui.registry.addButton("premiumforecolor", {
    icon: "text-color",
    tooltip: "Text color",
    onAction() {
      ensureStylesInjected();
      attachCloseListenersOnce();

      if (popoverEl) {
        closePopover();
        return;
      }

      // Capture the selection now, synchronously, while it's still intact —
      // by the time a swatch is clicked (a separate, later click on a
      // popover outside TinyMCE's own UI) the iframe has already lost focus
      // and its selection has collapsed, so there'd be nothing left to
      // color. Restoring this bookmark right before applying fixes that.
      const bookmark = editor.selection.getBookmark(2, true);

      const btn = editor
        .getContainer()
        .querySelector('button[aria-label="Text color"]') as HTMLElement | null;
      if (!btn) return;

      function applyColor(hex: string) {
        editor.focus();
        editor.selection.moveToBookmark(bookmark);
        // Not execCommand("mceApplyTextcolor", ...): that internal command
        // assumes TinyMCE's own registered forecolor toolbar button (which
        // tracks "last used color" state) exists. Since this toolbar uses a
        // custom button instead of the stock `forecolor` one, that state is
        // never initialized and the command throws. `formatter.apply` is
        // the stable, documented API the command itself delegates to.
        if (hex) {
          editor.formatter.apply("forecolor", { value: hex });
        } else {
          editor.formatter.remove("forecolor");
        }
      }

      const currentColor = (() => {
        // getNode() can return the selection's block ancestor (e.g. <p>)
        // rather than the inline <span> actually carrying the color, so
        // walk up from it looking for an explicit inline color.
        let node: Element | null = editor.selection.getNode();
        while (node && node !== editor.getBody()) {
          const color = editor.dom.getStyle(node, "color");
          if (color) return color;
          node = node.parentElement;
        }
        return "";
      })();

      const rect = btn.getBoundingClientRect();
      const pop = document.createElement("div");
      // Also tagged as tox-tinymce-aux so the main editor's blur-commit
      // helper (isTinyMceUiTarget) treats clicks inside this popover as
      // still "within the editor's UI" and doesn't fire a premature commit.
      pop.className = `${POPOVER_CLASS} tox-tinymce-aux`;
      pop.dataset.theme = editor.getParam("skin") === "oxide-dark" ? "dark" : "light";
      // A real mouse click's mousedown would otherwise shift browser focus
      // (and the iframe's text selection) away from the editor before the
      // swatch's click handler runs, so mceApplyTextcolor would have no
      // selection left to color. Prevent that default so the iframe keeps
      // focus and its selection throughout the click — the same technique
      // TinyMCE's own toolbar buttons rely on.
      pop.addEventListener("mousedown", (e) => e.preventDefault());

      function positionPopover() {
        const popRect = pop.getBoundingClientRect();
        let top = rect.bottom + 6;
        let left = rect.left;
        if (left + popRect.width > window.innerWidth - 8) {
          left = Math.max(8, window.innerWidth - popRect.width - 8);
        }
        if (top + popRect.height > window.innerHeight - 8) {
          top = Math.max(8, rect.top - popRect.height - 6);
        }
        pop.style.top = `${top}px`;
        pop.style.left = `${left}px`;
      }

      const view = document.createElement("div");
      view.className = "pcp-view";
      pop.appendChild(view);

      const defaultBtn = document.createElement("button");
      defaultBtn.type = "button";
      defaultBtn.className = "pcp-default";
      defaultBtn.textContent = "Default color";
      defaultBtn.addEventListener("click", () => {
        applyColor("");
        closePopover();
      });
      view.appendChild(defaultBtn);

      for (const { label, hex } of PREMIUM_TEXT_COLORS) {
        const swatch = document.createElement("button");
        swatch.type = "button";
        swatch.className = "pcp-swatch";
        swatch.style.background = hex;
        swatch.title = label;
        swatch.setAttribute("aria-label", label);
        const selected =
          currentColor &&
          (currentColor.toLowerCase() === hex.toLowerCase() ||
            closestColorLabel(currentColor) === label);
        if (selected) {
          swatch.dataset.selected = "true";
          swatch.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        }
        swatch.addEventListener("click", () => {
          applyColor(hex);
          closePopover();
        });
        view.appendChild(swatch);
      }

      // Any-color spectrum grid shown inline below the curated swatches,
      // rather than behind a toggle button that swaps the popover's content
      // without itself applying a color — every clickable cell in this
      // popover now goes straight through applyColor()+closePopover(), the
      // same path already proven to keep the host task-detail panel happy.
      // (An earlier toggle-button version, and before that a native OS
      // <input type="color"> picker, both intermittently caused the panel
      // to close mid-pick; the one thing they had in common was a click that
      // didn't itself apply a color.)
      const spectrumLabel = document.createElement("div");
      spectrumLabel.className = "pcp-section-label";
      spectrumLabel.textContent = "Any color";
      view.appendChild(spectrumLabel);

      const spectrumGrid = document.createElement("div");
      spectrumGrid.className = "pcp-spectrum-grid";
      for (const lightness of SPECTRUM_LIGHTNESS) {
        for (const hue of SPECTRUM_HUES) {
          const hex = hslToHex(hue, SPECTRUM_SATURATION, lightness);
          const cell = document.createElement("button");
          cell.type = "button";
          cell.className = "pcp-spectrum-cell";
          cell.style.background = hex;
          cell.setAttribute("aria-label", hex);
          cell.addEventListener("click", () => {
            applyColor(hex);
            closePopover();
          });
          spectrumGrid.appendChild(cell);
        }
      }
      view.appendChild(spectrumGrid);

      // Append inside the nearest <dialog> ancestor when the editor lives in
      // one (native <dialog> renders in the browser's top layer — a plain
      // document.body child, however high its z-index, can never stack
      // above it) so the popover isn't visually trapped behind the dialog.
      const dialogAncestor = btn.closest("dialog");
      (dialogAncestor ?? document.body).appendChild(pop);
      popoverEl = pop;
      setEditAreaInert(true);
      positionPopover();
    },
  });
}
