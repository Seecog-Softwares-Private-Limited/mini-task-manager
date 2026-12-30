import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/messaging/app_messenger.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/icon_tones.dart';
import '../../core/utils/html_plain_text.dart';
import '../../data/repositories/ai_repository.dart';

/// Most earlier ideas the API accepts as "do not repeat".
const _maxExcluded = 40;

String _titleKey(String title) => title
    .toLowerCase()
    .replaceAll(RegExp(r'[^\p{L}\p{M}\p{N}]+', unicode: true), ' ')
    .trim();

/// Lightbulb button that opens a right-hand drawer of AI-suggested subtasks to
/// pick from. Mirrors web `SubtaskSuggestionsSheet`.
class SubtaskSuggestionsButton extends ConsumerStatefulWidget {
  const SubtaskSuggestionsButton({
    super.key,
    required this.organizationId,
    required this.taskTitle,
    required this.taskDescription,
    required this.existingTitles,
    required this.onAdd,
    this.note,
  });

  final String organizationId;
  final String taskTitle;
  final String taskDescription;
  final List<String> Function() existingTitles;
  final String? note;

  /// Saves the chosen subtasks. Returns why they could not be saved, or null.
  final Future<String?> Function(List<String> titles) onAdd;

  @override
  ConsumerState<SubtaskSuggestionsButton> createState() =>
      _SubtaskSuggestionsButtonState();
}

