import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:table_calendar/table_calendar.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../data/models/login_response.dart';
import '../../data/models/recurring.dart';
import '../../data/models/subtask_completion_record.dart';
import '../../data/models/task.dart';
import '../../data/models/workflow.dart';
import '../../shared/widgets/app_widgets.dart';
import '../../shared/widgets/user_avatar.dart';
import '../auth/session_controller.dart';
import '../kanban/kanban_providers.dart';
import '../kanban/task_detail_sheet.dart';
import '../projects/projects_providers.dart';
import 'recurring_providers.dart';
import 'subtask_note_sheet.dart';

/// How far ahead we project upcoming (not-yet-materialized) recurring runs.
const int _projectionHorizonDays = 120;

/// Status of a recurring run (or an aggregate day) used to color the calendar.
enum _RunStatus { done, overdue, today, upcoming }

/// A future recurring run projected from a template's cadence. These are not
/// real tasks yet (no checklist), so they render as read-only "upcoming" rows.
class _ProjectedRun {
  const _ProjectedRun({
    required this.templateId,
    required this.title,
    required this.priority,
    required this.dueDate,
    required this.repeatType,
  });

  final String templateId;
  final String title;
  final String priority;
  final DateTime dueDate;
  final String repeatType;
}

Color _runColor(_RunStatus status) => switch (status) {
      _RunStatus.done => AppColors.success,
      _RunStatus.overdue => AppColors.danger,
      _RunStatus.today => AppColors.primary,
      _RunStatus.upcoming => AppColors.violet,
    };

/// Mirrors the kanban priority palette for the run-card accent stripe.
Color _priorityColor(String priority) => switch (priority.toUpperCase()) {
      'URGENT' || 'CRITICAL' => AppColors.danger,
      'HIGH' => AppColors.warning,
      'LOW' => AppColors.textMuted,
      _ => AppColors.sky,
    };

String _cadenceLabel(String repeatType) => switch (repeatType.toUpperCase()) {
      'DAILY' => 'Repeats daily',
      'WEEKLY' => 'Repeats weekly',
      'BIWEEKLY' => 'Repeats biweekly',
      'MONTHLY' => 'Repeats monthly',
      'YEARLY' => 'Repeats yearly',
      _ => 'Recurring',
    };

/// JS/backend day index: 0=Sun … 6=Sat. Dart weekday is 1=Mon … 7=Sun.
int _jsWeekday(DateTime d) => d.weekday % 7;

/// Advances a projected due date using template cadence (honors weeklyDays).
DateTime? _nextProjectedDue(DateTime from, RecurringTemplate tpl) {
  final repeat = tpl.repeatType.toUpperCase();
  final interval = (tpl.interval ?? 1).clamp(1, 999);
  if (repeat == 'WEEKLY') {
    final weeklyDays = tpl.weeklyDays;
    final startParsed = DateTime.tryParse(tpl.startDueDate ?? '');
    final start = startParsed == null
        ? DateTime(from.year, from.month, from.day)
        : DateTime(startParsed.year, startParsed.month, startParsed.day);
    for (var i = 1; i <= 400; i++) {
      final candidate = from.add(Duration(days: i));
      final day = _jsWeekday(candidate);
      if (weeklyDays.isNotEmpty && !weeklyDays.contains(day)) continue;
      if (weeklyDays.isEmpty && day != _jsWeekday(start)) continue;
      final weekDiff = candidate.difference(start).inDays ~/ 7;
      if (weekDiff < 0) continue;
      if (weekDiff % interval == 0) {
        return DateTime(candidate.year, candidate.month, candidate.day);
      }
    }
    return DateTime(from.year, from.month, from.day)
        .add(Duration(days: 7 * interval));
  }

  return switch (repeat) {
    'DAILY' => from.add(Duration(days: interval)),
    'BIWEEKLY' => from.add(const Duration(days: 14)),
    'MONTHLY' => DateTime(from.year, from.month + interval, from.day),
    'YEARLY' => DateTime(from.year + interval, from.month, from.day),
    _ => null,
  };
}

bool _isTaskDone(Task task, Set<String> doneStatusIds) =>
    task.statusId != null && doneStatusIds.contains(task.statusId);

/// Per-run status. When [statusesLoaded] is false we avoid claiming done/overdue.
_RunStatus _taskRunStatus(
  Task task,
  Set<String> doneStatusIds,
  DateTime today, {
  required bool statusesLoaded,
}) {
  if (statusesLoaded && _isTaskDone(task, doneStatusIds)) {
    return _RunStatus.done;
  }
  final parsed = task.dueDate == null ? null : DateTime.tryParse(task.dueDate!);
  if (parsed == null) return _RunStatus.upcoming;
  final dueDay = DateTime(parsed.year, parsed.month, parsed.day);
  if (dueDay.isAtSameMomentAs(today)) return _RunStatus.today;
  if (dueDay.isBefore(today)) {
    return statusesLoaded ? _RunStatus.overdue : _RunStatus.today;
  }
  return _RunStatus.upcoming;
}

/// Aggregate status for a calendar day given its real runs + any projected runs.
_RunStatus _dayRunStatus(
  List<Task> tasks,
  bool hasProjected,
  Set<String> doneStatusIds,
  DateTime today,
  DateTime dayKey, {
  required bool statusesLoaded,
}) {
  final allDone =
      tasks.isNotEmpty && tasks.every((t) => _isTaskDone(t, doneStatusIds));
  if (statusesLoaded && allDone && !hasProjected) return _RunStatus.done;
  if (dayKey.isAtSameMomentAs(today)) return _RunStatus.today;
  if (dayKey.isBefore(today)) {
    return statusesLoaded ? _RunStatus.overdue : _RunStatus.upcoming;
  }
  return _RunStatus.upcoming;
}

class RecurringCalendarTab extends ConsumerStatefulWidget {
  const RecurringCalendarTab({super.key});

  @override
  ConsumerState<RecurringCalendarTab> createState() =>
      _RecurringCalendarTabState();
}

class _RecurringCalendarTabState extends ConsumerState<RecurringCalendarTab> {
  DateTime _focusedDay = DateTime.now();
  DateTime? _selectedDay;

  @override
  void initState() {
    super.initState();
    _selectedDay = DateTime.now();
    _focusedDay = ref.read(recurringFocusedWeekProvider);
  }

  Future<void> _refreshBoard() async {
    final session = ref.read(sessionControllerProvider);
    final orgId = session.orgId;
    final projectId = ref.read(recurringSelectedProjectIdProvider);
    if (orgId == null || projectId == null) return;

    final repo = ref.read(recurringRepositoryProvider);
    await repo.syncBoard(organizationId: orgId, projectId: projectId);
    ref.invalidate(recurringBoardTasksProvider);
    ref.invalidate(recurringSummaryProvider);
    ref.invalidate(recurringTemplatesProvider);
    await ref.read(recurringBoardTasksProvider.future);
  }

