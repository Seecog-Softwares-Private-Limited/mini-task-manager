import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../shared/widgets/app_widgets.dart';
import '../auth/session_controller.dart';
import '../projects/projects_providers.dart';
import 'recurring_planner_sheet.dart';
import 'recurring_providers.dart';

class RecurringSeriesTab extends ConsumerWidget {
  const RecurringSeriesTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final projectsAsync = ref.watch(projectsProvider);
    final projectId = ref.watch(recurringSelectedProjectIdProvider);
    final templatesAsync = ref.watch(recurringTemplatesProvider);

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
              'Create a project first, then add recurring planners for it here.',
          icon: Icons.folder_off_outlined,
        ),
      );
    }

    if (projectId == null) {
      return const Padding(
        padding: EdgeInsets.all(AppSpacing.lg),
        child: EmptyState(
          title: 'Select a project',
          message: 'Choose a project above to view its recurring planners.',
          icon: Icons.folder_open_outlined,
        ),
      );
    }

    return templatesAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (error, _) {
        final isNetwork = error is ApiException && error.isNetwork;
        return Center(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                EmptyState(
                  title: 'Series unavailable',
                  message: userFacingError(error),
                  icon: Icons.library_books_outlined,
                ),
                if (isNetwork) ...[
                  const SizedBox(height: AppSpacing.md),
                  PrimaryButton(
                    label: 'Retry',
                    expand: false,
                    onPressed: () => ref.invalidate(recurringTemplatesProvider),
                  ),
                ],
              ],
            ),
          ),
        );
      },
      data: (templates) {
        if (templates.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const EmptyState(
                    title: 'No recurring planners',
                    message:
                        'Add a planner series for this project. It stays in Planner and won’t show on Tasks. '
                        'Use the "Add planner" button below to create one.',
                    icon: Icons.event_repeat_rounded,
                  ),
                ],
              ),
            ),
          );
        }

        return RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(recurringTemplatesProvider);
            await ref.read(recurringTemplatesProvider.future);
          },
          child: ListView.separated(
            // Bottom inset clears the "Add planner" FAB (the only tab
            // that still shows it) so the last card's Pause/Open-planner
            // row is never hidden behind it.
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.md,
              AppSpacing.md,
              AppSpacing.md,
              100,
            ),
            itemCount: templates.length,
            separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final template = templates[index];
              final next = DateTime.tryParse(template.nextDueDate);
              final nextLabel = next != null
                  ? DateFormat('MMM d').format(next.toLocal())
                  : '—';

              return SurfaceCard(
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => showRecurringPlannerSheet(
                    context: context,
                    ref: ref,
                    template: template,
                    projectId: projectId,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              template.title,
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                          ),
                          StatusChip(
                            label: template.isPaused
                                ? 'Paused'
                                : template.repeatType,
                            color: template.isPaused
                                ? AppColors.warning
                                : AppColors.violet,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        'Next: $nextLabel · ${template.completed}/${template.generatedCount} done',
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                      if (template.completionHealth != null) ...[
                        const SizedBox(height: AppSpacing.xs),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Health ${(template.completionHealth! * 100).round()}%',
                              style: Theme.of(context)
                                  .textTheme
                                  .labelMedium
                                  ?.copyWith(color: AppColors.sky),
                            ),
                            const SizedBox(width: 4),
                            GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => _showHealthInfo(context),
                              child: const Icon(
                                Icons.info_outline_rounded,
                                size: 14,
                                color: AppColors.sky,
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: AppSpacing.sm),
                      Row(
                        children: [
                          if (template.isPaused)
                            TextButton(
                              onPressed: () async {
                                final orgId =
                                    ref.read(sessionControllerProvider).orgId;
                                if (orgId == null) return;
                                await ref
                                    .read(recurringRepositoryProvider)
                                    .resumeTemplate(
                                      templateId: template.id,
                                      organizationId: orgId,
                                    );
                                ref.invalidate(recurringTemplatesProvider);
                              },
                              child: const Text('Resume'),
                            )
                          else
                            TextButton(
                              onPressed: () async {
                                final orgId =
                                    ref.read(sessionControllerProvider).orgId;
                                if (orgId == null) return;
                                await ref
                                    .read(recurringRepositoryProvider)
                                    .pauseTemplate(
                                      templateId: template.id,
                                      organizationId: orgId,
                                    );
                                ref.invalidate(recurringTemplatesProvider);
                              },
                              child: const Text('Pause'),
                            ),
                          const Spacer(),
                          Text(
                            'Open planner',
                            style: Theme.of(context)
                                .textTheme
                                .labelMedium
                                ?.copyWith(
                                  color: AppColors.primary,
                                  fontWeight: FontWeight.w600,
                                ),
                          ),
                          Icon(
                            Icons.chevron_right_rounded,
                            color: AppColors.primary,
                            size: 20,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        );
      },
    );
  }
}

/// Shown when a series card's "Health %" info icon is tapped — the metric has
/// no other explanation on screen.
void _showHealthInfo(BuildContext context) {
  showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('What is "Health %"?'),
      content: const Text(
        'Lifetime completion rate — of every run this series has ever '
        'generated, the percentage marked Completed. It is not a rolling '
        "window, so a series that's been quiet lately can still show a "
        'high, stale-looking number.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(),
          child: const Text('Got it'),
        ),
      ],
    ),
  );
}
