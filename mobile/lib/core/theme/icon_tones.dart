import 'package:flutter/material.dart';

/// Shared icon colours, matching web `icon-tones.ts`. Each action keeps one
/// colour everywhere it appears.
enum IconTone {
  violet(Color(0xFF7C3AED), Color(0xFFA78BFA)),
  sky(Color(0xFF0284C7), Color(0xFF38BDF8)),
  blue(Color(0xFF2563EB), Color(0xFF60A5FA)),
  indigo(Color(0xFF4F46E5), Color(0xFF818CF8)),
  teal(Color(0xFF0D9488), Color(0xFF2DD4BF)),
  emerald(Color(0xFF059669), Color(0xFF34D399)),
  amber(Color(0xFFD97706), Color(0xFFFBBF24)),
  rose(Color(0xFFE11D48), Color(0xFFFB7185)),
  fuchsia(Color(0xFFC026D3), Color(0xFFE879F9));

  const IconTone(this._light, this._dark);

  final Color _light;
  final Color _dark;

  Color of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? _dark : _light;
}

/// Icon in one of the shared colours. Greys out inside a disabled button.
class ToneIcon extends StatelessWidget {
  const ToneIcon(
    this.icon, {
    super.key,
    required this.tone,
    this.size = 18,
    this.enabled = true,
  });

  final IconData icon;
  final IconTone tone;
  final double size;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return Icon(
      icon,
      size: size,
      color: enabled ? tone.of(context) : Theme.of(context).disabledColor,
    );
  }
}

/// Icon on a soft tinted tile.
class ToneIconTile extends StatelessWidget {
  const ToneIconTile(
    this.icon, {
    super.key,
    required this.tone,
    this.size = 36,
    this.busy = false,
  });

  final IconData icon;
  final IconTone tone;
  final double size;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final color = tone.of(context);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            color.withValues(alpha: 0.2),
            color.withValues(alpha: 0.07),
          ],
        ),
        borderRadius: BorderRadius.circular(size * 0.28),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: busy
          ? SizedBox.square(
              dimension: size * 0.45,
              child: CircularProgressIndicator(strokeWidth: 2, color: color),
            )
          : Icon(icon, size: size * 0.52, color: color),
    );
  }
}

/// Tappable [ToneIconTile] with a finger-sized touch area.
class ToneIconButton extends StatelessWidget {
  const ToneIconButton(
    this.icon, {
    super.key,
    required this.tone,
    required this.tooltip,
    required this.onPressed,
    this.busy = false,
  });

  final IconData icon;
  final IconTone tone;
  final String tooltip;
  final VoidCallback? onPressed;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      onPressed: busy ? null : onPressed,
      padding: EdgeInsets.zero,
      visualDensity: VisualDensity.compact,
      constraints: const BoxConstraints.tightFor(width: 40, height: 40),
      icon: Opacity(
        opacity: onPressed == null && !busy ? 0.4 : 1,
        child: ToneIconTile(icon, tone: tone, size: 32, busy: busy),
      ),
    );
  }
}