  /// Opens the interactive day checklist for [day]: check off subtasks, mark
  /// runs done, snooze/skip, and complete the whole day.
  Future<void> _openDaySheet(
    BuildContext context,
    DateTime day,
    List<Task> dayTasks,
    List<_ProjectedRun> projected,
    String projectId,
    Set<String> doneStatusIds,
    bool statusesLoaded,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        return _DaySheet(
          day: day,
          initialTasks: dayTasks,
          projected: projected,
          projectId: projectId,
          doneStatusIds: doneStatusIds,
          statusesLoaded: statusesLoaded,
          onOpenDetails: (task) async {
            Navigator.of(sheetContext).pop();
            await _openTaskDetail(context, task, projectId);
          },
          onChanged: () {
            ref.invalidate(recurringBoardTasksProvider);
            ref.invalidate(recurringSummaryProvider);
          },
        );
      },
    );
  }

  Future<void> _openTaskDetail(
    BuildContext context,
    Task task,
    String projectId,
  ) async {
    List<WorkflowStatus> statuses = const [];
    try {
      statuses =
          await ref.read(projectWorkflowStatusesProvider(projectId).future);
    } catch (_) {
      statuses = const [];
    }
    if (!context.mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) {
        return TaskDetailSheet(
          task: task,
          statuses: statuses,
          projectId: projectId,
          mode: TaskDetailMode.runChecklist,
          onUpdated: () {
            ref.invalidate(recurringBoardTasksProvider);
            ref.invalidate(recurringSummaryProvider);
          },
          onDeleted: () {
            ref.invalidate(recurringBoardTasksProvider);
            ref.invalidate(recurringSummaryProvider);
          },
        );
      },
    );
  }

  static DateTime _dateOnly(DateTime value) =>
      DateTime(value.year, value.month, value.day);

  @override
  Widget build(BuildContext context) {
    final projectsAsync = ref.watch(projectsProvider);
    final projectId = ref.watch(recurringSelectedProjectIdProvider);
    final tasksAsync = ref.watch(recurringBoardTasksProvider);
    final tasks = tasksAsync.valueOrNull ?? const <Task>[];
    final loadingTasks = tasksAsync.isLoading && tasks.isEmpty;
    final taskError =
        tasksAsync.hasError && tasks.isEmpty ? tasksAsync.error : null;

    final projectsLoading =
        projectsAsync.isLoading && projectsAsync.valueOrNull == null;
    final projects = (projectsAsync.valueOrNull ?? const [])
        .where((p) => !p.isArchived)
        .toList();

    if (projectsLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (projects.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(AppSpacing.lg),
        child: EmptyState(
          title: 'No projects yet',
          message:
              'Create a project first, then your recurring calendar will appear here.',
          icon: Icons.folder_off_outlined,
        ),
      );
    }

    if (projectId == null) {
      return const Padding(
        padding: EdgeInsets.all(AppSpacing.lg),
        child: EmptyState(
          title: 'Select a project',
          message: 'Choose a project above to view its planner calendar.',
          icon: Icons.folder_open_outlined,
        ),
      );
    }

    if (taskError != null) {
      final isNetwork = taskError is ApiException && taskError.isNetwork;
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              EmptyState(
                title: 'Calendar unavailable',
                message: taskError.toString(),
                icon: Icons.calendar_month_outlined,
              ),
              if (isNetwork) ...[
                const SizedBox(height: AppSpacing.md),
                PrimaryButton(
                  label: 'Retry',
                  expand: false,
                  onPressed: () => ref.invalidate(recurringBoardTasksProvider),
                ),
              ],
            ],
          ),
        ),
      );
    }

    // Reliable completion detection: a status is "done" when its type == DONE
    // (mirrors the backend). While statuses load we degrade to date-only colors.
    final statusesAsync = ref.watch(projectWorkflowStatusesProvider(projectId));
    final statuses = statusesAsync.valueOrNull ?? const <WorkflowStatus>[];
    final statusesLoaded = statusesAsync.hasValue;
    final doneStatusIds = statuses
        .where((s) => s.type.toUpperCase() == 'DONE')
        .map((s) => s.id)
        .toSet();

    final today = _dateOnly(DateTime.now());

    final byDay = <DateTime, List<Task>>{};
    for (final task in tasks) {
      if (task.dueDate == null) continue;
      final parsed = DateTime.tryParse(task.dueDate!);
      if (parsed == null) continue;
      final key = DateTime(parsed.year, parsed.month, parsed.day);
      byDay.putIfAbsent(key, () => []).add(task);
    }

    // Project future runs from active templates so the calendar looks forward
    // (the board only materializes past/pending runs).
    final templates = ref.watch(recurringTemplatesProvider).valueOrNull ??
        const <RecurringTemplate>[];
    final horizonEnd = today.add(const Duration(days: _projectionHorizonDays));
    final projectedByDay = <DateTime, List<_ProjectedRun>>{};
    for (final tpl in templates) {
      if (tpl.isPaused) continue;
      final next = DateTime.tryParse(tpl.nextDueDate);
      if (next == null) continue;
      var cursor = DateTime(next.year, next.month, next.day);
      final endLimit = () {
        if ((tpl.endType ?? '').toUpperCase() != 'ON_DATE') return null;
        final raw = tpl.endDate;
        if (raw == null || raw.isEmpty) return null;
        final parsed = DateTime.tryParse(raw);
        if (parsed == null) return null;
        return DateTime(parsed.year, parsed.month, parsed.day);
      }();
      var guard = 0;
      while (!cursor.isAfter(horizonEnd) && guard < 400) {
        guard++;
        if (endLimit != null && cursor.isAfter(endLimit)) break;
        if (cursor.isAfter(today)) {
          final key = DateTime(cursor.year, cursor.month, cursor.day);
          final alreadyReal = (byDay[key] ?? const [])
              .any((t) => t.recurringTemplateId == tpl.id);
          if (!alreadyReal) {
            projectedByDay.putIfAbsent(key, () => []).add(
                  _ProjectedRun(
                    templateId: tpl.id,
                    title: tpl.title,
                    priority: tpl.priority ?? 'medium',
                    dueDate: key,
                    repeatType: tpl.repeatType,
                  ),
                );
          }
        }
        final stepped = _nextProjectedDue(cursor, tpl);
        if (stepped == null) break;
        cursor = stepped;
      }
    }

    final allDayKeys = <DateTime>{...byDay.keys, ...projectedByDay.keys};
    final byDayStatus = <DateTime, _RunStatus>{
      for (final key in allDayKeys)
        key: _dayRunStatus(
          byDay[key] ?? const [],
          (projectedByDay[key] ?? const []).isNotEmpty,
          doneStatusIds,
          today,
          key,
          statusesLoaded: statusesLoaded,
        ),
    };

    // Set by the Triage card or the month-label date picker (both live in
    // recurring_screen.dart) — jump the week-strip there and, if it has any
    // runs, open the same day sheet a manual tap would.
    ref.listen<DateTime?>(recurringJumpToDateProvider, (prev, next) {
      if (next == null) return;
      final key = DateTime(next.year, next.month, next.day);
      setState(() {
        _focusedDay = key;
        _selectedDay = key;
      });
      ref.read(recurringFocusedWeekProvider.notifier).state = key;
      ref.read(recurringJumpToDateProvider.notifier).state = null;
      final jumpTasks = byDay[key] ?? const <Task>[];
      final jumpProjected = projectedByDay[key] ?? const <_ProjectedRun>[];
      if (jumpTasks.isNotEmpty || jumpProjected.isNotEmpty) {
        _openDaySheet(
          context,
          key,
          jumpTasks,
          jumpProjected,
          projectId,
          doneStatusIds,
          statusesLoaded,
        );
      }
    });

    final tomorrowKey = today.add(const Duration(days: 1));
    final dueTomorrow = (byDay[tomorrowKey] ?? const <Task>[])
        .where((t) => !_isTaskDone(t, doneStatusIds))
        .toList();
    final habits = ref.watch(recurringAnalyticsProvider).valueOrNull?.habits ??
        const <RecurringHabitStat>[];
    final heatmap =
        ref.watch(recurringAnalyticsProvider).valueOrNull?.dailyHeatmap ??
            const <RecurringHeatmapDay>[];
    final overallOnTimeRate =
        ref.watch(recurringAnalyticsProvider).valueOrNull?.overall.onTimeRate;

    final selected = _selectedDay ?? DateTime.now();
    final selectedKey = DateTime(selected.year, selected.month, selected.day);
    final dayTasks = byDay[selectedKey] ?? const <Task>[];
    final dayProjected = projectedByDay[selectedKey] ?? const <_ProjectedRun>[];
    final doneCount =
        dayTasks.where((t) => _isTaskDone(t, doneStatusIds)).length;
    final overdueCount = dayTasks
        .where((t) =>
            _taskRunStatus(t, doneStatusIds, today,
                statusesLoaded: statusesLoaded) ==
            _RunStatus.overdue)
        .length;

    return RefreshIndicator(
      onRefresh: _refreshBoard,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.md),
        children: [
          SurfaceCard(
            padding: const EdgeInsets.all(AppSpacing.sm),
            child: TableCalendar<Object>(
              firstDay: DateTime.utc(2020, 1, 1),
              lastDay: DateTime.utc(2035, 12, 31),
              focusedDay: _focusedDay,
              selectedDayPredicate: (day) => isSameDay(_selectedDay, day),
              calendarFormat: CalendarFormat.week,
              availableCalendarFormats: const {CalendarFormat.week: 'Week'},
              eventLoader: (day) {
                final key = DateTime(day.year, day.month, day.day);
                return <Object>[
                  ...(byDay[key] ?? const []),
                  ...(projectedByDay[key] ?? const []),
                ];
              },
              onDaySelected: (selectedDay, focusedDay) {
                setState(() {
                  _selectedDay = selectedDay;
                  _focusedDay = focusedDay;
                });
                ref.read(recurringFocusedWeekProvider.notifier).state =
                    focusedDay;
                final key = DateTime(
                  selectedDay.year,
                  selectedDay.month,
                  selectedDay.day,
                );
                final tappedTasks = byDay[key] ?? const <Task>[];
                final tappedProjected =
                    projectedByDay[key] ?? const <_ProjectedRun>[];
                if (tappedTasks.isNotEmpty || tappedProjected.isNotEmpty) {
                  _openDaySheet(
                    context,
                    selectedDay,
                    tappedTasks,
                    tappedProjected,
                    projectId,
                    doneStatusIds,
                    statusesLoaded,
                  );
                }
              },
              onPageChanged: (focusedDay) {
                _focusedDay = focusedDay;
                ref.read(recurringFocusedWeekProvider.notifier).state =
                    focusedDay;
              },
              calendarStyle: CalendarStyle(
                outsideDaysVisible: false,
                todayDecoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                todayTextStyle: const TextStyle(
                  color: AppColors.primary,
                  fontWeight: FontWeight.w700,
                ),
                selectedDecoration: const BoxDecoration(
                  gradient: AppColors.primaryGradient,
                  shape: BoxShape.circle,
                ),
                selectedTextStyle: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                ),
              ),
              calendarBuilders: CalendarBuilders<Object>(
                markerBuilder: (context, day, events) {
                  if (events.isEmpty) return const SizedBox.shrink();
                  // The selected day is a filled gradient circle; a badge on top
                  // is low-contrast, and the summary card already shows counts.
                  if (isSameDay(day, _selectedDay)) {
                    return const SizedBox.shrink();
                  }
                  final key = DateTime(day.year, day.month, day.day);
                  final status = byDayStatus[key] ?? _RunStatus.upcoming;
                  final color = _runColor(status);
                  return Positioned(
                    bottom: 3,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(
                        color: color.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${events.length}',
                        style: TextStyle(
                          fontSize: 9,
                          height: 1,
                          fontWeight: FontWeight.w700,
                          color: color,
                        ),
                      ),
                    ),
                  );
                },
              ),
              // The month/jump control now lives in recurring_screen.dart's
              // pill sub-tab selector, above this tab's content.
              headerVisible: false,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          const _CalendarLegend(),
          const SizedBox(height: AppSpacing.sm),
          if (loadingTasks)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: AppSpacing.lg),
              child: Center(child: Text('Loading scheduled runs…')),
            )
          else
            _SelectedDaySummary(
              date: selected,
              realTotal: dayTasks.length,
              done: doneCount,
              overdue: overdueCount,
              scheduled: dayProjected.length,
              onViewChecklist: (dayTasks.isEmpty && dayProjected.isEmpty)
                  ? null
                  : () => _openDaySheet(
                        context,
                        selected,
                        dayTasks,
                        dayProjected,
                        projectId,
                        doneStatusIds,
                        statusesLoaded,
                      ),
            ),
          if (dueTomorrow.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.md),
            _DueTomorrowSection(tasks: dueTomorrow, habits: habits),
          ],
          const SizedBox(height: AppSpacing.md),
          _WeeklyHeatmapSection(
            days: heatmap,
            onTimeRate: overallOnTimeRate,
            onViewInsights: () =>
                ref.read(recurringTabIndexProvider.notifier).state = 2,
          ),
        ],
      ),
    );
  }
}