class _SubtaskSuggestionsButtonState
    extends ConsumerState<SubtaskSuggestionsButton> {
  _Suggestions? _suggestions;

  @override
  void dispose() {
    _suggestions?.dispose();
    super.dispose();
  }

  void _open() {
    // Reopening shows the same list, unless the task changed or there is
    // nothing left to pick.
    var model = _suggestions;
    if (model == null ||
        model.title != widget.taskTitle ||
        model.description != widget.taskDescription) {
      model?.dispose();
      model = _suggestions = _Suggestions(
        repository: ref.read(aiRepositoryProvider),
        organizationId: widget.organizationId,
        title: widget.taskTitle,
        description: widget.taskDescription,
        existingTitles: () => mounted ? widget.existingTitles() : const [],
      );
    }
    if (!model.loading && model.visible.isEmpty) model.load();
    final opened = model;
    showGeneralDialog<void>(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close suggestions',
      barrierColor: const Color(0x80020617),
      transitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (_, __, ___) => _SuggestionsDrawer(
        model: opened,
        note: widget.note,
        onAdd: widget.onAdd,
      ),
      transitionBuilder: (_, animation, __, child) => SlideTransition(
        position: Tween(begin: const Offset(1, 0), end: Offset.zero).animate(
          CurvedAnimation(parent: animation, curve: Curves.easeOutCubic),
        ),
        child: child,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ToneIconButton(
      Icons.lightbulb_outline_rounded,
      tone: IconTone.amber,
      tooltip: 'Suggest subtasks with AI',
      onPressed: _open,
    );
  }
}

/// Ideas for one version of a task, kept while the drawer is closed.
class _Suggestions extends ChangeNotifier {
  _Suggestions({
    required this.repository,
    required this.organizationId,
    required this.title,
    required this.description,
    required this.existingTitles,
  });

  final AiRepository repository;
  final String organizationId;
  final String title;
  final String description;
  final List<String> Function() existingTitles;

  List<String> _titles = const [];
  final Set<String> _selected = {};

  /// Everything offered so far, so "More ideas" does not repeat it.
  final List<String> _offered = [];
  bool loading = false;
  bool saving = false;
  String? error;
  bool _disposed = false;

  /// Saving puts the new subtasks on the checklist at once; keep showing them
  /// until it is done.
  List<String> get visible {
    if (saving) return _titles;
    final existing = existingTitles().map(_titleKey).toSet();
    return [
      for (final title in _titles)
        if (!existing.contains(_titleKey(title))) title,
    ];
  }

  List<String> get chosen => visible.where(_selected.contains).toList();

  bool isSelected(String title) => _selected.contains(title);

  void toggle(String title) {
    if (!_selected.remove(title)) _selected.add(title);
    notifyListeners();
  }

  void toggleAll() {
    final all = visible;
    final clear = chosen.length == all.length;
    _selected.clear();
    if (!clear) _selected.addAll(all);
    notifyListeners();
  }

  /// Keeps the ticked ideas and adds new ones. A failure brings back the list.
  Future<void> load() async {
    if (loading || saving) return;
    final previous = visible;
    final keep = chosen;
    loading = true;
    error = null;
    _titles = keep;
    notifyListeners();
    try {
      final result = await repository.suggestSubtasks(
        organizationId: organizationId,
        draftTitle: title,
        draftDescription: descriptionForSuggestions(description),
        draftSubtaskTitles: existingTitles(),
        excludeTitles:
            _offered.sublist(math.max(0, _offered.length - _maxExcluded)),
      );
      final taken = {...keep, ..._offered}.map(_titleKey).toSet();
      final fresh = result.where((t) => taken.add(_titleKey(t))).toList();
      _offered.addAll(fresh);
      _titles = [...keep, ...fresh];
    } catch (e) {
      _titles = previous;
      error = userFacingError(
        e,
        fallback: 'Could not suggest subtasks. Please try again.',
      );
    }
    loading = false;
    if (!_disposed) notifyListeners();
  }

  /// Returns how many were added, or 0 if they could not be saved.
  Future<int> add(Future<String?> Function(List<String>) onAdd) async {
    final titles = chosen;
    if (titles.isEmpty || saving) return 0;
    _titles = visible;
    saving = true;
    error = null;
    notifyListeners();
    final problem = await onAdd(titles);
    saving = false;
    error = problem;
    if (problem == null) {
      _titles = _titles.where((t) => !titles.contains(t)).toList();
      _selected.clear();
    }
    if (!_disposed) notifyListeners();
    return problem == null ? titles.length : 0;
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

class _SuggestionsDrawer extends StatelessWidget {
  const _SuggestionsDrawer({
    required this.model,
    required this.onAdd,
    this.note,
  });

  final _Suggestions model;
  final Future<String?> Function(List<String> titles) onAdd;
  final String? note;

  Future<void> _add(BuildContext context) async {
    final navigator = Navigator.of(context);
    final route = ModalRoute.of(context);
    final added = await model.add(onAdd);
    if (added == 0) return;
    if (route?.isCurrent ?? false) navigator.pop();
    showAppMessage(added == 1 ? '1 subtask added' : '$added subtasks added');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted =
        theme.textTheme.bodySmall?.copyWith(color: AppColors.textMuted);
    final width = math.min(MediaQuery.sizeOf(context).width * 0.9, 440.0);
    return ListenableBuilder(
      listenable: model,
      builder: (context, _) {
        final visible = model.visible;
        final chosen = model.chosen;
        return PopScope(
          canPop: !model.saving,
          child: Align(
            alignment: Alignment.centerRight,
            child: SizedBox(
              width: width,
              height: double.infinity,
              child: Material(
                color: theme.colorScheme.surface,
                elevation: 16,
                child: SafeArea(
                  left: false,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _header(context, muted),
                      Expanded(
                        child: ListView(
                          padding: const EdgeInsets.all(AppSpacing.md),
                          children: [
                            if (visible.isNotEmpty) ...[
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      'Pick the ones you want to add.',
                                      style: muted,
                                    ),
                                  ),
                                  TextButton(
                                    onPressed:
                                        model.saving ? null : model.toggleAll,
                                    child: Text(
                                      chosen.length == visible.length
                                          ? 'Clear all'
                                          : 'Select all',
                                    ),
                                  ),
                                ],
                              ),
                              for (final title in visible)
                                _SuggestionTile(
                                  title: title,
                                  checked: model.isSelected(title),
                                  onTap: model.saving
                                      ? null
                                      : () => model.toggle(title),
                                ),
                            ],
                            if (model.loading) ...[
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: AppSpacing.xs,
                                ),
                                child: Text(
                                  'Reading the task and planning the steps…',
                                  style: muted,
                                ),
                              ),
                              const LinearProgressIndicator(),
                              const SizedBox(height: AppSpacing.sm),
                              for (var i = 0; i < 4; i++)
                                Container(
                                  height: 48,
                                  margin: const EdgeInsets.only(bottom: 8),
                                  decoration: BoxDecoration(
                                    color: theme.colorScheme.onSurface
                                        .withValues(alpha: 0.06),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                            ] else if (model.error != null)
                              Container(
                                padding: const EdgeInsets.all(AppSpacing.sm),
                                decoration: BoxDecoration(
                                  color:
                                      AppColors.danger.withValues(alpha: 0.08),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color:
                                        AppColors.danger.withValues(alpha: 0.3),
                                  ),
                                ),
                                child: Text(
                                  model.error!,
                                  style: TextStyle(
                                    color: IconTone.rose.of(context),
                                  ),
                                ),
                              )
                            else if (visible.isEmpty)
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: AppSpacing.xl,
                                ),
                                child: Text(
                                  'No more subtasks to suggest. Adding detail to the description can help.',
                                  textAlign: TextAlign.center,
                                  style: muted,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const Divider(height: 1),
                      Padding(
                        padding: const EdgeInsets.all(AppSpacing.sm),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (note != null) ...[
                              Text(note!, style: muted),
                              const SizedBox(height: AppSpacing.xs),
                            ],
                            Row(
                              children: [
                                TextButton.icon(
                                  onPressed: model.loading || model.saving
                                      ? null
                                      : model.load,
                                  icon: const Icon(
                                    Icons.refresh_rounded,
                                    size: 18,
                                  ),
                                  label: Text(
                                    model.error == null
                                        ? 'More ideas'
                                        : 'Try again',
                                  ),
                                ),
                                const SizedBox(width: AppSpacing.xs),
                                Expanded(
                                  child: FilledButton(
                                    onPressed: chosen.isEmpty || model.saving
                                        ? null
                                        : () => _add(context),
                                    child: model.saving
                                        ? const SizedBox.square(
                                            dimension: 18,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                            ),
                                          )
                                        : Text(
                                            switch (chosen.length) {
                                              0 => 'Add subtasks',
                                              1 => 'Add 1 subtask',
                                              final n => 'Add $n subtasks',
                                            },
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _header(BuildContext context, TextStyle? muted) {
    final amber = IconTone.amber.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 4, 14),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            amber.withValues(alpha: 0.14),
            amber.withValues(alpha: 0.02),
          ],
        ),
        border: Border(
          bottom: BorderSide(
              color: Theme.of(context).dividerTheme.color ??
                  Theme.of(context).dividerColor),
        ),
      ),
      child: Row(
        children: [
          const ToneIconTile(
            Icons.lightbulb_outline_rounded,
            tone: IconTone.amber,
            size: 40,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Suggested subtasks',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(
                  'For “${model.title}”',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: muted,
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'Close',
            onPressed: model.saving ? null : () => Navigator.of(context).pop(),
            icon: const Icon(Icons.close_rounded),
          ),
        ],
      ),
    );
  }
}

class _SuggestionTile extends StatelessWidget {
  const _SuggestionTile({
    required this.title,
    required this.checked,
    required this.onTap,
  });

  final String title;
  final bool checked;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Material(
        color: checked ? primary.withValues(alpha: 0.08) : Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: checked
                ? primary.withValues(alpha: 0.5)
                : Theme.of(context).dividerTheme.color ??
                    Theme.of(context).dividerColor,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: CheckboxListTile(
          value: checked,
          onChanged: onTap == null ? null : (_) => onTap!(),
          controlAffinity: ListTileControlAffinity.leading,
          dense: true,
          contentPadding: const EdgeInsets.symmetric(horizontal: 4),
          title: Text(title, style: Theme.of(context).textTheme.bodyMedium),
        ),
      ),
    );
  }
}
