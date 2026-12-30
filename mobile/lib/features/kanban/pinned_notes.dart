import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/preferences/app_preferences.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/icon_tones.dart';
import '../../core/utils/calendar_date.dart';
import '../../data/models/pinned_task.dart';
import '../../data/models/task.dart';

const _collapsedKey = 'mini_tm_pinned_notes_collapsed';
const _noteMaxLength = 280;

typedef PinnedNote = ({PinnedTask pin, Task task});
typedef PinUpdate = void Function(
  String taskId, {
  String? note,
  PinColor? color,
});

extension on PinColor {
  /// Paper colour in light and dark mode, then the swatch.
  (Color, Color, Color) get _colors => switch (this) {
        PinColor.yellow => (
            const Color(0xFFFEF0A5),
            const Color(0xFF4A3D10),
            const Color(0xFFE0AC00),
          ),
        PinColor.pink => (
            const Color(0xFFFDD9E2),
            const Color(0xFF4D1F2E),
            const Color(0xFFE0587D),
          ),
        PinColor.blue => (
            const Color(0xFFD3EAFD),
            const Color(0xFF15395A),
            const Color(0xFF2F8FDC),
          ),
        PinColor.green => (
            const Color(0xFFD3F2DC),
            const Color(0xFF17432A),
            const Color(0xFF2F9E57),
          ),
      };

  Color paper(BuildContext context) =>
      _isDark(context) ? _colors.$2 : _colors.$1;

  Color get swatch => _colors.$3;
}

