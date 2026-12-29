import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../data/repositories/ai_repository.dart';

/// One-line prompt that rewrites the text in [target] with AI.
/// Mirrors web `AiEditField`. Nothing is saved until the user saves the form.
class AiEditField extends ConsumerStatefulWidget {
  const AiEditField({
    super.key,
    required this.target,
    required this.organizationId,
    required this.onBusyChanged,
    this.enabled = true,
  });

  final TextEditingController target;
  final String organizationId;
  final ValueChanged<bool> onBusyChanged;
  final bool enabled;

  @override
  ConsumerState<AiEditField> createState() => _AiEditFieldState();
}

class _AiEditFieldState extends ConsumerState<AiEditField> {
  final _instruction = TextEditingController();
  bool _busy = false;
  String? _previous;
  String? _applied;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.target.addListener(_onTargetChanged);
  }

  @override
  void didUpdateWidget(covariant AiEditField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.target == widget.target) return;
    oldWidget.target.removeListener(_onTargetChanged);
    widget.target.addListener(_onTargetChanged);
    _previous = null;
  }

  /// Undo would also drop anything typed since the AI edit, so stop offering it.
  void _onTargetChanged() {
    if (_previous == null || widget.target.text == _applied) return;
    setState(() => _previous = null);
  }

  void _undo() {
    final previous = _previous;
    if (previous == null) return;
    setState(() => _previous = null);
    widget.target.text = previous;
  }

  @override
  void dispose() {
    widget.target.removeListener(_onTargetChanged);
    _instruction.dispose();
    super.dispose();
  }

  void _setBusy(bool busy) {
    setState(() => _busy = busy);
    widget.onBusyChanged(busy);
  }

  Future<void> _apply() async {
    final instruction = _instruction.text.trim();
    if (instruction.isEmpty || _busy || !widget.enabled) return;
    FocusManager.instance.primaryFocus?.unfocus();
    final before = widget.target.text;
    _error = null;
    _setBusy(true);
    try {
      final edited = await ref.read(aiRepositoryProvider).editText(
            organizationId: widget.organizationId,
            text: before,
            instruction: instruction,
          );
      if (!mounted) return;
      widget.target.text = edited;
      _applied = edited;
      _previous = before;
      _instruction.clear();
    } catch (error) {
      if (!mounted) return;
      _error = userFacingError(
        error,
        fallback: 'AI edit failed. Please try again.',
      );
    }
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
          enabled: widget.enabled && !_busy,
          maxLength: 1000,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _apply(),
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            hintText: 'Ask AI: format, add up the total…',
            counterText: '',
            prefixIcon: const Icon(
              Icons.auto_awesome,
              color: AppColors.primary,
              size: 20,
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
                  'Description updated. Check it before you save.',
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
