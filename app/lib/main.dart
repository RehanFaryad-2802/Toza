import 'package:material_ui/material_ui.dart';

import 'screens.dart';

void main() {
  runApp(const TazoApp());
}

class TazoApp extends StatelessWidget {
  const TazoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Tazo',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF166B68)),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF166B68),
          brightness: Brightness.dark,
        ),
      ),
      home: const PhoneEntryScreen(),
    );
  }
}
