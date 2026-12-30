import 'dart:convert';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:html/dom.dart' as dom;
import 'package:html/parser.dart' as html_parser;
import 'package:url_launcher/url_launcher.dart';

import '../../core/utils/html_plain_text.dart';

/// Shows a task or subtask description with its formatting. Descriptions
/// written on web or formatted by AI are HTML; others are plain text.
class DescriptionContent extends StatefulWidget {
  const DescriptionContent(this.value, {super.key, this.style});

  final String value;
  final TextStyle? style;

  @override
  State<DescriptionContent> createState() => _DescriptionContentState();
}

class _DescriptionContentState extends State<DescriptionContent> {
  final _links = <TapGestureRecognizer>[];
  late List<dom.Node> _nodes = _parse();

  List<dom.Node> _parse() => html_parser.parseFragment(widget.value).nodes;

  @override
  void didUpdateWidget(covariant DescriptionContent oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value) _nodes = _parse();
  }

  @override
  void dispose() {
    _disposeLinks();
    super.dispose();
  }

  void _disposeLinks() {
    for (final link in _links) {
      link.dispose();
    }
    _links.clear();
  }

  @override
  Widget build(BuildContext context) {
    final style = widget.style ??
        Theme.of(context).textTheme.bodyMedium!.copyWith(height: 1.5);
    if (!containsHtmlTags(widget.value)) {
      return Text(htmlToEditableText(widget.value), style: style);
    }
    _disposeLinks();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: _blocks(_nodes, style),
    );
  }

  /// Text between block elements becomes one paragraph.
  List<Widget> _blocks(List<dom.Node> nodes, TextStyle style) {
    final widgets = <Widget>[];
    var inline = <dom.Node>[];

    void flush() {
      final run = inline;
      inline = [];
      if (run.every((n) => n is dom.Text && n.data.trim().isEmpty)) return;
      widgets.add(Text.rich(_spans(run, style)));
    }

    for (final node in nodes) {
      final tag = node is dom.Element ? node.localName : null;
      if (htmlBlockTags.contains(tag) || tag == 'img') {
        flush();
        widgets.add(_block(node as dom.Element, style));
      } else if (tag != 'script' && tag != 'style' && node is! dom.Comment) {
        inline.add(node);
      }
    }
    flush();
    return widgets;
  }

  Widget _column(List<dom.Node> nodes, TextStyle style) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: _blocks(nodes, style),
      );

  Widget _block(dom.Element element, TextStyle style) {
    final scheme = Theme.of(context).colorScheme;
    final size = style.fontSize ?? 14;
    switch (element.localName) {
      case 'h1' || 'h2' || 'h3' || 'h4' || 'h5' || 'h6':
        final level = int.parse(element.localName!.substring(1));
        final scale = level == 1 ? 1.35 : (level == 2 ? 1.22 : 1.1);
        return Padding(
          padding: const EdgeInsets.only(top: 10, bottom: 6),
          child: _column(
            element.nodes,
            style.copyWith(
              fontSize: size * scale,
              fontWeight: FontWeight.w700,
              height: 1.35,
            ),
          ),
        );
      case 'ul' || 'ol':
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: _list(element, style, scheme.primary),
        );
      case 'blockquote':
        return Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.only(left: 12),
          decoration: BoxDecoration(
            border: Border(
              left: BorderSide(
                color: scheme.primary.withValues(alpha: 0.4),
                width: 2,
              ),
            ),
          ),
          child: _column(
            element.nodes,
            style.copyWith(fontStyle: FontStyle.italic),
          ),
        );
      case 'pre':
        return Container(
          width: double.infinity,
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: scheme.onSurface.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            element.text,
            style: style.copyWith(fontFamily: 'monospace'),
          ),
        );
      case 'hr':
        return const Divider(height: 24);
      case 'img':
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: _image(element, style),
        );
      case 'tr':
        return Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final cell in element.children)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: _column(
                      cell.nodes,
                      cell.localName == 'th'
                          ? style.copyWith(fontWeight: FontWeight.w700)
                          : style,
                    ),
                  ),
                ),
            ],
          ),
        );
      case 'p'
          when element.text.trim().isEmpty &&
              element.children.every((e) => e.localName == 'br'):
        return SizedBox(height: size * 0.7);
      case 'p':
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: _column(element.nodes, style),
        );
      default:
        return _column(element.nodes, style);
    }
  }

  Widget _list(dom.Element list, TextStyle style, Color markerColor) {
    final ordered = list.localName == 'ol';
    final items = list.children;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < items.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 22),
                  child: Padding(
                    padding: const EdgeInsets.only(left: 4, right: 6),
                    child: Text(
                      ordered ? '${i + 1}.' : '•',
                      style: style.copyWith(
                        color: markerColor,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
                Expanded(child: _column(items[i].nodes, style)),
              ],
            ),
          ),
      ],
    );
  }

  TextSpan _spans(List<dom.Node> nodes, TextStyle style, [String? href]) {
    return TextSpan(
      style: style,
      children: [
        for (final node in nodes)
          if (node is dom.Text)
            TextSpan(
              text: node.data.replaceAll(RegExp(r'[ \t\r\n]+'), ' '),
              recognizer: href == null ? null : _link(href),
            )
          else if (node is dom.Element)
            _inline(node, style, href),
      ],
    );
  }

  InlineSpan _inline(dom.Element element, TextStyle style, String? href) {
    switch (element.localName) {
      case 'br':
        return const TextSpan(text: '\n');
      case 'script' || 'style':
        return const TextSpan();
      case 'img':
        return WidgetSpan(child: _image(element, style));
      case 'strong' || 'b':
        style = style.copyWith(fontWeight: FontWeight.w700);
      case 'em' || 'i':
        style = style.copyWith(fontStyle: FontStyle.italic);
      case 'u':
        style = style.copyWith(decoration: TextDecoration.underline);
      case 's' || 'strike' || 'del':
        style = style.copyWith(decoration: TextDecoration.lineThrough);
      case 'code':
        style = style.copyWith(fontFamily: 'monospace');
      case 'a':
        href = element.attributes['href'];
        style = style.copyWith(
          color: Theme.of(context).colorScheme.primary,
          decoration: TextDecoration.underline,
        );
    }
    final color = _readableColor(element.attributes['style']);
    if (color != null) style = style.copyWith(color: color);
    return _spans(element.nodes, style, href);
  }

  /// Text colour from the editor, unless it would vanish into the background.
  Color? _readableColor(String? css) {
    if (css == null) return null;
    final match = RegExp(
      r'(?:^|;)\s*color\s*:\s*(?:#([0-9a-f]{6})\b|rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\))',
      caseSensitive: false,
    ).firstMatch(css);
    if (match == null) return null;
    final hex = match.group(1);
    final color = hex != null
        ? Color(0xFF000000 | int.parse(hex, radix: 16))
        : Color.fromARGB(
            255,
            int.parse(match.group(2)!).clamp(0, 255),
            int.parse(match.group(3)!).clamp(0, 255),
            int.parse(match.group(4)!).clamp(0, 255),
          );
    final light = color.computeLuminance();
    final dark = Theme.of(context).brightness == Brightness.dark;
    return (dark ? light < 0.15 : light > 0.7) ? null : color;
  }

  TapGestureRecognizer? _link(String href) {
    final uri = Uri.tryParse(href.trim());
    if (uri == null ||
        !const {'http', 'https', 'mailto', 'tel'}.contains(uri.scheme)) {
      return null;
    }
    final recognizer = TapGestureRecognizer()
      ..onTap = () => launchUrl(uri, mode: LaunchMode.externalApplication);
    _links.add(recognizer);
    return recognizer;
  }

  Widget _image(dom.Element element, TextStyle style) {
    final src = element.attributes['src'] ?? '';
    Widget missing(BuildContext _, Object __, StackTrace? ___) => Text(
          '[${element.attributes['alt']?.trim().isNotEmpty == true ? element.attributes['alt'] : 'Image'}]',
          style: style.copyWith(fontStyle: FontStyle.italic),
        );
    Widget image = missing(context, '', null);
    if (src.startsWith('https://')) {
      image = Image.network(src, errorBuilder: missing);
    } else if (src.startsWith('data:image/') && src.contains(';base64,')) {
      try {
        image = Image.memory(
          base64Decode(src.substring(src.indexOf(',') + 1).trim()),
          errorBuilder: missing,
        );
      } on FormatException {
        // Shown as missing.
      }
    }
    return ClipRRect(borderRadius: BorderRadius.circular(8), child: image);
  }
}
