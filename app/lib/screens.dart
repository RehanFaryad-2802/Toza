import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../api_client.dart';
import '../error_banner.dart';

const countryCodes = <String>['+1', '+44', '+92', '+971', '+966'];

class PhoneEntryScreen extends StatefulWidget {
  const PhoneEntryScreen({super.key, this.api, this.storage});
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<PhoneEntryScreen> createState() => _PhoneEntryScreenState();
}

class _PhoneEntryScreenState extends State<PhoneEntryScreen> {
  String _countryCode = '+1';
  final _number = TextEditingController();
  String _error = '';
  bool _loading = false;

  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final digits = _number.text.replaceAll(RegExp(r'\D'), '');
    if (digits.isEmpty) {
      setState(() => _error = 'Enter your phone number.');
      return;
    }

    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      await (widget.api ?? ApiClient()).post('/auth/phone-code', {
        'phone': '$_countryCode$digits',
      });
      if (!mounted) return;
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => CodeEntryScreen(
            phone: '$_countryCode$digits',
            api: widget.api,
            storage: widget.storage,
          ),
        ),
      );
    } catch (error) {
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Phone number')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ErrorBanner(message: _error),
                Row(
                  children: [
                    SizedBox(
                      width: 128,
                      child: DropdownButtonFormField<String>(
                        key: const Key('country-code'),
                        initialValue: _countryCode,
                        decoration: const InputDecoration(
                          labelText: 'Country',
                          border: OutlineInputBorder(),
                        ),
                        items: countryCodes
                            .map(
                              (code) => DropdownMenuItem(
                                value: code,
                                child: Text(code),
                              ),
                            )
                            .toList(),
                        onChanged: (value) {
                          if (value != null) {
                            setState(() => _countryCode = value);
                          }
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        key: const Key('phone-number'),
                        controller: _number,
                        keyboardType: TextInputType.phone,
                        inputFormatters: [
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: InputDecoration(
                          prefixText: '$_countryCode ',
                          labelText: 'Phone number',
                          border: const OutlineInputBorder(),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    key: const Key('send-code'),
                    onPressed: _loading ? null : _sendCode,
                    child: Text(_loading ? 'Sending...' : 'Send code'),
                  ),
                ),
                TextButton(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => LoginScreen(
                          api: widget.api,
                          storage: widget.storage,
                        ),
                      ),
                    );
                  },
                  child: const Text('I already have an account'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class CodeEntryScreen extends StatefulWidget {
  const CodeEntryScreen({
    super.key,
    required this.phone,
    this.api,
    this.storage,
  });
  final String phone;
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<CodeEntryScreen> createState() => _CodeEntryScreenState();
}

class _CodeEntryScreenState extends State<CodeEntryScreen> {
  final _code = TextEditingController();
  String _error = '';
  bool _loading = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _verify() async {
    if (!RegExp(r'^\d{6}$').hasMatch(_code.text)) {
      setState(() => _error = 'Enter the 6-digit code.');
      return;
    }

    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      await (widget.api ?? ApiClient()).post('/auth/firebase', {
        'idToken': _code.text,
        'phone': widget.phone,
      });
      if (!mounted) return;
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => AccountSetupScreen(
            phone: widget.phone,
            api: widget.api,
            storage: widget.storage,
          ),
        ),
      );
    } catch (error) {
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify code')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ErrorBanner(message: _error),
                Text('Code sent to ${widget.phone}'),
                const SizedBox(height: 16),
                TextField(
                  key: const Key('verification-code'),
                  controller: _code,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  textAlign: TextAlign.center,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(
                    labelText: '6-digit code',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    key: const Key('verify-code'),
                    onPressed: _loading ? null : _verify,
                    child: Text(_loading ? 'Checking...' : 'Verify'),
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

class AccountSetupScreen extends StatefulWidget {
  const AccountSetupScreen({
    super.key,
    required this.phone,
    this.api,
    this.storage,
  });
  final String phone;
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<AccountSetupScreen> createState() => _AccountSetupScreenState();
}

class _AccountSetupScreenState extends State<AccountSetupScreen> {
  final _username = TextEditingController();
  final _password = TextEditingController();
  String _error = '';
  bool _loading = false;

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _register() async {
    final username = _username.text.trim();
    if (!RegExp(r'^[A-Za-z0-9_]{3,20}$').hasMatch(username)) {
      setState(
        () => _error = 'Username must be 3-20 letters, numbers or underscores.',
      );
      return;
    }
    if (_password.text.length < 8) {
      setState(() => _error = 'Password must be at least 8 characters.');
      return;
    }

    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      final response = await (widget.api ?? ApiClient()).post(
        '/auth/register',
        {
          'username': username,
          'displayName': username,
          'password': _password.text,
          'phone': widget.phone,
        },
      );
      final token = response['token'];
      if (token is String) {
        await (widget.storage ?? const FlutterSecureStorage()).write(
          key: 'session_token',
          value: token,
        );
      }
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const ChatListScreen()),
      );
    } catch (error) {
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create account')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ErrorBanner(message: _error),
                TextField(
                  key: const Key('signup-username'),
                  controller: _username,
                  decoration: const InputDecoration(
                    labelText: 'Username',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('signup-password'),
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    key: const Key('create-account'),
                    onPressed: _loading ? null : _register,
                    child: Text(_loading ? 'Creating...' : 'Create account'),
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

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, this.api, this.storage});
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _username = TextEditingController();
  final _password = TextEditingController();
  String _error = '';
  bool _loading = false;

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      final response = await (widget.api ?? ApiClient()).post('/auth/login', {
        'username': _username.text.trim(),
        'password': _password.text,
      });
      final token = response['token'];
      if (token is String) {
        await (widget.storage ?? const FlutterSecureStorage()).write(
          key: 'session_token',
          value: token,
        );
      }
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const ChatListScreen()),
      );
    } catch (error) {
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Log in')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ErrorBanner(message: _error),
                TextField(
                  key: const Key('username'),
                  controller: _username,
                  decoration: const InputDecoration(
                    labelText: 'Username',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('password'),
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    key: const Key('login'),
                    onPressed: _loading ? null : _login,
                    child: Text(_loading ? 'Logging in...' : 'Log in'),
                  ),
                ),
                TextButton(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => PhoneEntryScreen(
                          api: widget.api,
                          storage: widget.storage,
                        ),
                      ),
                    );
                  },
                  child: const Text('Create account'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class ChatListScreen extends StatelessWidget {
  const ChatListScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final chats = const [
      ('Family', 'Dinner at 7'),
      ('Ahmed', 'See you soon'),
      ('Work team', 'Meeting moved'),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Chats')),
      body: ListView.separated(
        key: const Key('chat-list'),
        itemCount: chats.length,
        separatorBuilder: (_, _) => const Divider(height: 1),
        itemBuilder: (context, index) {
          final chat = chats[index];
          return ListTile(
            leading: CircleAvatar(child: Text(chat.$1.substring(0, 1))),
            title: Text(chat.$1),
            subtitle: Text(chat.$2),
          );
        },
      ),
    );
  }
}
