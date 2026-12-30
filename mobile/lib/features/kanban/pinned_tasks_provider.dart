import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/messaging/app_messenger.dart';
import '../../data/models/pinned_task.dart';
import '../../data/repositories/pinned_tasks_repository.dart';
import '../auth/session_controller.dart';

/// The current user's private pins for a project, in order.
final pinnedTasksProvider =
    AsyncNotifierProvider.family<PinnedTasksNotifier, List<PinnedTask>, String>(
        PinnedTasksNotifier.new);

/// Changes show at once, and the saved pins are loaded again if saving fails.
class PinnedTasksNotifier
    extends FamilyAsyncNotifier<List<PinnedTask>, String> {
  late String _orgId;

  PinnedTasksRepository get _repository =>
      ref.read(pinnedTasksRepositoryProvider);

  List<PinnedTask> get _pins => state.valueOrNull ?? const [];

  List<String> get order => [for (final pin in _pins) pin.taskId];

  @override
  Future<List<PinnedTask>> build(String projectId) async {
    final (orgId, userId) = ref.watch(
      sessionControllerProvider.select((s) => (s.orgId, s.user?.id)),
    );
    _orgId = orgId ?? '';
    if (_orgId.isEmpty || userId == null) return const [];
    return ref.watch(pinnedTasksRepositoryProvider).fetch(_orgId, projectId);
  }

  Future<void> _apply(
    List<PinnedTask> pins,
    Future<void> Function() save,
  ) async {
    state = AsyncData(pins);
    try {
      await save();
    } catch (error) {
      showAppMessage(userFacingError(error), isError: true);
      ref.invalidateSelf();
    }
  }

  Future<void> pin(String taskId) {
    if (order.contains(taskId)) return Future.value();
    return _apply(
      [..._pins, PinnedTask(taskId: taskId)],
      () => _repository.pin(_orgId, taskId),
    );
  }

  Future<void> unpin(String taskId) => _apply(
        _pins.where((pin) => pin.taskId != taskId).toList(),
        () => _repository.unpin(_orgId, taskId),
      );

  /// Undoes an unpin: same note, colour and place in the row.
  Future<void> restore(PinnedTask pin, List<String> order) => _apply(
        _sorted(
          [..._pins.where((p) => p.taskId != pin.taskId), pin],
          order,
        ),
        () async {
          await _repository.pin(
            _orgId,
            pin.taskId,
            note: pin.note,
            color: pin.color,
          );
          await _repository.reorder(_orgId, arg, order);
        },
      );

  Future<void> edit(String taskId, {String? note, PinColor? color}) => _apply(
        [
          for (final pin in _pins)
            pin.taskId == taskId ? pin.copyWith(note: note, color: color) : pin,
        ],
        () => _repository.update(_orgId, taskId, note: note, color: color),
      );

  Future<void> reorder(List<String> taskIds) => _apply(
        _sorted(_pins, taskIds),
        () => _repository.reorder(_orgId, arg, taskIds),
      );

  /// Pins missing from [order] (on finished tasks) go last.
  List<PinnedTask> _sorted(List<PinnedTask> pins, List<String> order) {
    int rank(PinnedTask pin) {
      final index = order.indexOf(pin.taskId);
      return index < 0 ? order.length : index;
    }

    return [
      for (var i = 0; i <= order.length; i++)
        ...pins.where((pin) => rank(pin) == i),
    ];
  }
}
