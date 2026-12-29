/**
 * New subtasks are due by the end of the user's current day, so they can be saved without picking a date.
 * In a recurring run they are due on the run's date instead.
 */
export function defaultSubtaskDue(
  runDueDate?: string | null,
  now = new Date()
): { dueDate: string; dueTime: string } {
  if (runDueDate) return { dueDate: runDueDate.slice(0, 10), dueTime: "23:59" };
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return { dueDate: `${now.getFullYear()}-${month}-${day}`, dueTime: "23:59" };
}
