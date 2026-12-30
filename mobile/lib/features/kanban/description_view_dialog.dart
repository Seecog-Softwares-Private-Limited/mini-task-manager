import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/icon_tones.dart';
import '../../core/utils/html_plain_text.dart';
import '../../shared/widgets/description_content.dart';

/// Eye icon that opens the full description, read-only, in a large popup.
/// Mirrors web `DescriptionViewDialog`.
class DescriptionViewButton extends StatelessWidget {
  const DescriptionViewButton({
    super.key,
    required this.kind,
    required this.title,
    required this.value,
  });

  /// "Task" or "Subtask".
  final String kind;
  final String title;

  /// Description as it is now, including unsaved edits.
  final String value;

  @override
  Widget build(BuildContext context) {
    final isEmpty = htmlToEditableText(value).isEmpty &&
        !value.toLowerCase().contains('<img');
    return ToneIconButton(
      Icons.visibility_outlined,
      tone: IconTone.sky,
      tooltip: 'View full description',
      onPressed: isEmpty
          ? null
          : () => showDialog<void>(
                context: context,
                barrierColor: const Color(0x99020617),
                builder: (_) => _DescriptionViewDialog(
                  kind: kind,
                  title: title,
                  value: value,
                ),
              ),
    );
  }
}

class _DescriptionViewDialog extends StatelessWidget {
  const _DescriptionViewDialog({
    required this.kind,
    required this.title,
    required this.value,
  });

  final String kind;
  final String title;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      clipBehavior: Clip.antiAlias,
      backgroundColor: theme.colorScheme.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 720,
          maxHeight: MediaQuery.sizeOf(context).height * 0.85,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(20, 18, 8, 18),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    AppColors.primary.withValues(alpha: 0.12),
                    AppColors.primary.withValues(alpha: 0.02),
                  ],
                ),
                border: Border(
                    bottom: BorderSide(
                        color: theme.dividerTheme.color ?? theme.dividerColor)),
              ),
              child: Row(
                children: [
                  const ToneIconTile(
                    Icons.description_outlined,
                    tone: IconTone.indigo,
                    size: 40,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '$kind description',
                          style: theme.textTheme.bodySmall
                              ?.copyWith(color: AppColors.textMuted),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          title.trim().isEmpty
                              ? 'Untitled ${kind.toLowerCase()}'
                              : title.trim(),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleMedium,
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close_rounded),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
            ),
            Flexible(
              child: Scrollbar(
                child: SingleChildScrollView(
                  primary: true,
                  padding: const EdgeInsets.all(20),
                  child: SelectionArea(
                    child: SizedBox(
                      width: double.infinity,
                      child: DescriptionContent(
                        value,
                        style: theme.textTheme.bodyLarge
                            ?.copyWith(fontSize: 15, height: 1.65),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Formatted description in a form. Tapping it opens the plain text box.
class FormattedDescriptionBox extends StatelessWidget {
  const FormattedDescriptionBox({
    super.key,
    required this.value,
    required this.onEdit,
  });

  final String value;
  final VoidCallback? onEdit;

  @override
  Widget build(BuildContext context) {
    final muted = AppColors.textMuted.withValues(alpha: 0.85);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onEdit,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: Theme.of(context).brightness == Brightness.dark
                  ? AppColors.darkBorder
                  : AppColors.border,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              DescriptionContent(value),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.edit_outlined, size: 14, color: muted),
                  const SizedBox(width: 4),
                  Text(
                    'Tap to edit',
                    style: Theme.of(context)
                        .textTheme
                        .labelSmall
                        ?.copyWith(color: muted),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class RichTextLossHint extends StatelessWidget {
  const RichTextLossHint({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Text(
        'Changing the text here removes bold, colours and headings.',
        style: Theme.of(context)
            .textTheme
            .bodySmall
            ?.copyWith(color: AppColors.textMuted),
      ),
    );
  }
}
