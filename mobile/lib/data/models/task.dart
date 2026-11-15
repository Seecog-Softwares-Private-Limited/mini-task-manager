import 'dart:convert';

import '../../core/utils/calendar_date.dart';
import '../../core/utils/html_plain_text.dart';
import 'subtask_completion_record.dart';

/// One of a checklist item's recent commenters, for the row's avatar stack.
class SubtaskCommenter {
  const SubtaskCommenter({
    required this.id,
    required this.name,
    this.avatarUrl,
  });

  final String id;
  final String name;
  final String? avatarUrl;

  factory SubtaskCommenter.fromJson(Map<String, dynamic> json) {
    return SubtaskCommenter(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? 'User',
      avatarUrl: _nullableString(json['avatarUrl']),
    );
  }
}

class TaskSubtask {
  const TaskSubtask({
    required this.id,
    required this.title,
    required this.completed,
    this.description,
    this.assigneeId,
    this.assigneeIds = const [],
    this.dueDate,
    this.dueTime,
    this.notifyMinutesBefore,
    this.status,
    this.priority,
    this.statusId,
    this.completionRecord,
    this.reporterId,
    this.createdAt,
    this.updatedAt,
    this.updatedBy,
    this.assignedAt,
    this.completedAt,
    this.note,
    this.commentCount = 0,
    this.commenters = const [],
    this.noteAuthor,
    this.noteAt,
    this.requireLocation = false,
  });

  final String id;
  final String title;
  final bool completed;
  final String? description;
  final String? assigneeId;
  final List<String> assigneeIds;
  final String? dueDate;
  final String? dueTime;

  /// Minutes before [dueTime] to notify assignees. null = inherit ritual / off.
  final int? notifyMinutesBefore;
  final String? status;
  final String? priority;
  final String? statusId;
  final SubtaskCompletionRecord? completionRecord;
  final String? reporterId;
  final String? createdAt;

  /// Bumped on status / meaningful edits so the item rises within its list bucket.
  final String? updatedAt;

  /// User who last edited this checklist item.
  final String? updatedBy;

  /// When assignees on this item were last changed.
  final String? assignedAt;

  /// ISO timestamp when marked done (lightweight; survives when full record is omitted).
  final String? completedAt;
  final String? note;

  /// Denormalized total comment count (roots + replies) for Planner row badges.
  final int commentCount;

  /// Up to 2 most-recent distinct commenters, newest first.
  final List<SubtaskCommenter> commenters;

  /// Author of [note] (the latest comment) — pairs with it so the preview
  /// row never shows a name/time from a different comment than the text.
  final SubtaskCommenter? noteAuthor;

  /// ISO timestamp [note]'s comment was posted.
  final String? noteAt;
  final bool requireLocation;

  /// Best available completion timestamp for UI chips.
  String? get effectiveCompletedAt {
    final top = completedAt?.trim();
    if (top != null && top.isNotEmpty) return top;
    final fromRecord = completionRecord?.completedAt.trim();
    if (fromRecord != null && fromRecord.isNotEmpty) return fromRecord;
    return null;
  }

