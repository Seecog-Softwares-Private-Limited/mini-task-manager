/** Returns true when the event target is part of TinyMCE UI (including portaled menus). */
export function isTinyMceUiTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(".tox-tinymce, .tox-tinymce-aux, .tox-dialog-wrap, .tox-dialog")
  );
}