class _CalendarLegend extends StatelessWidget {
  const _CalendarLegend();

  @override
  Widget build(BuildContext context) {
    return const Wrap(
      spacing: AppSpacing.sm,
      runSpacing: AppSpacing.xs,
      children: [
        _LegendDot(color: AppColors.danger, label: 'Overdue'),
        _LegendDot(color: AppColors.primary, label: 'Today'),
        _LegendDot(color: AppColors.violet, label: 'Upcoming'),
        _LegendDot(color: AppColors.success, label: 'Done'),
      ],
    );
  }
}

class _LegendDot extends StatelessWidget {
  const _LegendDot({required this.color, required this.label});

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: AppColors.textMuted,
                fontSize: 11,
              ),
        ),
      ],
    );
  }
}

class _SelectedDaySummary extends StatelessWidget {
  const _SelectedDaySummary({
    required this.date,
    required this.realTotal,
    required this.done,
    required this.overdue,
    required this.scheduled,
    required this.onViewChecklist,
  });

  final DateTime date;
  final int realTotal;
  final int done;
  final int overdue;
  final int scheduled;
  final VoidCallback? onViewChecklist;

  @override
  Widget build(BuildContext context) {
    if (realTotal == 0 && scheduled == 0) {
      return SurfaceCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              DateFormat('EEEE, MMM d').format(date),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: AppSpacing.xs),
            Row(
              children: [
                const Icon(Icons.event_available_outlined,
                    size: 18, color: AppColors.textMuted),
                const SizedBox(width: AppSpacing.xs),
                Expanded(
                  child: Text(
                    'No recurring runs scheduled for this day.',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: AppColors.textMuted,
                        ),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
    }

    final progress = realTotal == 0 ? null : done / realTotal;
    final stats = <Widget>[
      if (realTotal > 0)
        _SummaryStat(
          icon: Icons.event_repeat_rounded,
          color: AppColors.violet,
          label: '$realTotal ${realTotal == 1 ? 'run' : 'runs'}',
        ),
      if (realTotal > 0)
        _SummaryStat(
          icon: Icons.check_circle_rounded,
          color: AppColors.success,
          label: '$done done',
        ),
      if (overdue > 0)
        _SummaryStat(
          icon: Icons.error_rounded,
          color: AppColors.danger,
          label: '$overdue overdue',
        ),
      if (scheduled > 0)
        _SummaryStat(
          icon: Icons.schedule_rounded,
          color: AppColors.violet,
          label: '$scheduled upcoming',
        ),
    ];

    return SurfaceCard(
      onTap: onViewChecklist,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  DateFormat('EEEE, MMM d').format(date),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              Text(
                realTotal > 0
                    ? '$done of $realTotal done'
                    : '$scheduled scheduled',
                style: Theme.of(context).textTheme.labelMedium?.copyWith(
                      color: AppColors.textMuted,
                    ),
              ),
            ],
          ),
          if (progress != null) ...[
            const SizedBox(height: AppSpacing.sm),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: progress,
                minHeight: 8,
                backgroundColor: AppColors.primary.withValues(alpha: 0.10),
                color: AppColors.success,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.xs,
                  children: stats,
                ),
              ),
              const Icon(Icons.chevron_right_rounded,
                  color: AppColors.textMuted),
            ],
          ),
        ],
      ),
    );
  }
}