  factory TaskSubtask.fromJson(Map<String, dynamic> json) {
    final rawRecord = json['completionRecord'];
    Map<String, dynamic>? recordMap;
    if (rawRecord is Map<String, dynamic>) {
      recordMap = rawRecord;
    } else if (rawRecord is Map) {
      recordMap = Map<String, dynamic>.from(rawRecord);
    }
    final record =
        recordMap != null ? SubtaskCompletionRecord.fromJson(recordMap) : null;
    final completedAt = _nullableString(json['completedAt']) ??
        (record?.completedAt.trim().isNotEmpty == true
            ? record!.completedAt
            : null);
    return TaskSubtask(
      id: json['id']?.toString() ?? '',
      title: stripHtmlToPlainText(json['title']?.toString()),
      completed: json['completed'] as bool? ?? false,
      description: _nullableString(json['description']),
      assigneeId: _nullableString(json['assigneeId']),
      assigneeIds: _parseStringList(json['assigneeIds']),
      dueDate: calendarDateString(json['dueDate']),
      dueTime: _nullableString(json['dueTime']),
      notifyMinutesBefore: _nullableInt(json['notifyMinutesBefore']),
      status: _nullableString(json['status']),
      priority: _nullableString(json['priority']),
      statusId: _nullableString(json['statusId']),
      completionRecord: record,
      reporterId: _nullableString(json['reporterId']),
      createdAt: _nullableString(json['createdAt']),
      updatedAt: _nullableString(json['updatedAt']),
      updatedBy: _nullableString(json['updatedBy']),
      assignedAt: _nullableString(json['assignedAt']),
      completedAt: completedAt,
      note: _nullableString(json['note']),
      commentCount: _nullableInt(json['commentCount']) ?? 0,
      commenters: (json['commenters'] as List<dynamic>? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(SubtaskCommenter.fromJson)
          .toList(),
      noteAuthor: json['noteAuthor'] is Map
          ? SubtaskCommenter.fromJson(
              Map<String, dynamic>.from(json['noteAuthor'] as Map))
          : null,
      noteAt: _nullableString(json['noteAt']),
      requireLocation: json['requireLocation'] == true,
    );
  }

  /// Prefer [server] fields, but keep local stamps the API may drop
  /// (completionRecord, updatedAt on older servers that whitelist-strip extras).
  static TaskSubtask coalesce(TaskSubtask local, TaskSubtask server) {
    var next = server;
    final serverStamp = server.effectiveCompletedAt;
    final localStamp = local.effectiveCompletedAt;
    if (server.completed &&
        (serverStamp == null || serverStamp.isEmpty) &&
        localStamp != null &&
        localStamp.isNotEmpty) {
      final src = local.completionRecord?.deviceInfo['source']?.toString();
      if (src != 'server') {
        next = next.copyWith(
          completionRecord: local.completionRecord,
          completedAt: localStamp,
        );
      }
    } else if (server.completed &&
        (server.completedAt == null || server.completedAt!.trim().isEmpty) &&
        serverStamp != null &&
        serverStamp.isNotEmpty) {
      next = next.copyWith(completedAt: serverStamp);
    }

    final localCreated = local.createdAt?.trim();
    if ((next.createdAt == null || next.createdAt!.trim().isEmpty) &&
        localCreated != null &&
        localCreated.isNotEmpty) {
      next = next.copyWith(createdAt: localCreated);
    }

    final localUpdated = local.updatedAt?.trim();
    if (localUpdated != null && localUpdated.isNotEmpty) {
      final localMs =
          DateTime.tryParse(localUpdated)?.millisecondsSinceEpoch ?? 0;
      final serverMs = DateTime.tryParse(next.updatedAt?.trim() ?? '')
              ?.millisecondsSinceEpoch ??
          0;
      if (localMs >= serverMs) {
        next = next.copyWith(
          updatedAt: localUpdated,
          updatedBy: local.updatedBy ?? next.updatedBy,
        );
      }
    }

    final localUpdatedBy = local.updatedBy?.trim();
    if ((next.updatedBy == null || next.updatedBy!.trim().isEmpty) &&
        localUpdatedBy != null &&
        localUpdatedBy.isNotEmpty) {
      next = next.copyWith(updatedBy: localUpdatedBy);
    }

    final localAssignedAt = local.assignedAt?.trim();
    if ((next.assignedAt == null || next.assignedAt!.trim().isEmpty) &&
        localAssignedAt != null &&
        localAssignedAt.isNotEmpty) {
      next = next.copyWith(assignedAt: localAssignedAt);
    }
    return next;
  }

  TaskSubtask copyWith({
    String? id,
    String? title,
    bool? completed,
    String? description,
    String? assigneeId,
    List<String>? assigneeIds,
    String? dueDate,
    String? dueTime,
    int? notifyMinutesBefore,
    bool clearNotifyMinutesBefore = false,
    String? status,
    String? priority,
    String? statusId,
    SubtaskCompletionRecord? completionRecord,
    bool clearCompletionRecord = false,
    String? reporterId,
    String? createdAt,
    String? updatedAt,
    String? updatedBy,
    String? assignedAt,
    String? completedAt,
    bool clearCompletedAt = false,
    String? note,
    bool clearNote = false,
    int? commentCount,
    List<SubtaskCommenter>? commenters,
    SubtaskCommenter? noteAuthor,
    String? noteAt,
    bool clearDueDate = false,
    bool clearDueTime = false,
    bool? requireLocation,
  }) {
    return TaskSubtask(
      id: id ?? this.id,
      title: title ?? this.title,
      completed: completed ?? this.completed,
      description: description ?? this.description,
      assigneeId: assigneeId ?? this.assigneeId,
      assigneeIds: assigneeIds ?? this.assigneeIds,
      dueDate: clearDueDate ? null : (dueDate ?? this.dueDate),
      // Time-only reminders are valid (planner checklist): clearDueDate must not wipe dueTime/notify.
      dueTime: clearDueTime ? null : (dueTime ?? this.dueTime),
      notifyMinutesBefore: clearNotifyMinutesBefore || clearDueTime
          ? null
          : (notifyMinutesBefore ?? this.notifyMinutesBefore),
      status: status ?? this.status,
      priority: priority ?? this.priority,
      statusId: statusId ?? this.statusId,
      completionRecord: clearCompletionRecord
          ? null
          : (completionRecord ?? this.completionRecord),
      reporterId: reporterId ?? this.reporterId,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      updatedBy: updatedBy ?? this.updatedBy,
      assignedAt: assignedAt ?? this.assignedAt,
      completedAt: clearCompletedAt ? null : (completedAt ?? this.completedAt),
      note: clearNote ? null : (note ?? this.note),
      commentCount: commentCount ?? this.commentCount,
      commenters: commenters ?? this.commenters,
      noteAuthor: noteAuthor ?? this.noteAuthor,
      noteAt: noteAt ?? this.noteAt,
      requireLocation: requireLocation ?? this.requireLocation,
    );
  }
}

class Task {
  const Task({
    required this.id,
    required this.projectId,
    required this.organizationId,
    required this.title,
    required this.priority,
    required this.reporterId,
    required this.loggedMinutes,
    required this.createdAt,
    required this.updatedAt,
    this.updatedBy,
    this.assigneesUpdatedAt,
    this.description,
    this.statusId,
    this.assigneeId,
    this.assigneeIds = const [],
    this.tags = const [],
    this.dueDate,
    this.dueTime,
    this.completedAt,
    this.subtasks = const [],
    this.recurringTemplateId,
    this.recurrenceType,
    this.recurrenceSequence,
    this.requireLocation = false,
    this.epicId,
  });

