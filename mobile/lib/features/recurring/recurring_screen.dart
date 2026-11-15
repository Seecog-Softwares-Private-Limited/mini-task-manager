import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../data/models/task.dart';
import '../../data/models/workflow.dart';
import '../../shared/widgets/app_widgets.dart';
import '../kanban/kanban_providers.dart';
import '../projects/projects_providers.dart';
import '../auth/session_controller.dart';
import 'recurring_calendar_tab.dart';
import 'recurring_insights_tab.dart';
import 'recurring_providers.dart';
import 'recurring_series_tab.dart';

class RecurringScreen extends ConsumerStatefulWidget {
  const RecurringScreen({
    super.key,
    this.hideProjectDropdown = false,
  });

  /// When true, skips the in-screen project picker (parent already provides one).
  final bool hideProjectDropdown;

  @override
  ConsumerState<RecurringScreen> createState() => _RecurringScreenState();
}

class _RecurringScreenState extends ConsumerState<RecurringScreen>
    with SingleTickerProviderStateMixin {
  static const _tabCount = 3;

  late final TabController _tabController;

  @override
  void initState() {
    super.initState();
    final initial = ref.read(recurringTabIndexProvider).clamp(0, _tabCount - 1);
    _tabController = TabController(
      length: _tabCount,
      vsync: this,
      initialIndex: initial,
    );
    _tabController.addListener(_onTabControllerChanged);
  }

  void _onTabControllerChanged() {
    if (_tabController.indexIsChanging) return;
    final index = _tabController.index;
    if (ref.read(recurringTabIndexProvider) != index) {
      ref.read(recurringTabIndexProvider.notifier).state = index;
    }
  }

  @override
  void dispose() {
    _tabController
      ..removeListener(_onTabControllerChanged)
      ..dispose();
    super.dispose();
  }

  /// Earliest overdue run's due date, using the same "overdue" definition
  /// (status-based, not just date) as the Calendar tab itself.
  DateTime? _earliestOverdueDate(List<Task> tasks, Set<String> doneStatusIds) {
    final today = DateTime.now();
    final todayKey = DateTime(today.year, today.month, today.day);
    DateTime? earliest;
    for (final task in tasks) {
      if (task.statusId != null && doneStatusIds.contains(task.statusId)) {
        continue;
      }
      final due =
          task.dueDate == null ? null : DateTime.tryParse(task.dueDate!);
      if (due == null) continue;
      final dueKey = DateTime(due.year, due.month, due.day);
      if (!dueKey.isBefore(todayKey)) continue;
      if (earliest == null || dueKey.isBefore(earliest)) earliest = dueKey;
    }
    return earliest;
  }

  void _openTriage(String? projectId) {
    final tasks =
        ref.read(recurringBoardTasksProvider).valueOrNull ?? const <Task>[];
    final statuses = projectId == null
        ? const <WorkflowStatus>[]
        : ref.read(projectWorkflowStatusesProvider(projectId)).valueOrNull ??
            const <WorkflowStatus>[];
    final doneStatusIds = statuses
        .where((s) => s.type.toUpperCase() == 'DONE')
        .map((s) => s.id)
        .toSet();
    final earliest = _earliestOverdueDate(tasks, doneStatusIds);
    if (earliest != null) {
      ref.read(recurringJumpToDateProvider.notifier).state = earliest;
    }
    if (_tabController.index != 0) _tabController.animateTo(0);
  }

  Future<void> _pickMonth(BuildContext context) async {
    final focused = ref.read(recurringFocusedWeekProvider);
    final picked = await showDatePicker(
      context: context,
      initialDate: focused,
      firstDate: DateTime(2020, 1, 1),
      lastDate: DateTime(2035, 12, 31),
    );
    if (picked == null) return;
    ref.read(recurringJumpToDateProvider.notifier).state = picked;
    if (_tabController.index != 0) _tabController.animateTo(0);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(recurringTabIndexProvider, (prev, next) {
      final index = next.clamp(0, _tabCount - 1);
      if (_tabController.index != index) {
        _tabController.animateTo(index);
      }
    });

    final session = ref.watch(sessionControllerProvider);
    final projectsAsync = ref.watch(projectsProvider);
    final selectedProjectId = ref.watch(recurringSelectedProjectIdProvider);
    final summaryAsync = ref.watch(recurringSummaryProvider);
    final focusedWeek = ref.watch(recurringFocusedWeekProvider);

    if (session.status == SessionStatus.loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final projects = (projectsAsync.valueOrNull ?? const [])
        .where((p) => !p.isArchived)
        .toList();
    final projectsLoading =
        projectsAsync.isLoading && projectsAsync.valueOrNull == null;
    final noProjects = !projectsLoading && projects.isEmpty;

    if (noProjects) {
      return const Padding(
        padding: EdgeInsets.all(AppSpacing.lg),
        child: EmptyState(
          title: 'No projects yet',
          message:
              'Create a project first, then add recurring planners for it here.',
          icon: Icons.folder_off_outlined,
        ),
      );
    }

    return NotificationListener<ScrollNotification>(
      onNotification: (notification) {
        final fabHidden = ref.read(recurringFabHiddenProvider.notifier);
        if (notification is UserScrollNotification) {
          if (notification.direction == ScrollDirection.reverse) {
            if (!ref.read(recurringFabHiddenProvider)) {
              fabHidden.state = true;
            }
          } else if (notification.direction == ScrollDirection.forward) {
            if (ref.read(recurringFabHiddenProvider)) {
              fabHidden.state = false;
            }
          }
        }
        return false;
      },
      child: Column(
        children: [
          if (!widget.hideProjectDropdown)
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.md,
                AppSpacing.sm,
                AppSpacing.md,
                0,
              ),
              child: projectsLoading
                  ? const LinearProgressIndicator()
                  : selectedProjectId == null
                      ? const LinearProgressIndicator()
                      : DropdownButtonFormField<String>(
                          initialValue: selectedProjectId,
                          decoration:
                              const InputDecoration(labelText: 'Project'),
                          items: [
                            for (final project in projects)
                              DropdownMenuItem(
                                value: project.id,
                                child: Text(project.name),
                              ),
                          ],
                          onChanged: (value) {
                            ref
                                .read(recurringProjectIdProvider.notifier)
                                .state = value;
                            ref.invalidate(recurringSummaryProvider);
                            ref.invalidate(recurringTemplatesProvider);
                            ref.invalidate(recurringBoardTasksProvider);
                          },
                        ),
            ),
          summaryAsync.maybeWhen(
            data: (summary) {
              return Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.md,
                  AppSpacing.sm,
                  AppSpacing.md,
                  AppSpacing.sm,
                ),
                // IntrinsicHeight resolves a bounded height for the Row first,
                // so CrossAxisAlignment.stretch has something finite to stretch
                // to (as a direct Column child it would otherwise get an
                // unbounded height and crash with "forces an infinite height").
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        flex: 2,
                        child: _TriageCard(
                          overdue: summary.overdue,
                          onTap: summary.overdue > 0
                              ? () => _openTriage(selectedProjectId)
                              : null,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(child: _PausedCard(paused: summary.paused)),
                    ],
                  ),
                ),
              );
            },
            orElse: () => const SizedBox(height: AppSpacing.sm),
          ),
          _RecurringSubTabSelector(
            controller: _tabController,
            monthLabel: DateFormat('MMMM yyyy').format(focusedWeek),
            onMonthTap: () => _pickMonth(context),
          ),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: const [
                RecurringCalendarTab(),
                RecurringSeriesTab(),
                RecurringInsightsTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Prominent, tappable overdue count — the entry point into triage. The full
/// swipe-to-finish/skip/move interaction is a follow-up; for now this jumps
/// to and opens the nearest overdue day's existing run sheet.
class _TriageCard extends StatelessWidget {
  const _TriageCard({required this.overdue, required this.onTap});

  final int overdue;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final active = overdue > 0;
    return Material(
      color: active ? AppColors.warningSoft : AppColors.background,
      borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.sm),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: active
                      ? AppColors.warning.withValues(alpha: 0.18)
                      : AppColors.border,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  Icons.filter_list_rounded,
                  size: 18,
                  color: active ? AppColors.warning : AppColors.textMuted,
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Triage $overdue overdue',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    if (active) ...[
                      const SizedBox(height: 1),
                      const Text(
                        'Tap to review',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (active)
                const Icon(Icons.chevron_right_rounded,
                    size: 20, color: AppColors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

class _PausedCard extends StatelessWidget {
  const _PausedCard({required this.paused});

  final int paused;

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      padding: const EdgeInsets.all(AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '$paused',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 20,
              color: AppColors.textPrimary,
            ),
          ),
          const Text(
            'Paused',
            style: TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }
}

/// Replaces the classic Material [TabBar] with an inline "‹ Month Year ›"
/// label (tap to jump to a distant date) + a pill-style Calendar/Series/
/// Insights switcher, matching the reference design.
class _RecurringSubTabSelector extends StatelessWidget {
  const _RecurringSubTabSelector({
    required this.controller,
    required this.monthLabel,
    required this.onMonthTap,
  });

  final TabController controller;
  final String monthLabel;
  final VoidCallback onMonthTap;

  static const _labels = ['Calendar', 'Series', 'Insights'];

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        0,
        AppSpacing.md,
        AppSpacing.sm,
      ),
      child: Row(
        children: [
          Flexible(
            child: InkWell(
              onTap: onMonthTap,
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(
                      child: Text(
                        monthLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                          color: AppColors.textPrimary,
                        ),
                      ),
                    ),
                    const Icon(Icons.expand_more_rounded,
                        size: 18, color: AppColors.textMuted),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: AppColors.background,
              borderRadius: BorderRadius.circular(999),
            ),
            child: AnimatedBuilder(
              animation: controller,
              builder: (context, _) {
                return Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (var i = 0; i < _labels.length; i++)
                      _SubTabSegment(
                        label: _labels[i],
                        selected: controller.index == i,
                        onTap: () => controller.animateTo(i),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _SubTabSegment extends StatelessWidget {
  const _SubTabSegment({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? AppColors.surface : Colors.transparent,
      borderRadius: BorderRadius.circular(999),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              color: selected ? AppColors.textPrimary : AppColors.textMuted,
            ),
          ),
        ),
      ),
    );
  }
}
