import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/icon_tones.dart';
import '../../core/utils/html_plain_text.dart';
import '../../data/repositories/ai_repository.dart';

const _formatPrompt =
    'Go through the description properly with proper understanding and then format the content properly in premium manner with emojis';

/// One-line prompt that rewrites a description with AI, with Undo.
/// Mirrors web `AiEditField`. Give it a key per item being edited.
class AiEditField extends ConsumerStatefulWidget {
  const AiEditField({
    super.key,
    required this.value,
    required this.onChanged,
    required this.organizationId,
    required this.onBusyChanged,
    this.prepare,
    this.enabled = true,
    this.appliedHint = 'Check it before you save.',
  });

  /// Description as it is now, including unsaved edits.
  final String value;

  /// Applies an edit and returns the description as it now stands, or null if
  /// it could not be applied (the owner reports why).
  final Future<String?> Function(String text) onChanged;

  /// Finishes any typing in progress first. Returns the text to work on, or
  /// null to stop.
  final Future<String?> Function()? prepare;
  final String organizationId;
  final ValueChanged<bool> onBusyChanged;
  final bool enabled;

  /// Shown beside Undo after an edit.
  final String appliedHint;

  @override
  ConsumerState<AiEditField> createState() => AiEditFieldState();
}

class AiEditFieldState extends ConsumerState<AiEditField> {
  final _instruction = TextEditingController();
  bool _busy = false;
  String? _previous;
  String? _applied;
  String? _error;

  @override
  void didUpdateWidget(covariant AiEditField oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Undo would also drop anything typed since the AI edit, so stop offering it.
    if (!_busy && _previous != null && widget.value != _applied) {
      _previous = null;
    }
  }

  @override
  void dispose() {
    _instruction.dispose();
    super.dispose();
  }

  void _setBusy(bool busy) {
    setState(() => _busy = busy);
    widget.onBusyChanged(busy);
  }

  /// Formats the whole description in one tap.
  Future<void> format() => _run(_formatPrompt, asHtml: true);

  Future<void> _apply() async {
    final instruction = _instruction.text.trim();
    if (instruction.isEmpty) return;
    if (await _run(instruction)) _instruction.clear();
  }

  Future<bool> _run(String instruction, {bool asHtml = false}) async {
    if (_busy || !widget.enabled) return false;
    FocusManager.instance.primaryFocus?.unfocus();
    _error = null;
    _setBusy(true);
    var done = false;
    try {
      final prepare = widget.prepare;
      final before = prepare == null ? widget.value : await prepare();
      if (!mounted) return false;
      if (before != null) {
        final edited = await ref.read(aiRepositoryProvider).editText(
              organizationId: widget.organizationId,
              text: before,
              instruction: instruction,
              asHtml: asHtml,
            );
        // The user may have closed this item while waiting.
        if (!mounted) return false;
        final applied = await widget.onChanged(edited);
        if (!mounted) return false;
        if (applied != null) {
          _applied = applied;
          _previous = before;
          done = true;
        }
      }
    } catch (error) {
      if (!mounted) return false;
      _error = userFacingError(
        error,
        fallback: 'AI edit failed. Please try again.',
      );
    }
    _setBusy(false);
    return done;
  }

  Future<void> _undo() async {
    final previous = _previous;
    if (previous == null) return;
    _setBusy(true);
    final restored = await widget.onChanged(previous);
    if (!mounted) return;
    if (restored != null) _previous = null;
    _setBusy(false);
  }

  @override
  Widget build(BuildContext context) {
    final small = Theme.of(context).textTheme.bodySmall;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _instruction,
          enabled: !_busy,
          maxLength: 1000,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _apply(),
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            hintText: 'Ask AI: format, add up the total…',
            counterText: '',
            prefixIcon: const Align(
              widthFactor: 1,
              heightFactor: 1,
              child: ToneIcon(
                Icons.auto_awesome,
                tone: IconTone.violet,
                size: 20,
              ),
            ),
            suffixIcon: _busy
                ? const Padding(
                    padding: EdgeInsets.all(14),
                    child: SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : IconButton(
                    tooltip: 'Apply AI edit',
                    icon: const Icon(Icons.arrow_upward_rounded),
                    onPressed:
                        widget.enabled && _instruction.text.trim().isNotEmpty
                            ? _apply
                            : null,
                  ),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.xs),
            child: Text(
              _error!,
              style: small?.copyWith(color: AppColors.danger),
            ),
          )
        else if (_previous != null && !_busy)
          Row(
            children: [
              Expanded(
                child: Text(
                  'Description updated. ${widget.appliedHint}',
                  style: small?.copyWith(color: AppColors.textMuted),
                ),
              ),
              TextButton(
                onPressed: widget.enabled ? _undo : null,
                child: const Text('Undo'),
              ),
            ],
          ),
      ],
    );
  }
}

/// Wand icon that formats the whole description in one tap.
class FormatDescriptionButton extends StatelessWidget {
  const FormatDescriptionButton({
    super.key,
    required this.fieldKey,
    required this.value,
    required this.busy,
    this.enabled = true,
  });

  /// The AI field that does the work and offers Undo.
  final GlobalKey<AiEditFieldState> fieldKey;
  final String value;
  final bool busy;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return ToneIconButton(
      Icons.auto_fix_high_rounded,
      tone: IconTone.violet,
      tooltip: 'Format description with AI',
      busy: busy,
      onPressed: enabled && htmlToEditableText(value).isNotEmpty
          ? () => fieldKey.currentState?.format()
          : null,
    );
  }
}
