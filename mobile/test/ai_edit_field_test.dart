import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mini_task_manager/core/api/api_exception.dart';
import 'package:mini_task_manager/core/utils/html_plain_text.dart';
import 'package:mini_task_manager/core/utils/subtask_default_due.dart';
import 'package:mini_task_manager/data/repositories/ai_repository.dart';
import 'package:mini_task_manager/features/kanban/ai_edit_field.dart';

class _FakeAiRepository implements AiRepository {
  _FakeAiRepository(this.reply);

  final Future<String> Function(String text, String instruction) reply;

  @override
  Future<String> editText({
    required String organizationId,
    required String text,
    required String instruction,
  }) =>
      reply(text, instruction);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<TextEditingController> _pump(
  WidgetTester tester,
  Future<String> Function(String, String) reply,
) async {
  final target = TextEditingController(text: '500 + 300');
  addTearDown(target.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        aiRepositoryProvider.overrideWithValue(_FakeAiRepository(reply)),
      ],
      child: MaterialApp(
        home: Scaffold(
          body: AiEditField(
            target: target,
            organizationId: 'org',
            onBusyChanged: (_) {},
          ),
        ),
      ),
    ),
  );
  await tester.enterText(find.byType(TextField), 'add it up');
  await tester.pump();
  await tester.tap(find.byTooltip('Apply AI edit'));
  await tester.pumpAndSettle();
  return target;
}

void main() {
  test('new subtasks are due today at 23:59', () {
    final due = defaultSubtaskDue(now: DateTime(2027, 1, 5, 0, 30));
    expect(due.dueDate, '2027-01-05');
    expect(due.dueTime, '23:59');
  });

  test('new subtasks in a recurring run are due on the run date', () {
    final due = defaultSubtaskDue(runDueDate: '2027-01-08');
    expect(due.dueDate, '2027-01-08');
    expect(due.dueTime, '23:59');
  });

  test('only real tags count as HTML', () {
    for (final html in [
      '<p>hi</p>',
      'a<br/>b',
      '<BR />',
      '<a href="https://x.y">z</a>',
      '<span style="color: red">x</span>',
    ]) {
      expect(containsHtmlTags(html), isTrue, reason: html);
    }
    for (final plain in [
      'Call John <john@example.com>',
      'a <b and c> d',
      '5 < 6 > 2',
      '<placeholder>',
    ]) {
      expect(containsHtmlTags(plain), isFalse, reason: plain);
    }
  });

  testWidgets('stops offering undo once the text is edited', (tester) async {
    final target = await _pump(tester, (text, _) async => '$text = 800');
    target.selection = const TextSelection.collapsed(offset: 0);
    await tester.pump();
    expect(find.text('Undo'), findsOneWidget);
    target.text = '${target.text} and more';
    await tester.pump();
    expect(find.text('Undo'), findsNothing);
    expect(target.text, '500 + 300 = 800 and more');
  });

  testWidgets('applies the AI edit and can undo it', (tester) async {
    final target = await _pump(tester, (text, _) async => '$text = 800');
    expect(target.text, '500 + 300 = 800');
    await tester.tap(find.text('Undo'));
    await tester.pump();
    expect(target.text, '500 + 300');
  });

  testWidgets('keeps the description when the AI edit fails', (tester) async {
    final target = await _pump(
      tester,
      (_, __) async => throw const ApiException(message: 'AI is busy'),
    );
    expect(target.text, '500 + 300');
    expect(find.text('AI is busy'), findsOneWidget);
  });
}
