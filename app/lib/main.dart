import 'package:material_ui/material_ui.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api_client.dart';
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

class TazoApp extends StatefulWidget {
  const TazoApp({super.key, this.firebaseInitError, this.api, this.storage});
  final String? firebaseInitError;
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<TazoApp> createState() => _TazoAppState();
}

class _TazoAppState extends State<TazoApp> {
  bool _checkingSession = true;
  Widget _home = const SizedBox.shrink();

  @override
  void initState() {
    super.initState();
    _checkSession();
  }

  Future<void> _checkSession() async {
    final storage = widget.storage ?? const FlutterSecureStorage();
    final token = await storage.read(key: 'session_token');
    if (token != null && token.isNotEmpty) {
      try {
        await (widget.api ?? ApiClient()).get('/users/me', token: token);
        if (!mounted) return;
        setState(() {
          _home = ChatListScreen(api: widget.api, storage: storage);
          _checkingSession = false;
        });
        return;
      } catch (_) {}
    }
    if (!mounted) return;
    setState(() {
      _home = LoginScreen(
        api: widget.api,
        storage: storage,
        initialError: widget.firebaseInitError,
      );
      _checkingSession = false;
    });
  }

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
      home: _checkingSession
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : _home,
    );
  }
}
