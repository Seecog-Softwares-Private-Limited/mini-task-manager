import 'package:dio/dio.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_exception.dart';
import '../models/recurring.dart';
import '../models/task.dart';

class RecurringRepository {
  RecurringRepository({required ApiClient apiClient}) : _api = apiClient;

  final ApiClient _api;

  Future<RecurringSummary> fetchSummary({
    required String organizationId,
    String? projectId,
  }) async {
    try {
      final response = await _api.dio.get<Map<String, dynamic>>(
        '/recurring-tasks/summary',
        queryParameters: projectId != null ? {'projectId': projectId} : null,
        options: _api.withOrgHeader(organizationId),
      );
      return RecurringSummary.fromJson(response.data ?? const {});
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<RecurringAnalytics> fetchAnalytics({
    required String organizationId,
    String? projectId,
    int days = 30,
  }) async {
    try {
      final response = await _api.dio.get<Map<String, dynamic>>(
        '/recurring-tasks/analytics',
        queryParameters: {
          'days': days,
          if (projectId != null) 'projectId': projectId,
        },
        options: _api.withOrgHeader(organizationId),
      );
      return RecurringAnalytics.fromJson(response.data ?? const {});
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<List<RecurringTemplate>> fetchTemplates({
    required String organizationId,
    String? projectId,
  }) async {
    try {
      final response = await _api.dio.get<List<dynamic>>(
        '/recurring-tasks',
        queryParameters: projectId != null ? {'projectId': projectId} : null,
        options: _api.withOrgHeader(organizationId),
      );
      return (response.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(RecurringTemplate.fromJson)
          .toList();
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<List<Task>> fetchBoardTasks({
    required String organizationId,
    required String projectId,
    List<String> statusIds = const [],
    bool sync = false,
    bool calendarOnly = true,
  }) async {
    try {
      final response = await _api.dio.get<Map<String, dynamic>>(
        '/recurring-tasks/board',
        queryParameters: {
          'projectId': projectId,
          if (statusIds.isNotEmpty) 'statusIds': statusIds.join(','),
          'sync': sync ? 'true' : 'false',
          'calendarOnly': calendarOnly ? 'true' : 'false',
        },
        options: _api.withOrgHeader(organizationId),
      );
      final raw = response.data?['tasks'] as List<dynamic>? ?? const [];
      return raw.whereType<Map<String, dynamic>>().map(Task.fromJson).toList();
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> syncBoard({
    required String organizationId,
    required String projectId,
  }) async {
    try {
      await _api.dio.post<void>(
        '/recurring-tasks/sync',
        queryParameters: {'projectId': projectId},
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  /// Creates a new recurring series by creating a task with a recurrence
  /// payload (backend attaches the recurring template).
  Future<void> createRecurringSeries({
    required String organizationId,
    required String projectId,
    required String title,
    required String startDueDate,
    required Map<String, dynamic> recurrence,
    String? statusId,
    String priority = 'MEDIUM',
    String? description,
    List<String> assigneeIds = const [],
    List<Map<String, dynamic>> subtasks = const [],
  }) async {
    try {
      await _api.dio.post<Map<String, dynamic>>(
        '/tasks',
        data: {
          'projectId': projectId,
          'organizationId': organizationId,
          'title': title.trim(),
          'priority': priority.toUpperCase(),
          'dueDate': startDueDate,
          if (statusId != null && statusId.isNotEmpty) 'statusId': statusId,
          if (description != null && description.trim().isNotEmpty)
            'description': description.trim(),
          if (assigneeIds.isNotEmpty) 'assigneeIds': assigneeIds,
          if (subtasks.isNotEmpty) 'subtasks': subtasks,
          'recurrence': recurrence,
        },
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> updateTemplate({
    required String templateId,
    required String organizationId,
    String? title,
    String? description,
    String? priority,
    List<String>? assigneeIds,
    Map<String, dynamic>? recurrence,
    List<Map<String, dynamic>>? subtasks,
  }) async {
    try {
      await _api.dio.patch<Map<String, dynamic>>(
        '/recurring-tasks/$templateId',
        data: {
          if (title != null) 'title': title.trim(),
          if (description != null) 'description': description,
          if (priority != null) 'priority': priority,
          if (assigneeIds != null) 'assigneeIds': assigneeIds,
          if (recurrence != null) 'recurrence': recurrence,
          if (subtasks != null) 'subtasks': subtasks,
        },
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> duplicateTemplate({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.post<Map<String, dynamic>>(
        '/recurring-tasks/$templateId/duplicate',
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> archiveTemplate({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.post<Map<String, dynamic>>(
        '/recurring-tasks/$templateId/archive',
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> deleteSeries({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.delete<Map<String, dynamic>>(
        '/recurring-tasks/$templateId',
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  /// Deletes one planner run (task + occurrence) so board sync cannot recreate it.
  ///
  /// Prefers `DELETE /recurring-tasks/tasks/:id`. If the VPS is still on an older
  /// build (404), falls back to marking the occurrence COMPLETED via a DONE
  /// status patch, then deleting the task — which existing VPS code already
  /// supports and which stops rematerialization.
  Future<void> deleteRun({
    required String taskId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.delete<Map<String, dynamic>>(
        '/recurring-tasks/tasks/$taskId',
        options: _api.withOrgHeader(organizationId),
      );
      return;
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status != 404) {
        throw ApiException.fromDio(error);
      }
    }

    await _deleteRunLegacyFallback(
      taskId: taskId,
      organizationId: organizationId,
    );
  }

  Future<void> _deleteRunLegacyFallback({
    required String taskId,
    required String organizationId,
  }) async {
    try {
      final taskRes = await _api.dio.get<Map<String, dynamic>>(
        '/tasks/$taskId',
        options: _api.withOrgHeader(organizationId),
      );
      final task = taskRes.data ?? const <String, dynamic>{};
      final projectId = (task['projectId'] ?? task['project_id'])?.toString();
      if (projectId == null || projectId.isEmpty) {
        throw const ApiException(
            message: 'Could not resolve project for this run.');
      }

      final workflowsRes = await _api.dio.get<List<dynamic>>(
        '/workflows/project/$projectId',
        options: _api.withOrgHeader(organizationId),
      );
      final workflows = workflowsRes.data ?? const [];
      String? doneStatusId;
      for (final raw in workflows) {
        if (raw is! Map<String, dynamic>) continue;
        final workflowId = (raw['id'] ?? '').toString();
        if (workflowId.isEmpty) continue;
        final statusesRes = await _api.dio.get<List<dynamic>>(
          '/workflows/$workflowId/statuses',
          options: _api.withOrgHeader(organizationId),
        );
        for (final s in statusesRes.data ?? const []) {
          if (s is! Map<String, dynamic>) continue;
          final type = (s['type'] ?? '').toString().toUpperCase();
          if (type == 'DONE') {
            doneStatusId = (s['id'] ?? '').toString();
            break;
          }
        }
        if (doneStatusId != null && doneStatusId.isNotEmpty) break;
      }

      if (doneStatusId != null && doneStatusId.isNotEmpty) {
        await _api.dio.patch<Map<String, dynamic>>(
          '/tasks/$taskId',
          data: {'statusId': doneStatusId},
          options: _api.withOrgHeader(organizationId),
        );
      }

      try {
        await _api.dio.delete<void>(
          '/tasks/$taskId',
          options: _api.withOrgHeader(organizationId),
        );
      } on DioException catch (error) {
        // Older VPS: admin can mark done (stops rematerialize) but not delete task.
        if (error.response?.statusCode == 403 &&
            doneStatusId != null &&
            doneStatusId.isNotEmpty) {
          return;
        }
        rethrow;
      }
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  /// Moves one run's due date forward by [days], updating the task AND its
  /// linked occurrence record together so the series card, Calendar and
  /// Planner run list all agree on where the run is afterward.
  Future<void> snoozeOccurrence({
    required String taskId,
    required String organizationId,
    int days = 1,
  }) async {
    try {
      await _api.dio.post<Map<String, dynamic>>(
        '/recurring-tasks/tasks/$taskId/snooze',
        data: {'days': days},
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> pauseTemplate({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.post<void>(
        '/recurring-tasks/$templateId/pause',
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<void> resumeTemplate({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      await _api.dio.post<void>(
        '/recurring-tasks/$templateId/resume',
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  /// Completes a recurring occurrence via the series-aware endpoint.
  /// [action] is one of ONLY_THIS, THIS_AND_PREVIOUS_PENDING, STOP_SERIES_PERMANENTLY.
  Future<void> completeRecurringTask({
    required String taskId,
    required String organizationId,
    String action = 'ONLY_THIS',
    String? doneStatusId,
  }) async {
    try {
      await _api.dio.post<void>(
        '/recurring-tasks/tasks/$taskId/complete',
        data: {
          'action': action,
          if (doneStatusId != null) 'doneStatusId': doneStatusId,
        },
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  /// Skips the next pending occurrence for a series (owner/admin only).
  Future<void> skipNextOccurrence({
    required String templateId,
    required String organizationId,
    int steps = 1,
  }) async {
    try {
      await _api.dio.post<void>(
        '/recurring-tasks/$templateId/skip-next',
        data: {'steps': steps},
        options: _api.withOrgHeader(organizationId),
      );
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<List<RecurringOccurrence>> fetchTemplateHistory({
    required String templateId,
    required String organizationId,
  }) async {
    try {
      final response = await _api.dio.get<List<dynamic>>(
        '/recurring-tasks/$templateId/history',
        options: _api.withOrgHeader(organizationId),
      );
      return (response.data ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(RecurringOccurrence.fromJson)
          .toList();
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }
}
