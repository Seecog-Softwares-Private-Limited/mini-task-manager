import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mini_task_manager/core/utils/html_plain_text.dart';
import 'package:mini_task_manager/shared/widgets/description_content.dart';

void main() {
  test('editable text keeps lines and lists', () {
    const cases = {
      '<p>Rent : 1000</p><p>Power : 250</p>': 'Rent : 1000\nPower : 250',
      '<p>a<br>b</p><p>&nbsp;</p><p>c &amp; d</p>': 'a\nb\n\nc & d',
      '<p>a</p><p><br></p><p>b</p>': 'a\n\nb',
      '<h2>🏠 Bills</h2>\n<ul>\n<li>Rent</li>\n<li><strong>Power</strong> bill</li>\n</ul>':
          '🏠 Bills\n- Rent\n- Power bill',
      '<ol><li><p>one</p></li><li>two</li></ol>': '1. one\n2. two',
      '<p>5 &lt; 6 <em>so</em> yes</p>': '5 < 6 so yes',
      'plain\n\n  two <john@example.com>': 'plain\n\n  two <john@example.com>',
      'a &amp; b': 'a & b',
      '<p></p>': '',
    };
    cases.forEach((html, text) => expect(htmlToEditableText(html), text));
  });

  test('plain text becomes HTML and back without loss', () {
    const text = 'a < b & c\nकिराया 1000\n\nx > y';
    expect(htmlToEditableText(plainTextToHtml(text)), text);
  });

  test('suggestions get the text after "<"', () {
    expect(
      descriptionForSuggestions('<p>if x &lt; 5 then</p><p>a < b</p>'),
      'if x &lt; 5 then a &lt; b',
    );
    expect(descriptionForSuggestions(null), '');
  });

  testWidgets('shows formatting without raw tags', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: DescriptionContent(
              '<h2>Bills</h2><p>Pay <strong>rent</strong> at '
              '<a href="https://example.com">site</a><script>bad()</script></p>'
              '<ol><li>One</li><li>Two<ul><li>Inner</li></ul></li></ol>'
              '<table><tbody><tr><th>A</th><td>B</td></tr></tbody></table>'
              '<p><img src="javascript:x" alt="Bill"></p><blockquote>q</blockquote><hr>',
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    for (final text in [
      'Bills',
      'Pay rent at site',
      '1.',
      'One',
      '•',
      'Inner',
      'A',
      'B',
      '[Bill]',
      'q'
    ]) {
      expect(find.text(text), findsOneWidget, reason: text);
    }
    expect(find.textContaining('bad'), findsNothing);
  });
}
