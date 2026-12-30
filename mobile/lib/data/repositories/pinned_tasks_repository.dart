import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_exception.dart';
import '../models/pinned_task.dart';

/// The current user's private pins (`/pinned-tasks`).
class PinnedTasksRepository {
  PinnedTasksRepository({required ApiClient apiClient}) : _api = apiClient;

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() request) async {
    try {
      return await request();
    } on DioException catch (error) {
      throw ApiException.fromDio(error);
    }
  }

  Future<List<PinnedTask>> fetch(String organizationId, String projectId) =>
      _guard(() async {
        final response = await _api.dio.get<List<dynamic>>(
          '/pinned-tasks',
          queryParameters: {'projectId': projectId},
          options: _api.withOrgHeader(organizationId),
        );
        return (response.data ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PinnedTask.fromJson)
            .toList();
      });

  Future<void> pin(
    String organizationId,
    String taskId, {
    String? note,
    PinColor? color,
  }) =>
      _guard(() => _api.dio.post<dynamic>(
            '/pinned-tasks/$taskId',
            data: _body(note, color),
            options: _api.withOrgHeader(organizationId),
          ));

  Future<void> update(
    String organizationId,
    String taskId, {
    String? note,
    PinColor? color,
  }) =>
      _guard(() => _api.dio.patch<dynamic>(
            '/pinned-tasks/$taskId',
            data: _body(note, color),
            options: _api.withOrgHeader(organizationId),
          ));

  Future<void> unpin(String organizationId, String taskId) =>
      _guard(() => _api.dio.delete<dynamic>(
            '/pinned-tasks/$taskId',
            options: _api.withOrgHeader(organizationId),
          ));

  Future<void> reorder(
    String organizationId,
    String projectId,
    List<String> taskIds,
  ) =>
      _guard(() => _api.dio.put<dynamic>(
            '/pinned-tasks/order',
            data: {'projectId': projectId, 'taskIds': taskIds},
            options: _api.withOrgHeader(organizationId),
          ));

  Map<String, dynamic> _body(String? note, PinColor? color) => {
        if (note != null) 'note': note,
        if (color != null) 'color': color.name,
      };
}

final pinnedTasksRepositoryProvider = Provider<PinnedTasksRepository>((ref) {
  return PinnedTasksRepository(apiClient: ref.watch(apiClientProvider));
});
