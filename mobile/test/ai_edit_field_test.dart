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
  bool? askedForHtml;

  @override
  Future<String> editText({
    required String organizationId,
    required String text,
    required String instruction,
    bool asHtml = false,
  }) {
    askedForHtml = asHtml;
    return reply(text, instruction);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Holds the description, like the task and subtask forms do.
class _Host extends StatefulWidget {
  const _Host();

  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  final fieldKey = GlobalKey<AiEditFieldState>();
  String text = '500 + 300';
  bool busy = false;
  bool failSave = false;

  void type(String value) => setState(() => text = value);

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Column(
          children: [
            FormatDescriptionButton(
              fieldKey: fieldKey,
              value: text,
              busy: busy,
            ),
            AiEditField(
              key: fieldKey,
              value: text,
              organizationId: 'org',
              onBusyChanged: (value) => setState(() => busy = value),
              onChanged: (value) async {
                if (failSave) return null;
                setState(() => text = value);
                return value;
              },
            ),
          ],
        ),
      );
}

late _FakeAiRepository _ai;

Future<_HostState> _pump(
  WidgetTester tester,
  Future<String> Function(String, String) reply, {
  bool failSave = false,
}) async {
  _ai = _FakeAiRepository(reply);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [aiRepositoryProvider.overrideWithValue(_ai)],
      child: const MaterialApp(home: _Host()),
    ),
  );
  final host = tester.state<_HostState>(find.byType(_Host))
    ..failSave = failSave;
  await tester.enterText(find.byType(TextField), 'add it up');
  await tester.pump();
  await tester.tap(find.byTooltip('Apply AI edit'));
  await tester.pumpAndSettle();
  return host;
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
    final host = await _pump(tester, (text, _) async => '$text = 800');
    expect(find.text('Undo'), findsOneWidget);
    host.type('${host.text} and more');
    await tester.pump();
    expect(find.text('Undo'), findsNothing);
    expect(host.text, '500 + 300 = 800 and more');
  });

  testWidgets('applies the AI edit and can undo it', (tester) async {
    final host = await _pump(tester, (text, _) async => '$text = 800');
    expect(host.text, '500 + 300 = 800');
    expect(_ai.askedForHtml, isFalse);
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(host.text, '500 + 300');
    expect(find.text('Undo'), findsNothing);
  });

  testWidgets('keeps the description when the AI edit fails', (tester) async {
    final host = await _pump(
      tester,
      (_, __) async => throw const ApiException(message: 'AI is busy'),
    );
    expect(host.text, '500 + 300');
    expect(find.text('AI is busy'), findsOneWidget);
  });

  testWidgets('offers no undo when the edit could not be saved',
      (tester) async {
    final host = await _pump(tester, (_, __) async => 'new', failSave: true);
    expect(host.text, '500 + 300');
    expect(find.text('Undo'), findsNothing);
  });

  testWidgets('the wand formats the whole description as HTML', (tester) async {
    final host =
        await _pump(tester, (_, __) async => '<p><strong>x</strong></p>');
    await tester.tap(find.byTooltip('Format description with AI'));
    await tester.pumpAndSettle();
    expect(_ai.askedForHtml, isTrue);
    expect(host.text, '<p><strong>x</strong></p>');
  });
}
