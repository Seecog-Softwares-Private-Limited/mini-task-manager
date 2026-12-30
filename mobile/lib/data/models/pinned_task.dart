enum PinColor { yellow, pink, blue, green }

/// One of the current user's own pins, never another member's.
class PinnedTask {
  const PinnedTask({
    required this.taskId,
    this.note = '',
    this.color = PinColor.yellow,
  });

  final String taskId;
  final String note;
  final PinColor color;

  factory PinnedTask.fromJson(Map<String, dynamic> json) => PinnedTask(
        taskId: json['taskId'] as String,
        note: json['note'] as String? ?? '',
        color: PinColor.values.asNameMap()[json['color']] ?? PinColor.yellow,
      );

  PinnedTask copyWith({String? note, PinColor? color}) => PinnedTask(
        taskId: taskId,
        note: note ?? this.note,
        color: color ?? this.color,
      );
}
