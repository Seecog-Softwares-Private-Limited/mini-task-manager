import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mini_task_manager/core/api/api_exception.dart';
import 'package:mini_task_manager/core/messaging/app_messenger.dart';
import 'package:mini_task_manager/data/repositories/ai_repository.dart';
import 'package:mini_task_manager/features/kanban/subtask_suggestions_drawer.dart';

class _FakeAi implements AiRepository {
  final replies = <Object>[];
  final excluded = <List<String>>[];

  @override
  Future<List<String>> suggestSubtasks({
    required String organizationId,
    String? taskId,
    String? draftTitle,
    String? draftDescription,
    List<String> draftSubtaskTitles = const [],
    List<String> excludeTitles = const [],
  }) async {
    excluded.add(excludeTitles);
    final reply = replies.removeAt(0);
    if (reply is List<String>) return reply;
    throw reply;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _FakeAi ai;
  late List<String> existing;
  late List<List<String>> added;
  String? saveProblem;

  Future<void> open(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Suggest subtasks with AI'));
    await tester.pumpAndSettle();
  }

  Future<void> pump(WidgetTester tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [aiRepositoryProvider.overrideWithValue(ai)],
        child: MaterialApp(
          scaffoldMessengerKey: rootScaffoldMessengerKey,
          home: Scaffold(
            body: SubtaskSuggestionsButton(
              organizationId: 'org',
              taskTitle: 'Biryani business',
              taskDescription: '',
              existingTitles: () => existing,
              onAdd: (titles) async {
                if (saveProblem != null) return saveProblem;
                added.add(titles);
                existing = [...titles, ...existing];
                return null;
              },
            ),
          ),
        ),
      ),
    );
    await open(tester);
  }

  setUp(() {
    ai = _FakeAi();
    existing = ['Find a shop'];
    added = [];
    saveProblem = null;
  });

  testWidgets('adds the ticked ideas and hides ones already there',
      (tester) async {
    ai.replies.add(['Buy rice', 'किराया देखो', 'find a SHOP!']);
    await pump(tester);
    expect(find.text('find a SHOP!'), findsNothing);
    await tester.tap(find.text('किराया देखो'));
    await tester.pump();
    await tester.tap(find.text('Add 1 subtask'));
    await tester.pumpAndSettle();
    expect(added, [
      ['किराया देखो'],
    ]);
    expect(find.text('Suggested subtasks'), findsNothing);
    expect(find.text('1 subtask added'), findsOneWidget);

    // Reopening shows what is left without asking AI again.
    await open(tester);
    expect(find.text('Buy rice'), findsOneWidget);
    expect(find.text('किराया देखो'), findsNothing);
    expect(ai.excluded, hasLength(1));
  });

  testWidgets('more ideas keeps ticked ones; a failure keeps the list',
      (tester) async {
    ai.replies.addAll([
      ['A1', 'B2'],
      const ApiException(message: 'AI is busy'),
      ['C3', 'B2'],
    ]);
    await pump(tester);
    await tester.tap(find.text('A1'));
    await tester.pump();
    await tester.tap(find.text('More ideas'));
    await tester.pumpAndSettle();
    expect(find.text('AI is busy'), findsOneWidget);
    expect(find.text('B2'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('A1'), findsOneWidget);
    expect(find.text('C3'), findsOneWidget);
    expect(find.text('B2'), findsNothing);
    expect(ai.excluded.last, ['A1', 'B2']);
  });

  testWidgets('keeps the choice when saving fails', (tester) async {
    ai.replies.add(['A1']);
    saveProblem = 'No connection';
    await pump(tester);
    await tester.tap(find.text('Select all'));
    await tester.pump();
    await tester.tap(find.text('Add 1 subtask'));
    await tester.pumpAndSettle();
    expect(find.text('No connection'), findsOneWidget);
    expect(find.text('Add 1 subtask'), findsOneWidget);
  });
}