  final String id;
  final String projectId;
  final String organizationId;
  final String title;
  final String? description;
  final String? statusId;
  final String priority;
  final String? assigneeId;
  final List<String> assigneeIds;
  final List<String> tags;
  final String reporterId;
  final String? updatedBy;
  final String? assigneesUpdatedAt;
  final String? dueDate;
  final String? dueTime;
  final String? completedAt;
  final int loggedMinutes;
  final List<TaskSubtask> subtasks;
  final String? recurringTemplateId;
  final String? recurrenceType;
  final int? recurrenceSequence;
  final bool requireLocation;
  final String createdAt;
  final String updatedAt;
  final String? epicId;

  int get completedSubtasks => subtasks.where((s) => s.completed).length;

  factory Task.fromJson(Map<String, dynamic> json) {
    return Task(
      id: _asString(json['id']),
      projectId: _asString(json['projectId']),
      organizationId: _asString(json['organizationId']),
      title: stripHtmlToPlainText(_asString(json['title'])),
      description: _nullableString(json['description']),
      statusId: _nullableString(json['statusId']),
      priority: _asString(json['priority'], fallback: 'medium'),
      assigneeId: _nullableString(json['assigneeId']),
      assigneeIds: _parseStringList(json['assigneeIds']),
      tags: _parseTags(json['tags']),
      reporterId: _asString(json['reporterId']),
      updatedBy: _nullableString(json['updatedBy']),
      assigneesUpdatedAt: _nullableDateString(json['assigneesUpdatedAt']),
      dueDate: calendarDateString(json['dueDate']),
      dueTime: _nullableString(json['dueTime']),
      completedAt: _nullableDateString(json['completedAt']),
      loggedMinutes: json['loggedMinutes'] is int
          ? json['loggedMinutes'] as int
          : int.tryParse('${json['loggedMinutes']}') ?? 0,
      subtasks: _parseSubtasks(json['subtasks']),
      recurringTemplateId: _nullableString(json['recurringTemplateId']),
      recurrenceType: _nullableString(json['recurrenceType']),
      recurrenceSequence: json['recurrenceSequence'] is int
          ? json['recurrenceSequence'] as int
          : int.tryParse('${json['recurrenceSequence']}'),
      requireLocation: json['requireLocation'] == true,
      createdAt: _nullableDateString(json['createdAt']) ?? '',
      updatedAt: _nullableDateString(json['updatedAt']) ?? '',
      epicId: _nullableString(json['epicId']),
    );
  }