bool _isDark(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark;

Color _ink(BuildContext context) =>
    _isDark(context) ? const Color(0xFFFBF6E6) : const Color(0xFF292211);

Color _softInk(BuildContext context) =>
    _isDark(context) ? const Color(0xFFDDD5BD) : const Color(0xFF574D36);

String _title(Task task) =>
    task.title.trim().isEmpty ? 'Untitled task' : task.title.trim();

/// Row of the user's private sticky notes above the board. Mirrors web
/// `PinnedNotes`; on phones a note is written in a sheet, above the keyboard.
class PinnedNotes extends ConsumerStatefulWidget {
  const PinnedNotes({
    super.key,
    required this.notes,
    required this.compact,
    required this.filterOn,
    required this.onFilterChanged,
    required this.canMarkDone,
    required this.onOpen,
    required this.onUnpin,
    required this.onMarkDone,
    required this.onUpdate,
    required this.onReorder,
  });

  final List<PinnedNote> notes;

  /// Show one line only, whatever the user chose.
  final bool compact;
  final bool filterOn;
  final ValueChanged<bool> onFilterChanged;
  final bool Function(Task task) canMarkDone;
  final ValueChanged<Task> onOpen;
  final ValueChanged<PinnedNote> onUnpin;
  final ValueChanged<PinnedNote> onMarkDone;
  final PinUpdate onUpdate;
  final ValueChanged<List<String>> onReorder;

  @override
  ConsumerState<PinnedNotes> createState() => _PinnedNotesState();
}

class _PinnedNotesState extends ConsumerState<PinnedNotes> {
  late bool _collapsed =
      ref.read(sharedPreferencesProvider).getBool(_collapsedKey) ?? false;

  void _toggleCollapsed() {
    setState(() => _collapsed = !_collapsed);
    ref.read(sharedPreferencesProvider).setBool(_collapsedKey, _collapsed);
  }

  void _editNote(PinnedNote note) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => _NoteEditor(
        title: _title(note.task),
        pin: note.pin,
        onSave: (text, color) {
          if (text == note.pin.note && color == note.pin.color) return;
          widget.onUpdate(note.pin.taskId, note: text, color: color);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context)
        .textTheme
        .bodySmall
        ?.copyWith(color: AppColors.textMuted);
    final notes = widget.notes;
    final collapsed = _collapsed || widget.compact;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: AppSpacing.md, top: 4),
          child: Row(
            children: [
              const ToneIcon(
                Icons.push_pin_rounded,
                tone: IconTone.amber,
                size: 16,
              ),
              const SizedBox(width: 6),
              Text('Pinned', style: Theme.of(context).textTheme.labelLarge),
              const SizedBox(width: AppSpacing.xs),
              if (notes.isEmpty)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(0, 6, 16, 6),
                    child: Text(
                      'Tap the pin on a task to stick it here. Only you see your pins.',
                      style: muted,
                    ),
                  ),
                )
              else ...[
                Expanded(
                  child: collapsed
                      ? _chips(context)
                      : Text(
                          'Only you see these',
                          style: muted,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                ),
                IconButton(
                  tooltip: widget.filterOn
                      ? 'Show all tasks'
                      : 'Show only pinned tasks',
                  isSelected: widget.filterOn,
                  visualDensity: VisualDensity.compact,
                  onPressed: () => widget.onFilterChanged(!widget.filterOn),
                  icon: ToneIcon(
                    widget.filterOn
                        ? Icons.filter_alt_rounded
                        : Icons.filter_alt_outlined,
                    tone: IconTone.amber,
                    size: 20,
                  ),
                ),
                if (!widget.compact)
                  IconButton(
                    tooltip: collapsed ? 'Expand notes' : 'Collapse notes',
                    visualDensity: VisualDensity.compact,
                    onPressed: _toggleCollapsed,
                    icon: Icon(
                      collapsed
                          ? Icons.expand_more_rounded
                          : Icons.expand_less_rounded,
                      color: AppColors.textMuted,
                    ),
                  ),
              ],
            ],
          ),
        ),
        if (notes.isNotEmpty && !collapsed)
          SizedBox(
            // Grows with the phone's text size so nothing is cut off.
            height: 24 + MediaQuery.textScalerOf(context).scale(124),
            child: ReorderableListView.builder(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              itemCount: notes.length,
              proxyDecorator: (child, _, __) =>
                  Material(color: Colors.transparent, child: child),
              onReorderItem: (from, to) {
                final ids = [for (final note in notes) note.pin.taskId];
                ids.insert(to, ids.removeAt(from));
                widget.onReorder(ids);
              },
              itemBuilder: (context, index) {
                final note = notes[index];
                return _StickyNote(
                  key: ValueKey(note.pin.taskId),
                  note: note,
                  tilt: const [-0.017, 0.014, -0.01][index % 3],
                  onOpen: () => widget.onOpen(note.task),
                  onEdit: () => _editNote(note),
                  onUnpin: () => widget.onUnpin(note),
                  onMarkDone: widget.canMarkDone(note.task)
                      ? () => widget.onMarkDone(note)
                      : null,
                );
              },
            ),
          ),
      ],
    );
  }

  Widget _chips(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final note in widget.notes)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: Material(
                color: note.pin.color.paper(context),
                borderRadius: BorderRadius.circular(6),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => widget.onOpen(note.task),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 160),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 7,
                      ),
                      child: Text(
                        _title(note.task),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: _ink(context),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _StickyNote extends StatelessWidget {
  const _StickyNote({
    super.key,
    required this.note,
    required this.tilt,
    required this.onOpen,
    required this.onEdit,
    required this.onUnpin,
    required this.onMarkDone,
  });

  final PinnedNote note;
  final double tilt;
  final VoidCallback onOpen;
  final VoidCallback onEdit;
  final VoidCallback onUnpin;
  final VoidCallback? onMarkDone;

  @override
  Widget build(BuildContext context) {
    final (:pin, :task) = note;
    final ink = _ink(context);
    final soft = _softInk(context);
    final due = parseCalendarDate(task.dueDate);
    final overdue = isCalendarDateBeforeToday(task.dueDate);
    final priority = task.priority.trim();
    final small = TextStyle(
      fontSize: 11,
      fontWeight: FontWeight.w500,
      color: soft,
    );

    return Padding(
      padding: const EdgeInsets.fromLTRB(6, 12, 6, 12),
      child: Transform.rotate(
        angle: tilt,
        child: SizedBox(
          width: 212,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Positioned.fill(
                child: Material(
                  color: pin.color.paper(context),
                  elevation: 3,
                  shadowColor: const Color(0x66403010),
                  borderRadius: const BorderRadius.only(
                    topLeft: Radius.circular(3),
                    topRight: Radius.circular(3),
                    bottomLeft: Radius.circular(3),
                    bottomRight: Radius.circular(12),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      InkWell(
                        onTap: onOpen,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 14, 12, 4),
                          child: Text(
                            _title(task),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: ink,
                            ),
                          ),
                        ),
                      ),
                      Expanded(
                        child: Semantics(
                          button: true,
                          label: 'Edit note',
                          child: InkWell(
                            onTap: onEdit,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 2,
                              ),
                              child: Text(
                                pin.note.trim().isEmpty
                                    ? 'Write a reminder…'
                                    : pin.note.trim(),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12,
                                  height: 1.3,
                                  color: pin.note.trim().isEmpty ? soft : ink,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(12, 0, 4, 2),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text.rich(
                                TextSpan(
                                  children: [
                                    if (due != null)
                                      TextSpan(
                                        text:
                                            '${overdue ? 'Overdue' : 'Due'} ${DateFormat('MMM d').format(due)}  ',
                                        style: overdue
                                            ? TextStyle(
                                                fontWeight: FontWeight.w700,
                                                color: ink,
                                              )
                                            : null,
                                      ),
                                    if (due == null && priority.isNotEmpty)
                                      TextSpan(
                                        text:
                                            '${priority[0].toUpperCase()}${priority.substring(1).toLowerCase()}  ',
                                      ),
                                    if (task.subtasks.isNotEmpty)
                                      TextSpan(
                                        text:
                                            '✓ ${task.completedSubtasks}/${task.subtasks.length}',
                                      ),
                                  ],
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: small,
                              ),
                            ),
                            if (onMarkDone != null)
                              TextButton(
                                onPressed: onMarkDone,
                                style: TextButton.styleFrom(
                                  foregroundColor: ink,
                                  minimumSize: const Size(48, 36),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                  ),
                                  tapTargetSize:
                                      MaterialTapTargetSize.shrinkWrap,
                                  textStyle: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                child: const Text('Done'),
                              )
                            else
                              const SizedBox(height: 36),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              // The pin's head sticks out above the note; its touch area
              // reaches down into it.
              Positioned(
                top: -8,
                right: 0,
                child: Semantics(
                  button: true,
                  label: 'Unpin ${_title(task)}',
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: onUnpin,
                    child: Container(
                      width: 40,
                      height: 40,
                      alignment: const Alignment(0, -0.6),
                      child: Container(
                        width: 16,
                        height: 16,
                        decoration: const BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            center: Alignment(-0.3, -0.4),
                            colors: [
                              Color(0xFFFF9AA2),
                              Color(0xFFD92F3F),
                              Color(0xFFB3202F),
                            ],
                            stops: [0, 0.5, 1],
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: Color(0x4D000000),
                              blurRadius: 3,
                              offset: Offset(1, 3),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Note text and colour. Saves when the sheet closes, however it is closed.
class _NoteEditor extends StatefulWidget {
  const _NoteEditor({
    required this.title,
    required this.pin,
    required this.onSave,
  });

  final String title;
  final PinnedTask pin;
  final void Function(String note, PinColor color) onSave;

  @override
  State<_NoteEditor> createState() => _NoteEditorState();
}

class _NoteEditorState extends State<_NoteEditor> {
  late final _text = TextEditingController(text: widget.pin.note);
  late PinColor _color = widget.pin.color;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ink = _ink(context);
    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) widget.onSave(_text.text.trim(), _color);
      },
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          AppSpacing.md,
          0,
          AppSpacing.md,
          AppSpacing.md + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: AppSpacing.sm),
            TextField(
              controller: _text,
              autofocus: true,
              minLines: 3,
              maxLines: 6,
              maxLength: _noteMaxLength,
              textCapitalization: TextCapitalization.sentences,
              style: TextStyle(color: ink),
              decoration: InputDecoration(
                hintText: 'Write a reminder…',
                hintStyle: TextStyle(color: _softInk(context)),
                filled: true,
                fillColor: _color.paper(context),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            Row(
              children: [
                for (final color in PinColor.values)
                  Semantics(
                    button: true,
                    selected: color == _color,
                    label: 'Make note ${color.name}',
                    child: InkResponse(
                      onTap: () => setState(() => _color = color),
                      radius: 22,
                      child: SizedBox.square(
                        dimension: 44,
                        child: Center(
                          child: Container(
                            width: 26,
                            height: 26,
                            decoration: BoxDecoration(
                              color: color.swatch,
                              shape: BoxShape.circle,
                            ),
                            child: color == _color
                                ? const Icon(
                                    Icons.check_rounded,
                                    size: 16,
                                    color: Colors.white,
                                  )
                                : null,
                          ),
                        ),
                      ),
                    ),
                  ),
                const Spacer(),
                FilledButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('Save'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
