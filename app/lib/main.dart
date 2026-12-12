import 'package:material_ui/material_ui.dart';
import 'package:firebase_core/firebase_core.dart';

import 'screens.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  String? firebaseInitError;
  try {
    await Firebase.initializeApp();
  } catch (error, stackTrace) {
    debugPrint('step=firebase-init-failed');
    debugPrint('error: $error');
    debugPrint('stackTrace:\n$stackTrace');
    firebaseInitError = error.toString();
  }
  runApp(TazoApp(firebaseInitError: firebaseInitError));
}

class TazoApp extends StatelessWidget {
  const TazoApp({super.key, this.firebaseInitError});
  final String? firebaseInitError;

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
      home: PhoneEntryScreen(initialError: firebaseInitError),
    );
  }
}
