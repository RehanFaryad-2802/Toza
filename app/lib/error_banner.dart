import 'package:material_ui/material_ui.dart';

// All server and network errors use this one red banner.
class ErrorBanner extends StatelessWidget {
  const ErrorBanner({super.key, required this.message});
  final String message;

  @override
  Widget build(BuildContext context) {
    if (message.isEmpty) return const SizedBox.shrink();
    return Container(
      key: const Key('error-banner'),
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      color: Colors.red.shade700,
      child: Text(message, style: const TextStyle(color: Colors.white)),
    );
  }
}
