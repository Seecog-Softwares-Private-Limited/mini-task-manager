/// New subtasks are due by the end of the user's current day, so they can be
/// saved without picking a date. In a recurring run they are due on the run's
/// date instead. Mirrors web `defaultSubtaskDue`.
({String dueDate, String dueTime}) defaultSubtaskDue({
  String? runDueDate,
  DateTime? now,
}) {
  if (runDueDate != null && runDueDate.length >= 10) {
    return (dueDate: runDueDate.substring(0, 10), dueTime: '23:59');
  }
  final today = now ?? DateTime.now();
  final month = today.month.toString().padLeft(2, '0');
  final day = today.day.toString().padLeft(2, '0');
  return (dueDate: '${today.year}-$month-$day', dueTime: '23:59');
}
