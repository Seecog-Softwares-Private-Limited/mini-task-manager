import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mini_task_manager/core/api/api_exception.dart';
import 'package:mini_task_manager/core/preferences/app_preferences.dart';
import 'package:mini_task_manager/data/models/login_response.dart';
import 'package:mini_task_manager/data/models/pinned_task.dart';
import 'package:mini_task_manager/data/models/task.dart';
import 'package:mini_task_manager/data/repositories/pinned_tasks_repository.dart';
import 'package:mini_task_manager/features/auth/session_controller.dart';
import 'package:mini_task_manager/features/kanban/pinned_notes.dart';
import 'package:mini_task_manager/features/kanban/pinned_tasks_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakePins implements PinnedTasksRepository {
  List<PinnedTask> saved = const [
    PinnedTask(taskId: 'a', note: 'first', color: PinColor.pink),
    PinnedTask(taskId: 'b'),
  ];
  final calls = <String>[];
  bool fail = false;

  Future<void> _call(String call) async {
    calls.add(call);
    if (fail) throw const ApiException(message: 'You can pin up to 6 tasks');
  }

  @override
  Future<List<PinnedTask>> fetch(String org, String project) async => saved;

  @override
  Future<void> pin(String org, String id, {String? note, PinColor? color}) =>
      _call('pin $id $note ${color?.name}');

  @override
  Future<void> update(String org, String id, {String? note, PinColor? color}) =>
      _call('update $id $note ${color?.name}');

  @override
  Future<void> unpin(String org, String id) => _call('unpin $id');

  @override
  Future<void> reorder(String org, String project, List<String> ids) =>
      _call('reorder ${ids.join(',')}');
}

class _Session extends SessionController {
  @override
  SessionState build() => SessionState(
        status: SessionStatus.authenticated,
        orgId: 'org',
        user: const AuthUser(id: 'u', email: 'a@example.com', fullName: 'A'),
      );
}

void main() {
  test('unpin can be undone; a refused pin goes away again', () async {
    final pins = _FakePins();
    final container = ProviderContainer(
      overrides: [
        pinnedTasksRepositoryProvider.overrideWithValue(pins),
        sessionControllerProvider.overrideWith(_Session.new),
      ],
    );
    addTearDown(container.dispose);
    final provider = pinnedTasksProvider('p');
    container.listen(provider, (_, __) {});
    final first = (await container.read(provider.future)).first;
    final notifier = container.read(provider.notifier);

    final order = notifier.order;
    await notifier.unpin('a');
    expect(notifier.order, ['b']);
    await notifier.restore(first, order);
    expect(notifier.order, ['a', 'b']);
    expect(container.read(provider).value!.first.note, 'first');
    expect(pins.calls, ['unpin a', 'pin a first pink', 'reorder a,b']);

    await notifier.reorder(['b', 'a']);
    expect(notifier.order, ['b', 'a']);

    pins.fail = true;
    await notifier.pin('c');
    await container.read(provider.future);
    expect(notifier.order, ['a', 'b']);
  });

  for (final width in [320.0, 390.0]) {
    testWidgets('notes fit and can be edited at $width wide', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = Size(width, 700);
      addTearDown(tester.view.reset);
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final events = <String>[];
      final task = Task.fromJson(const {
        'id': 'a',
        'projectId': 'p',
        'title': 'Open the biryani shop on Zomato before the new year',
        'priority': 'HIGH',
        'dueDate': '2026-01-01',
      });
      await tester.pumpWidget(
        ProviderScope(
          overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
          child: MaterialApp(
            home: Scaffold(
              body: MediaQuery.withClampedTextScaling(
                minScaleFactor: 1.4,
                child: PinnedNotes(
                  notes: [
                    (
                      pin: const PinnedTask(
                          taskId: 'a',
                          note:
                              'call them and ask about the licence and the fees'),
                      task: task
                    ),
                  ],
                  compact: false,
                  filterOn: false,
                  onFilterChanged: (on) => events.add('filter $on'),
                  canMarkDone: (_) => true,
                  onOpen: (_) => events.add('open'),
                  onUnpin: (_) => events.add('unpin'),
                  onMarkDone: (_) => events.add('done'),
                  onUpdate: (id, {note, color}) =>
                      events.add('$id $note ${color?.name}'),
                  onReorder: (_) {},
                ),
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      await tester.tap(find.text(task.title));
      await tester.tap(find.text('Done'));
      await tester.tap(find.bySemanticsLabel(RegExp('^Unpin')));
      await tester.tap(find.byTooltip('Show only pinned tasks'));
      expect(events, ['open', 'done', 'unpin', 'filter true']);

      await tester.tap(find.textContaining('call them'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'new note');
      await tester.tap(find.bySemanticsLabel('Make note blue'));
      await tester.pump();
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      expect(events.last, 'a new note blue');

      await tester.tap(find.byTooltip('Collapse notes'));
      await tester.pumpAndSettle();
      expect(find.text('Done'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
}