  Task copyWith({
    String? statusId,
    List<TaskSubtask>? subtasks,
    String? title,
    String? priority,
    String? dueDate,
    String? dueTime,
    bool clearDueDate = false,
    bool clearDueTime = false,
    List<String>? tags,
    List<String>? assigneeIds,
    bool? requireLocation,
    String? updatedBy,
    String? assigneesUpdatedAt,
    String? updatedAt,
    String? epicId,
    bool clearEpicId = false,
  }) {
    return Task(
      id: id,
      projectId: projectId,
      organizationId: organizationId,
      title: title ?? this.title,
      description: description,
      statusId: statusId ?? this.statusId,
      priority: priority ?? this.priority,
      assigneeId: assigneeId,
      assigneeIds: assigneeIds ?? this.assigneeIds,
      tags: tags ?? this.tags,
      reporterId: reporterId,
      updatedBy: updatedBy ?? this.updatedBy,
      assigneesUpdatedAt: assigneesUpdatedAt ?? this.assigneesUpdatedAt,
      dueDate: clearDueDate ? null : (dueDate ?? this.dueDate),
      dueTime: clearDueDate || clearDueTime ? null : (dueTime ?? this.dueTime),
      completedAt: completedAt,
      loggedMinutes: loggedMinutes,
      subtasks: subtasks ?? this.subtasks,
      recurringTemplateId: recurringTemplateId,
      recurrenceType: recurrenceType,
      recurrenceSequence: recurrenceSequence,
      requireLocation: requireLocation ?? this.requireLocation,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      epicId: clearEpicId ? null : (epicId ?? this.epicId),
    );
  }
}

List<String> _parseTags(dynamic rawTags) {
  if (rawTags is! List) return const [];
  return rawTags
      .map((tag) {
        if (tag is String) return tag.trim();
        if (tag is Map<String, dynamic>) {
          final name = (tag['name'] ?? tag['label'] ?? '').toString().trim();
          return name;
        }
        return '';
      })
      .where((tag) => tag.isNotEmpty)
      .toList();
}

String _asString(dynamic value, {String fallback = ''}) {
  if (value == null) return fallback;
  return value.toString();
}

String? _nullableString(dynamic value) {
  if (value == null) return null;
  final text = value.toString().trim();
  return text.isEmpty ? null : text;
}

int? _nullableInt(dynamic value) {
  if (value == null) return null;
  if (value is int) return value;
  return int.tryParse(value.toString());
}

String? _nullableDateString(dynamic value) {
  if (value == null) return null;
  if (value is String) return value;
  if (value is DateTime) return value.toIso8601String();
  return value.toString();
}

List<String> _parseStringList(dynamic raw) {
  if (raw is! List) return const [];
  return raw
      .map((item) => item.toString())
      .where((item) => item.isNotEmpty)
      .toList();
}

List<TaskSubtask> _parseSubtasks(dynamic rawSubtasks) {
  final items = <Map<String, dynamic>>[];

  void addItem(dynamic item) {
    if (item is Map<String, dynamic>) {
      items.add(item);
    }
  }

  if (rawSubtasks is List) {
    for (final item in rawSubtasks) {
      addItem(item);
    }
  } else if (rawSubtasks is String && rawSubtasks.trim().isNotEmpty) {
    try {
      final decoded = jsonDecode(rawSubtasks);
      if (decoded is List) {
        for (final item in decoded) {
          addItem(item);
        }
      }
    } catch (_) {
      return const [];
    }
  }

  return items.map(TaskSubtask.fromJson).toList();
}