class _SummaryStat extends StatelessWidget {
  const _SummaryStat({
    required this.icon,
    required this.color,
    required this.label,
  });

  final IconData icon;
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: color),
        const SizedBox(width: 4),
        Text(
          label,
          style: Theme.of(context).textTheme.labelMedium?.copyWith(
                color: AppColors.textSecondary,
                fontSize: 12,
              ),
        ),
      ],
    );
  }
}

/// Agenda preview for tomorrow's not-yet-done runs, each with its template's
/// current streak (when analytics has resolved one) — a glanceable nudge
/// without opening the full day sheet.
class _DueTomorrowSection extends StatelessWidget {
  const _DueTomorrowSection({required this.tasks, required this.habits});

  final List<Task> tasks;
  final List<RecurringHabitStat> habits;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              'Tomorrow',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
            ),
            const Spacer(),
            Text(
              '${tasks.length} due',
              style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        SurfaceCard(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
          child: Column(
            children: [
              for (var i = 0; i < tasks.length; i++) ...[
                if (i > 0) const Divider(height: 1),
                _DueTomorrowRow(
                  task: tasks[i],
                  streak: habits
                      .where(
                          (h) => h.templateId == tasks[i].recurringTemplateId)
                      .map((h) => h.currentStreak)
                      .firstOrNull,
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

extension<T> on Iterable<T> {
  T? get firstOrNull => isEmpty ? null : first;
}

class _DueTomorrowRow extends StatelessWidget {
  const _DueTomorrowRow({required this.task, required this.streak});

  final Task task;
  final int? streak;

  @override
  Widget build(BuildContext context) {
    final dueTime = task.dueTime?.trim();
    return Padding(
      padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
      child: Row(
        children: [
          Icon(Icons.event_repeat_rounded,
              size: 18, color: _priorityColor(task.priority)),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  task.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    fontSize: 14,
                  ),
                ),
                Text(
                  _cadenceLabel(task.recurrenceType ?? ''),
                  style:
                      const TextStyle(fontSize: 12, color: AppColors.textMuted),
                ),
              ],
            ),
          ),
          if (dueTime != null && dueTime.isNotEmpty) ...[
            Text(dueTime,
                style:
                    const TextStyle(fontSize: 13, color: AppColors.textMuted)),
            const SizedBox(width: AppSpacing.xs),
          ],
          if (streak != null && streak! > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: AppColors.warningSoft,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Text(
                '🔥 $streak wk',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                  color: AppColors.warning,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// "Last 7 weeks" completion heatmap teaser + overall on-time rate, with a
/// link into the full Insights sub-tab.
class _WeeklyHeatmapSection extends StatelessWidget {
  const _WeeklyHeatmapSection({
    required this.days,
    required this.onTimeRate,
    required this.onViewInsights,
  });

  final List<RecurringHeatmapDay> days;
  final int? onTimeRate;
  final VoidCallback onViewInsights;

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      'Last 7 weeks',
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const Spacer(),
                    GestureDetector(
                      onTap: onViewInsights,
                      child: const Text(
                        'Insights',
                        style: TextStyle(
                          color: AppColors.primary,
                          fontWeight: FontWeight.w600,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
                _WeeklyHeatmap(days: days),
              ],
            ),
          ),
          if (onTimeRate != null) ...[
            const SizedBox(width: AppSpacing.md),
            Column(
              children: [
                Text(
                  '$onTimeRate%',
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 20,
                    color: AppColors.textPrimary,
                  ),
                ),
                const Text(
                  'on-time',
                  style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// 7x7 grid of rounded squares, oldest day top-left, color intensity from
/// each day's completion [RecurringHeatmapDay.rate].
class _WeeklyHeatmap extends StatelessWidget {
  const _WeeklyHeatmap({required this.days});

  final List<RecurringHeatmapDay> days;

  @override
  Widget build(BuildContext context) {
    if (days.isEmpty) {
      return const SizedBox(
        height: 70,
        child: Center(
          child: Text(
            'Not enough history yet.',
            style: TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
        ),
      );
    }
    return Wrap(
      spacing: 3,
      runSpacing: 3,
      children: [
        for (final day in days)
          Container(
            width: 12,
            height: 12,
            decoration: BoxDecoration(
              color: day.rate == null
                  ? AppColors.border
                  : AppColors.primary.withValues(
                      alpha: (0.12 + (day.rate! / 100) * 0.78).clamp(0.12, 0.9),
                    ),
              borderRadius: BorderRadius.circular(3),
            ),
          ),
      ],
    );
  }
}

/// Interactive day checklist: tick subtasks, mark runs done, snooze/skip,
/// and complete the whole day. Mirrors the web RecurringDayDrawer.
class _DaySheet extends ConsumerStatefulWidget {
  const _DaySheet({
    required this.day,
    required this.initialTasks,
    required this.projected,
    required this.projectId,
    required this.doneStatusIds,
    required this.statusesLoaded,
    required this.onOpenDetails,
    required this.onChanged,
  });

  final DateTime day;
  final List<Task> initialTasks;
  final List<_ProjectedRun> projected;
  final String projectId;
  final Set<String> doneStatusIds;
  final bool statusesLoaded;
  final Future<void> Function(Task task) onOpenDetails;
  final VoidCallback onChanged;

  @override
  ConsumerState<_DaySheet> createState() => _DaySheetState();
}

class _DaySheetState extends ConsumerState<_DaySheet> {
  late List<Task> _tasks;
  final Set<String> _expanded = {};
  final Set<String> _expandedSubtasks = {};
  bool _busy = false;
  Timer? _peerSyncTimer;
  bool _peerSyncInFlight = false;

  @override
  void initState() {
    super.initState();
    _tasks = List<Task>.from(widget.initialTasks);
    _expanded.addAll(_tasks.map((t) => t.id));
    _peerSyncTimer = Timer.periodic(
      const Duration(seconds: 12),
      (_) => _syncPeersFromServer(),
    );
  }

  @override
  void dispose() {
    _peerSyncTimer?.cancel();
    super.dispose();
  }

  /// Pull latest checklist completion from the API so other users' checkmarks appear.
  Future<void> _syncPeersFromServer() async {
    if (!mounted || _busy || _peerSyncInFlight || _tasks.isEmpty) return;
    _peerSyncInFlight = true;
    try {
      final repo = ref.read(tasksRepositoryProvider);
      final ids = _tasks.map((t) => t.id).toList(growable: false);
      final refreshed = await Future.wait(ids.map(repo.fetchTask));
      if (!mounted || _busy) return;

      final byId = {for (final t in refreshed) t.id: t};
      var changed = false;
      final next = <Task>[];
      for (final local in _tasks) {
        final server = byId[local.id];
        if (server == null) {
          next.add(local);
          continue;
        }
        if (!_checklistEqual(local.subtasks, server.subtasks) ||
            local.statusId != server.statusId) {
          changed = true;
          next.add(server);
        } else {
          next.add(local);
        }
      }
      if (changed && mounted) {
        setState(() => _tasks = next);
        widget.onChanged();
      }
    } catch (_) {
      // Soft sync — ignore transient network errors.
    } finally {
      _peerSyncInFlight = false;
    }
  }

  bool _checklistEqual(List<TaskSubtask> a, List<TaskSubtask> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    final byId = {for (final s in b) s.id: s};
    for (final left in a) {
      final right = byId[left.id];
      if (right == null) return false;
      if (left.completed != right.completed) return false;
      if ((left.status ?? '') != (right.status ?? '')) return false;
      if ((left.effectiveCompletedAt ?? '') !=
          (right.effectiveCompletedAt ?? '')) {
        return false;
      }
    }
    return true;
  }

  String? get _orgId => ref.read(sessionControllerProvider).orgId;
  String? get _doneStatusId =>
      widget.doneStatusIds.isEmpty ? null : widget.doneStatusIds.first;

  bool _isDone(Task t) =>
      t.statusId != null && widget.doneStatusIds.contains(t.statusId);
  bool _allSubsDone(Task t) =>
      t.subtasks.isNotEmpty && t.subtasks.every((s) => s.completed);
  bool _runComplete(Task t) => _isDone(t) || _allSubsDone(t);

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  String _msg(Object error) => userFacingError(error);

  Future<void> _toggleSubtask(Task task, int subIndex, bool value) async {
    final ti = _tasks.indexWhere((t) => t.id == task.id);
    if (ti < 0) return;
    final prevTask = _tasks[ti];
    final subs = List<TaskSubtask>.from(prevTask.subtasks);
    final sub = subs[subIndex];
    final user = ref.read(sessionControllerProvider).user;
    final stamp = value
        ? SubtaskCompletionRecord.timestampOnly(
            completedAt: DateTime.now(),
            employeeId: user?.id ?? '',
            employeeName: user?.fullName.trim().isNotEmpty == true
                ? user!.fullName.trim()
                : (user?.email ?? ''),
          )
        : null;
    subs[subIndex] = sub.copyWith(
      completed: value,
      status: value ? 'DONE' : (sub.status == 'DONE' ? 'TODO' : sub.status),
      clearCompletionRecord: !value,
      clearCompletedAt: !value,
      completionRecord: stamp,
      completedAt: stamp?.completedAt,
    );
    setState(() => _tasks[ti] = prevTask.copyWith(subtasks: subs));
    try {
      await ref
          .read(tasksRepositoryProvider)
          .updateTask(taskId: task.id, subtasks: subs);
      widget.onChanged();
      // A full checklist IS the run's completion — no separate confirmation
      // step needed once the last item is checked.
      if (value && subs.isNotEmpty && subs.every((s) => s.completed)) {
        final current = _tasks[ti];
        if (!_isDone(current)) {
          await _markDone(current);
        }
      }
    } catch (error) {
      if (mounted) setState(() => _tasks[ti] = prevTask);
      _snack('Could not update checklist: ${_msg(error)}');
    }
  }

  Future<void> _editSubtaskNote(Task task, TaskSubtask subtask) async {
    final ti = _tasks.indexWhere((t) => t.id == task.id);
    if (ti < 0) return;
    final orgId = _orgId;
    if (orgId == null || orgId.isEmpty) {
      _snack('No workspace selected');
      return;
    }
    final subtaskId = subtask.id.trim();
    if (subtaskId.isEmpty) {
      _snack('This checklist item needs to be saved before adding notes.');
      return;
    }
    // Re-resolve from current state so we never open another row's thread.
    final liveTask = _tasks[ti];
    final liveIndex = liveTask.subtasks.indexWhere((s) => s.id == subtaskId);
    if (liveIndex < 0) {
      _snack('Checklist item not found. Pull to refresh and try again.');
      return;
    }
    final liveSub = liveTask.subtasks[liveIndex];
    final result = await showSubtaskNoteSheet(
      context: context,
      subtask: liveSub,
      taskId: liveTask.id,
      organizationId: orgId,
    );
    if (!mounted) return;

    final taskIndex = _tasks.indexWhere((t) => t.id == liveTask.id);
    if (taskIndex < 0) {
      widget.onChanged();
      return;
    }
    final subIndex =
        _tasks[taskIndex].subtasks.indexWhere((s) => s.id == subtaskId);
    if (result != null && subIndex >= 0) {
      final prevTask = _tasks[taskIndex];
      final subs = List<TaskSubtask>.from(prevTask.subtasks);
      final preview = result.latestNotePreview?.trim();
      subs[subIndex] = subs[subIndex].copyWith(
        note: result.hasNotes
            ? (preview != null && preview.isNotEmpty ? preview : 'Notes')
            : null,
        clearNote: !result.hasNotes,
        commentCount: result.commentCount,
        commenters: result.commenters,
        noteAuthor: result.noteAuthor,
        noteAt: result.noteAt,
      );
      setState(() => _tasks[taskIndex] = prevTask.copyWith(subtasks: subs));
    }
    widget.onChanged();
  }

  Future<void> _markDone(Task task) async {
    final orgId = _orgId;
    if (orgId == null) return;
    setState(() => _busy = true);
    try {
      await ref.read(recurringRepositoryProvider).completeRecurringTask(
            taskId: task.id,
            organizationId: orgId,
            doneStatusId: _doneStatusId,
          );
      final i = _tasks.indexWhere((t) => t.id == task.id);
      if (i >= 0 && _doneStatusId != null) {
        _tasks[i] = _tasks[i].copyWith(statusId: _doneStatusId);
      }
      widget.onChanged();
      _snack('Marked done');
    } catch (error) {
      _snack('Could not mark done: ${_msg(error)}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _snooze(Task task) async {
    final orgId = _orgId;
    if (orgId == null) return;
    final base = task.dueDate != null
        ? (DateTime.tryParse(task.dueDate!) ?? DateTime.now())
        : DateTime.now();
    final next = base.add(const Duration(days: 1));
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Snooze this run?'),
        content: Text(
          'Move "${task.title}" to tomorrow, ${DateFormat('MMM d').format(next)}. '
          "You can't undo this from here.",
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Snooze'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _busy = true);
    try {
      await ref.read(recurringRepositoryProvider).snoozeOccurrence(
            taskId: task.id,
            organizationId: orgId,
          );
      setState(() => _tasks.removeWhere((t) => t.id == task.id));
      widget.onChanged();
      _snack('Snoozed to tomorrow');
    } catch (error) {
      _snack('Could not snooze: ${_msg(error)}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _skip(Task task) async {
    final orgId = _orgId;
    final templateId = task.recurringTemplateId;
    if (orgId == null || templateId == null) {
      _snack('This run has no series to skip.');
      return;
    }
    setState(() => _busy = true);
    try {
      await ref
          .read(recurringRepositoryProvider)
          .skipNextOccurrence(templateId: templateId, organizationId: orgId);
      widget.onChanged();
      _snack('Skipped next occurrence');
    } catch (error) {
      if (error is ApiException && error.statusCode == 403) {
        _snack('Only admins can skip runs.');
      } else {
        _snack('Could not skip: ${_msg(error)}');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _completeDay(List<Task> targets) async {
    final orgId = _orgId;
    if (orgId == null || targets.isEmpty) return;
    setState(() => _busy = true);
    try {
      for (final task in targets) {
        await ref.read(recurringRepositoryProvider).completeRecurringTask(
              taskId: task.id,
              organizationId: orgId,
              doneStatusId: _doneStatusId,
            );
        final i = _tasks.indexWhere((t) => t.id == task.id);
        if (i >= 0 && _doneStatusId != null) {
          _tasks[i] = _tasks[i].copyWith(statusId: _doneStatusId);
        }
      }
      widget.onChanged();
      _snack(
          'Completed ${targets.length} ${targets.length == 1 ? 'run' : 'runs'}');
    } catch (error) {
      _snack('Could not complete day: ${_msg(error)}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  (int, int) _dayProgress() {
    var total = 0;
    var done = 0;
    for (final task in _tasks) {
      total += task.subtasks.length;
      done += task.completedSubtasks;
    }
    return (done, total);
  }

  _Pill _statusBadge(Task task, DateTime todayKey) {
    if (_isDone(task)) {
      return const _Pill(
          label: 'Done',
          color: AppColors.success,
          icon: Icons.check_circle_rounded);
    }
    final total = task.subtasks.length;
    final done = task.completedSubtasks;
    final due = task.dueDate == null ? null : DateTime.tryParse(task.dueDate!);
    final dueKey = due == null ? null : DateTime(due.year, due.month, due.day);
    if (dueKey != null && dueKey.isBefore(todayKey)) {
      return const _Pill(
          label: 'Overdue', color: AppColors.danger, icon: Icons.error_rounded);
    }
    if (total > 0 && done > 0) {
      return const _Pill(
          label: 'In progress',
          color: AppColors.sky,
          icon: Icons.timelapse_rounded);
    }
    return const _Pill(
        label: 'To do',
        color: AppColors.violet,
        icon: Icons.radio_button_unchecked_rounded);
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final todayKey = DateTime(now.year, now.month, now.day);
    final (doneSubs, totalSubs) = _dayProgress();
    final allRunsDone = _tasks.isNotEmpty && _tasks.every(_runComplete);
    final eligible = _tasks
        .where((t) => !_isDone(t) && (t.subtasks.isEmpty || _allSubsDone(t)))
        .toList();
    final blocked = _tasks
        .where((t) => !_isDone(t) && t.subtasks.isNotEmpty && !_allSubsDone(t))
        .toList();
    final canCompleteDay = !_busy && eligible.isNotEmpty && blocked.isEmpty;
    final totalRuns = _tasks.length + widget.projected.length;

    return DraggableScrollableSheet(
      initialChildSize: 0.7,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      expand: false,
      builder: (_, scrollController) {
        return Container(
          decoration: BoxDecoration(
            color: Theme.of(context).scaffoldBackgroundColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: AppSpacing.sm),
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.border,
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      DateFormat('EEEE, MMM d').format(widget.day),
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      totalRuns == 0
                          ? 'Nothing scheduled'
                          : allRunsDone
                              ? 'All $totalRuns ${totalRuns == 1 ? 'run' : 'runs'} complete'
                              : '$totalRuns ${totalRuns == 1 ? 'run' : 'runs'} · tap checklist to check off',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textMuted,
                          ),
                    ),
                    if (totalSubs > 0) ...[
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Text(
                            'Progress',
                            style: Theme.of(context)
                                .textTheme
                                .labelMedium
                                ?.copyWith(
                                  color: AppColors.textSecondary,
                                  fontWeight: FontWeight.w600,
                                ),
                          ),
                          const Spacer(),
                          Text(
                            '$doneSubs / $totalSubs',
                            style: Theme.of(context)
                                .textTheme
                                .labelMedium
                                ?.copyWith(
                                  color: allRunsDone
                                      ? AppColors.success
                                      : AppColors.textPrimary,
                                  fontWeight: FontWeight.w700,
                                ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: LinearProgressIndicator(
                          value: doneSubs / totalSubs,
                          minHeight: 6,
                          backgroundColor:
                              AppColors.border.withValues(alpha: 0.7),
                          color: allRunsDone
                              ? AppColors.success
                              : AppColors.primary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              Divider(
                  height: 1, color: AppColors.border.withValues(alpha: 0.8)),
              Flexible(
                child: ListView(
                  controller: scrollController,
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
                  children: [
                    for (final task in _tasks) ...[
                      _buildRunCard(task, todayKey),
                      const SizedBox(height: 10),
                    ],
                    for (final run in widget.projected) ...[
                      _ProjectedRunCard(run: run),
                      const SizedBox(height: 10),
                    ],
                  ],
                ),
              ),
              if (eligible.isNotEmpty || blocked.isNotEmpty)
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        PrimaryButton(
                          label: 'Complete day',
                          loading: _busy,
                          onPressed: canCompleteDay
                              ? () => _completeDay(eligible)
                              : null,
                        ),
                        if (blocked.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Text(
                            'Finish every checklist item to unlock Complete day.',
                            textAlign: TextAlign.center,
                            style: Theme.of(context)
                                .textTheme
                                .labelSmall
                                ?.copyWith(color: AppColors.textMuted),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildRunCard(Task task, DateTime todayKey) {
    final total = task.subtasks.length;
    final done = task.completedSubtasks;
    final isExpanded = _expanded.contains(task.id);
    final dayKey = DateTime(widget.day.year, widget.day.month, widget.day.day);
    final isPastDay = dayKey.isBefore(todayKey);
    final isDone = _isDone(task);
    final canMarkDone = !_busy && !isDone && (total == 0 || done == total);
    final progress = total == 0 ? 0.0 : done / total;

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.85)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () => setState(() {
              if (isExpanded) {
                _expanded.remove(task.id);
              } else {
                _expanded.add(task.id);
              }
            }),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
              child: Row(
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      color: isDone
                          ? AppColors.successSoft
                          : _priorityColor(task.priority)
                              .withValues(alpha: 0.12),
                      shape: isDone ? BoxShape.circle : BoxShape.rectangle,
                      borderRadius: isDone ? null : BorderRadius.circular(10),
                    ),
                    child: Icon(
                      isDone ? Icons.check_rounded : Icons.event_repeat_rounded,
                      size: 18,
                      color: isDone
                          ? AppColors.success
                          : _priorityColor(task.priority),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          task.title,
                          style:
                              Theme.of(context).textTheme.titleSmall?.copyWith(
                                    fontWeight: FontWeight.w700,
                                  ),
                        ),
                        const SizedBox(height: 4),
                        // Once a run is done, one quiet line carries the
                        // status — a pill, a progress bar and a checkmark all
                        // saying the same thing is noise, not clarity.
                        if (isDone)
                          Text.rich(
                            TextSpan(
                              children: [
                                const TextSpan(
                                  text: 'Done',
                                  style: TextStyle(
                                    color: AppColors.success,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                TextSpan(
                                  text: ' · $done of $total',
                                  style: const TextStyle(
                                      color: AppColors.textMuted),
                                ),
                              ],
                            ),
                            style: Theme.of(context).textTheme.labelSmall,
                          )
                        else ...[
                          Row(
                            children: [
                              _statusBadge(task, todayKey),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  total == 0
                                      ? 'No checklist'
                                      : '$done of $total done',
                                  style: Theme.of(context)
                                      .textTheme
                                      .labelSmall
                                      ?.copyWith(color: AppColors.textMuted),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                          if (total > 0) ...[
                            const SizedBox(height: 8),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                value: progress,
                                minHeight: 4,
                                backgroundColor:
                                    AppColors.border.withValues(alpha: 0.6),
                                color: progress >= 1
                                    ? AppColors.success
                                    : AppColors.primary,
                              ),
                            ),
                          ],
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 4),
                  Icon(
                    isExpanded
                        ? Icons.keyboard_arrow_up_rounded
                        : Icons.keyboard_arrow_down_rounded,
                    color: AppColors.textMuted,
                  ),
                ],
              ),
            ),
          ),
          if (isExpanded) ...[
            Divider(height: 1, color: AppColors.border.withValues(alpha: 0.7)),
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (total == 0)
                    Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 10,
                      ),
                      child: Text(
                        'No checklist for this run.',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: AppColors.textMuted,
                            ),
                      ),
                    )
                  else
                    for (final subtask in task.subtasks)
                      _SubtaskRow(
                        subtask: subtask,
                        onToggle: (value) {
                          final idx = task.subtasks
                              .indexWhere((s) => s.id == subtask.id);
                          if (idx >= 0) _toggleSubtask(task, idx, value);
                        },
                        onEditNote: () => _editSubtaskNote(task, subtask),
                        enabled: !_busy,
                        expanded: _expandedSubtasks.contains(subtask.id),
                        onToggleExpanded: () => setState(() {
                          if (!_expandedSubtasks.remove(subtask.id)) {
                            _expandedSubtasks.add(subtask.id);
                          }
                        }),
                      ),
                  const SizedBox(height: 8),
                  if (isPastDay)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
                      child: Text(
                        'This day has passed. Use Add note for details and attachments; you can still mark items done or undone.',
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                              color: AppColors.textMuted,
                            ),
                      ),
                    ),
                  if (isDone)
                    // Snooze/Skip don't mean anything once a run is already
                    // done — a finished item only ever needs "Open".
                    Align(
                      alignment: Alignment.centerRight,
                      child: _GhostTextAction(
                        label: 'Open',
                        icon: Icons.open_in_new_rounded,
                        onPressed: () => widget.onOpenDetails(task),
                      ),
                    )
                  else
                    Row(
                      children: [
                        // A checklist derives its own completion — the last
                        // checkbox finishes the run automatically (see
                        // _toggleSubtask). This manual button only matters for
                        // a run with no checklist at all, where nothing would
                        // otherwise ever trigger completion.
                        if (total == 0) ...[
                          Expanded(
                            child: FilledButton(
                              onPressed:
                                  canMarkDone ? () => _markDone(task) : null,
                              style: FilledButton.styleFrom(
                                backgroundColor: AppColors.success,
                                disabledBackgroundColor:
                                    AppColors.border.withValues(alpha: 0.5),
                                foregroundColor: Colors.white,
                                padding:
                                    const EdgeInsets.symmetric(vertical: 10),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                ),
                              ),
                              child: const Text('Mark done'),
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        if (!isPastDay) ...[
                          _RunIconAction(
                            tooltip: 'Snooze',
                            icon: Icons.snooze_rounded,
                            onPressed: _busy ? null : () => _snooze(task),
                          ),
                          _RunIconAction(
                            tooltip: 'Skip',
                            icon: Icons.not_interested_rounded,
                            onPressed: _busy ? null : () => _skip(task),
                          ),
                        ],
                        _RunIconAction(
                          tooltip: 'Details',
                          icon: Icons.open_in_new_rounded,
                          onPressed: () => widget.onOpenDetails(task),
                        ),
                      ],
                    ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// A quiet text+icon action with no border at rest — for the one action a
/// finished run still needs, where a bordered icon square would overstate it.
class _GhostTextAction extends StatelessWidget {
  const _GhostTextAction({
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(8),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(width: 6),
              Icon(icon, size: 16, color: AppColors.textSecondary),
            ],
          ),
        ),
      ),
    );
  }
}

class _RunIconAction extends StatelessWidget {
  const _RunIconAction({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onPressed,
            borderRadius: BorderRadius.circular(12),
            child: Ink(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Icon(
                icon,
                size: 18,
                color: onPressed == null
                    ? AppColors.textMuted.withValues(alpha: 0.45)
                    : AppColors.textSecondary,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SubtaskRow extends StatelessWidget {
  const _SubtaskRow({
    required this.subtask,
    required this.onToggle,
    required this.onEditNote,
    required this.enabled,
    required this.expanded,
    required this.onToggleExpanded,
  });

  final TaskSubtask subtask;
  final ValueChanged<bool> onToggle;
  final VoidCallback onEditNote;
  final bool enabled;
  final bool expanded;
  final VoidCallback onToggleExpanded;

  @override
  Widget build(BuildContext context) {
    if (expanded) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: _ExpandedSubtaskCard(
          subtask: subtask,
          onToggle: onToggle,
          onEditNote: onEditNote,
          onCollapse: onToggleExpanded,
          enabled: enabled,
        ),
      );
    }

    final completed = subtask.completed;
    final note = subtask.note?.trim();
    final hasNote = note != null && note.isNotEmpty;
    final dueTime = subtask.dueTime?.trim();
    final hasTime = dueTime != null && dueTime.isNotEmpty;
    final doneAtLabel = _completedAtLabel(subtask);
    final mutedLabelStyle = Theme.of(context).textTheme.labelSmall?.copyWith(
          color: AppColors.textMuted,
        );

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: enabled ? () => onToggle(!completed) : null,
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(4, 6, 2, 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: 28,
                  height: 28,
                  child: Checkbox(
                    value: completed,
                    visualDensity: VisualDensity.compact,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(6),
                    ),
                    activeColor: AppColors.success,
                    onChanged:
                        enabled ? (value) => onToggle(value ?? false) : null,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              subtask.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context)
                                  .textTheme
                                  .bodyMedium
                                  ?.copyWith(
                                    fontWeight: FontWeight.w500,
                                    color: completed
                                        ? AppColors.textMuted
                                        : AppColors.textPrimary,
                                    decoration: completed
                                        ? TextDecoration.lineThrough
                                        : null,
                                  ),
                            ),
                          ),
                          if (hasTime) ...[
                            const SizedBox(width: 6),
                            Text(dueTime, style: mutedLabelStyle),
                          ],
                          if (doneAtLabel != null) ...[
                            const SizedBox(width: 8),
                            Text(doneAtLabel, style: mutedLabelStyle),
                          ],
                        ],
                      ),
                      const SizedBox(height: 6),
                      _SubtaskNotePreview(
                        hasNote: hasNote,
                        note: note,
                        author: subtask.noteAuthor,
                        commentAt: subtask.noteAt,
                        commentCount: subtask.commentCount,
                        enabled: enabled,
                        onTap: onEditNote,
                      ),
                    ],
                  ),
                ),
                _ExpandChevronButton(
                  expanded: false,
                  onTap: onToggleExpanded,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Small unfold/fold affordance that toggles a single checklist item between
/// its compact row and the full "completed" card — a separate tap target
/// nested inside the row's own InkWell, same pattern as the note-preview chip.
class _ExpandChevronButton extends StatelessWidget {
  const _ExpandChevronButton({required this.expanded, required this.onTap});

  final bool expanded;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: Icon(
            expanded ? Icons.unfold_less_rounded : Icons.unfold_more_rounded,
            size: 16,
            color: AppColors.textMuted,
          ),
        ),
      ),
    );
  }
}

/// The full "completed item" card shown when a single checklist item is
/// expanded — status + title + who completed it, then its latest comment
/// with a count pill, then a footer note. Collapses back to the compact
/// row via the same chevron used to open it. No "open task" action here —
/// the run card right below already has one, and both would open the same
/// task detail sheet.
class _ExpandedSubtaskCard extends StatelessWidget {
  const _ExpandedSubtaskCard({
    required this.subtask,
    required this.onToggle,
    required this.onEditNote,
    required this.onCollapse,
    required this.enabled,
  });

  final TaskSubtask subtask;
  final ValueChanged<bool> onToggle;
  final VoidCallback onEditNote;
  final VoidCallback onCollapse;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final completed = subtask.completed;
    final note = subtask.note?.trim();
    final hasNote = note != null && note.isNotEmpty;
    final author = subtask.noteAuthor;
    final timeLabel = _commentAtLabel(subtask.noteAt);
    final completedAtLabel = _completedAtLabel(subtask);
    final dueTime = subtask.dueTime?.trim();
    final completedByName = subtask.completionRecord?.employeeName.trim();
    final hasCompletedBy =
        completed && completedByName != null && completedByName.isNotEmpty;
    final updatedLabel = _relativeUpdateLabel(subtask.updatedAt);
    final displayCommentCount =
        subtask.commentCount > 0 ? subtask.commentCount : (hasNote ? 1 : 0);

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.85)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: InkWell(
                  onTap: enabled ? () => onToggle(!completed) : null,
                  borderRadius: BorderRadius.circular(20),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 22,
                        height: 22,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: completed
                              ? AppColors.success
                              : Colors.transparent,
                          border: completed
                              ? null
                              : Border.all(color: AppColors.border, width: 1.5),
                        ),
                        child: completed
                            ? const Icon(Icons.check_rounded,
                                size: 14, color: Colors.white)
                            : null,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        completed ? 'COMPLETED' : 'PENDING',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.6,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (completedAtLabel != null)
                Text(completedAtLabel,
                    style: const TextStyle(
                        fontSize: 13, color: AppColors.textMuted))
              else if (dueTime != null && dueTime.isNotEmpty)
                Text(dueTime,
                    style: const TextStyle(
                        fontSize: 13, color: AppColors.textMuted)),
              _ExpandChevronButton(expanded: true, onTap: onCollapse),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            subtask.title,
            style: const TextStyle(
              fontSize: 19,
              fontWeight: FontWeight.w800,
              color: AppColors.textPrimary,
            ),
          ),
          if (hasCompletedBy) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                const Icon(Icons.person_outline_rounded,
                    size: 16, color: AppColors.textMuted),
                const SizedBox(width: 6),
                Text(
                  'Completed by $completedByName',
                  style:
                      const TextStyle(fontSize: 13, color: AppColors.textMuted),
                ),
              ],
            ),
          ],
          const SizedBox(height: 14),
          Divider(height: 1, color: AppColors.border.withValues(alpha: 0.6)),
          const SizedBox(height: 14),
          Row(
            children: [
              const Icon(Icons.chat_bubble_outline_rounded,
                  size: 16, color: AppColors.warning),
              const SizedBox(width: 6),
              const Text(
                'Latest comment',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
              ),
              const Spacer(),
              if (displayCommentCount > 0)
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.warningSoft,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '$displayCommentCount comment${displayCommentCount == 1 ? '' : 's'}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.warning,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (hasNote) ...[
            if (author != null) ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  UserAvatar(
                    user: AuthUser(
                      id: author.id,
                      email: '',
                      fullName: author.name,
                      avatarUrl: author.avatarUrl,
                    ),
                    size: 32,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          author.name,
                          style: const TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        if (timeLabel != null) ...[
                          const SizedBox(height: 1),
                          Text(
                            timeLabel,
                            style: const TextStyle(
                                fontSize: 12.5, color: AppColors.textMuted),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
            Text(
              '"$note"',
              style: const TextStyle(
                fontSize: 14,
                color: AppColors.textPrimary,
                height: 1.35,
              ),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: _GhostTextAction(
                label: 'View discussion',
                icon: Icons.open_in_new_rounded,
                onPressed: enabled ? onEditNote : null,
              ),
            ),
          ] else ...[
            const Text(
              'No comments yet.',
              style: TextStyle(fontSize: 13.5, color: AppColors.textMuted),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerRight,
              child: _GhostTextAction(
                label: 'Add note',
                icon: Icons.add_comment_outlined,
                onPressed: enabled ? onEditNote : null,
              ),
            ),
          ],
          if (updatedLabel != null) ...[
            const SizedBox(height: 14),
            Divider(height: 1, color: AppColors.border.withValues(alpha: 0.6)),
            const SizedBox(height: 10),
            Text(
              updatedLabel,
              style:
                  const TextStyle(fontSize: 12.5, color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }
}

String? _completedAtLabel(TaskSubtask subtask) {
  if (!subtask.completed) return null;
  final raw = subtask.effectiveCompletedAt;
  if (raw == null || raw.isEmpty) return null;
  final parsed = DateTime.tryParse(raw);
  if (parsed == null) return null;
  return DateFormat('MMM d, h:mm a').format(parsed.toLocal());
}

String? _commentAtLabel(String? iso) {
  if (iso == null || iso.isEmpty) return null;
  final parsed = DateTime.tryParse(iso);
  if (parsed == null) return null;
  return DateFormat('MMM d, h:mm a').format(parsed.toLocal());
}

/// "Activity updated ..." footer label for the expanded checklist-item card.
String? _relativeUpdateLabel(String? iso) {
  if (iso == null || iso.isEmpty) return null;
  final parsed = DateTime.tryParse(iso);
  if (parsed == null) return null;
  final diff = DateTime.now().difference(parsed.toLocal());
  if (diff.inSeconds < 60) return 'Activity updated just now';
  if (diff.inMinutes < 60) {
    return 'Activity updated ${diff.inMinutes} min ago';
  }
  if (diff.inHours < 24) {
    return 'Activity updated ${diff.inHours} hr${diff.inHours == 1 ? '' : 's'} ago';
  }
  if (diff.inDays < 7) {
    return 'Activity updated ${diff.inDays} day${diff.inDays == 1 ? '' : 's'} ago';
  }
  return 'Activity updated ${DateFormat('MMM d').format(parsed.toLocal())}';
}

/// A checklist item's note/comment thread, shown as a tappable preview chip
/// (latest commenter + when + what they said) instead of a bare icon+count —
/// seeing the actual content is usually enough on its own, no tap needed.
/// Falls back to a small muted icon when there's nothing to preview yet.
class _SubtaskNotePreview extends StatelessWidget {
  const _SubtaskNotePreview({
    required this.hasNote,
    required this.note,
    required this.author,
    required this.commentAt,
    required this.commentCount,
    required this.enabled,
    required this.onTap,
  });

  final bool hasNote;
  final String? note;
  final SubtaskCommenter? author;
  final String? commentAt;
  final int commentCount;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    if (!hasNote) {
      return Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(8),
          child: const Padding(
            padding: EdgeInsets.symmetric(vertical: 2, horizontal: 2),
            child: Icon(
              Icons.sticky_note_2_rounded,
              size: 13,
              color: AppColors.textMuted,
            ),
          ),
        ),
      );
    }

    if (author == null) {
      // Has a note/comments, but no author stamped on it yet (older item,
      // written before this field existed server-side) — keep the old
      // compact icon+count rather than lose the indicator entirely.
      return Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 2),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.sticky_note_2_rounded,
                  size: 13,
                  color: AppColors.warning,
                ),
                if (commentCount > 0) ...[
                  const SizedBox(width: 4),
                  Text(
                    '$commentCount',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      );
    }

    final timeLabel = _commentAtLabel(commentAt);
    final author_ = author!;

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.9)),
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: enabled ? onTap : null,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(6, 6, 10, 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                UserAvatar(
                  user: AuthUser(
                    id: author_.id,
                    email: '',
                    fullName: author_.name,
                    avatarUrl: author_.avatarUrl,
                  ),
                  size: 22,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              author_.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF334155),
                              ),
                            ),
                          ),
                          if (commentCount > 0) ...[
                            const SizedBox(width: 4),
                            _CommentCountBadge(count: commentCount),
                          ],
                          const SizedBox(width: 2),
                          const Icon(
                            Icons.chevron_right_rounded,
                            size: 14,
                            color: AppColors.textMuted,
                          ),
                        ],
                      ),
                      if (timeLabel != null) ...[
                        const SizedBox(height: 1),
                        Text(
                          timeLabel,
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        '"$note"',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: Color(0xFF475569),
                          height: 1.3,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A small comment-count badge shaped like a speech bubble — white fill with
/// a colored outline (built from two stacked glyphs, since an Icon can't
/// have separate fill/stroke colors) and the count centered inside.
class _CommentCountBadge extends StatelessWidget {
  const _CommentCountBadge({required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 22,
      height: 20,
      child: Stack(
        alignment: Alignment.center,
        children: [
          const Icon(
            Icons.chat_bubble_rounded,
            size: 20,
            color: AppColors.warning,
          ),
          const Icon(
            Icons.chat_bubble_rounded,
            size: 15,
            color: Colors.white,
          ),
          Positioned(
            top: 1,
            child: Text(
              '$count',
              style: const TextStyle(
                fontSize: 9,
                fontWeight: FontWeight.w700,
                color: AppColors.warning,
                height: 1,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Read-only card for a projected upcoming run (not yet a real task).
class _ProjectedRunCard extends StatelessWidget {
  const _ProjectedRunCard({required this.run});

  final _ProjectedRun run;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.85)),
      ),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: _priorityColor(run.priority).withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              Icons.schedule_rounded,
              size: 18,
              color: _priorityColor(run.priority).withValues(alpha: 0.75),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  run.title,
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.textSecondary,
                      ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Upcoming · ${_cadenceLabel(run.repeatType)}',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: AppColors.textMuted,
                      ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Checklist appears once this run is generated, closer to its date.',
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: AppColors.textMuted,
                        fontStyle: FontStyle.italic,
                      ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.label, required this.color, required this.icon});

  final String label;
  final Color color;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 11, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
