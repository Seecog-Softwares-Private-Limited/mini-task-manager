import 'package:html/dom.dart' as dom;
import 'package:html/parser.dart' as html_parser;

final _knownHtmlTag = RegExp(
  r'</?(?:p|br|div|span|ul|ol|li|strong|b|em|i|u|s|strike|del|a|h[1-6]|'
  r'blockquote|pre|code|img|hr|sub|sup|table|thead|tbody|tr|td|th)'
  r'(?:\s+[a-z-]+\s*=[^>]*|\s*/?)>',
  caseSensitive: false,
);

/// True when [text] has real HTML tags. Text such as `<john@example.com>` or
/// `a <b and c> d` does not count.
bool containsHtmlTags(String text) => _knownHtmlTag.hasMatch(text);

/// Strip HTML tags and entities for list previews and plain-text display.
String stripHtmlToPlainText(String? html) {
  if (html == null || html.isEmpty) return '';

  var text = html;
  for (var i = 0; i < 3; i++) {
    text = _decodeHtmlEntities(text);
    text = _stripHtmlTags(text);
  }

  return text.replaceAll(RegExp(r'\s+'), ' ').trim();
}

String _decodeHtmlEntities(String text) {
  return text
      .replaceAll(RegExp(r'&nbsp;', caseSensitive: false), ' ')
      .replaceAll(RegExp(r'&amp;', caseSensitive: false), '&')
      .replaceAll(RegExp(r'&lt;', caseSensitive: false), '<')
      .replaceAll(RegExp(r'&gt;', caseSensitive: false), '>')
      .replaceAll(RegExp(r'&quot;', caseSensitive: false), '"')
      .replaceAll('&#39;', "'")
      .replaceAll(RegExp(r'&#x27;', caseSensitive: false), "'")
      .replaceAllMapped(RegExp(r'&#(\d+);'), (match) {
        final code = int.tryParse(match.group(1)!);
        return code != null ? String.fromCharCode(code) : match.group(0)!;
      })
      .replaceAllMapped(RegExp(r'&#x([0-9a-f]+);', caseSensitive: false), (match) {
        final code = int.tryParse(match.group(1)!, radix: 16);
        return code != null ? String.fromCharCode(code) : match.group(0)!;
      });
}

String _stripHtmlTags(String text) {
  return text
      .replaceAll(RegExp(r'<script[\s\S]*?>[\s\S]*?<\/script>', caseSensitive: false), ' ')
      .replaceAll(RegExp(r'<style[\s\S]*?>[\s\S]*?<\/style>', caseSensitive: false), ' ')
      .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'</p>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'</div>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'<[^>]+>'), ' ');
}


const htmlBlockTags = {
  'p', 'div', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table', 'thead',
  'tbody', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', //
};

final _htmlEntity = RegExp(r'&(?:[a-z]+|#\d+|#x[0-9a-f]+);', caseSensitive: false);

/// Text of a description for a plain text box, keeping its lines and lists.
String htmlToEditableText(String? value) {
  if (value == null) return '';
  if (!containsHtmlTags(value)) {
    return _htmlEntity.hasMatch(value)
        ? _decodeHtmlEntities(value).trim()
        : value.trim();
  }
  final out = StringBuffer();
  var atLineStart = true;

  void write(String text) {
    if (text.isEmpty) return;
    out.write(text);
    atLineStart = text.endsWith('\n');
  }

  void newLine() {
    if (!atLineStart) write('\n');
  }

  void walk(dom.Node node, {bool pre = false}) {
    if (node is dom.Text) {
      if (pre) return write(node.data);
      final text = node.data.replaceAll(RegExp(r'\s+'), ' ');
      return write(atLineStart ? text.trimLeft() : text);
    }
    if (node is! dom.Element) return;
    final tag = node.localName;
    if (tag == 'script' || tag == 'style') return;
    if (tag == 'br') return write('\n');
    final block = htmlBlockTags.contains(tag);
    if (block) newLine();
    if (tag == 'li') {
      final list = node.parent;
      final ordered = list?.localName == 'ol';
      write(ordered ? '${list!.children.indexOf(node) + 1}. ' : '- ');
      // Text in the item continues on the marker's line.
      atLineStart = true;
    }
    final before = out.length;
    for (final child in node.nodes) {
      walk(child, pre: pre || tag == 'pre');
    }
    if (!block) {
      if (tag == 'td' || tag == 'th') write(' ');
      return;
    }
    // An empty paragraph is a blank line; one holding only <br> already is.
    if (tag == 'p' && out.length == before) write('\n');
    newLine();
  }

  html_parser.parseFragment(value).nodes.forEach(walk);
  return out
      .toString()
      .replaceAll('\u00A0', ' ')
      .replaceAll(RegExp(r'[ \t]+\n'), '\n')
      .replaceAll(RegExp(r'\n{3,}'), '\n\n')
      .trim();
}

/// Plain text as simple HTML, one line per `<br>`.
String plainTextToHtml(String text) {
  final escaped = text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  return '<p>${escaped.replaceAll(RegExp(r'\r?\n'), '<br>')}</p>';
}

/// Description for the suggestions API, without its tags. "<" stays encoded
/// because the server strips tags once more before decoding, and would
/// otherwise drop the text after it. Mirrors web `descriptionForSuggestions`.
String descriptionForSuggestions(String? html) {
  if (html == null) return '';
  final text = html
      .replaceAll(RegExp(r'</?[a-z!][^>]*>', caseSensitive: false), ' ')
      .replaceAll('<', '&lt;')
      .replaceAll(RegExp(r'(?:\s|&nbsp;)+', caseSensitive: false), ' ')
      .trim();
  return text.length > 10000 ? text.substring(0, 10000) : text;
}
