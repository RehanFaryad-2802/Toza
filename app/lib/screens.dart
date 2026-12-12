import 'dart:io' show Platform;

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:socket_io_client/socket_io_client.dart' as socket_io;

import '../api_client.dart';
import '../config.dart';
import '../error_banner.dart';

const countryCodes = <String>['+1', '+44', '+92', '+971', '+966'];

String phoneAuthFailureMessage(Object error) {
  if (error is FirebaseAuthException) {
    switch (error.code) {
      case 'invalid-verification-code':
      case 'invalid-sms-code':
        return 'The code is wrong. Check the 6-digit code and try again.';
      case 'session-expired':
      case 'code-expired':
        return 'The code has expired. Request a new code.';
      case 'too-many-requests':
        return 'Too many tries. Wait and try again later.';
      case 'network-request-failed':
        return 'The network is down. Check your connection and try again.';
      case 'invalid-credential':
        return 'The code could not be confirmed. Request a new code.';
      default:
        final message = error.message?.trim();
        return message == null || message.isEmpty
            ? error.code
            : '${error.code}: $message';
    }
  }
  if (error is ApiException &&
      (error.message.contains('invalid or expired') ||
          error.message.contains('token') ||
          error.message.contains('token verification'))) {
    return 'The Firebase token was rejected. Request a new code.';
  }
  if (error is ApiException) {
    return error.message;
  }
  return 'Phone sign-in failed. Check your network and try again.';
}

class PhoneEntryScreen extends StatefulWidget {
  const PhoneEntryScreen({
    super.key,
    this.api,
    this.storage,
    this.initialError,
  });
  final ApiClient? api;
  final FlutterSecureStorage? storage;
  final String? initialError;

  @override
  State<PhoneEntryScreen> createState() => _PhoneEntryScreenState();
}

class _PhoneEntryScreenState extends State<PhoneEntryScreen> {
  String _countryCode = '+1';
  final _number = TextEditingController();
  late String _error = widget.initialError ?? '';
  bool _loading = false;

  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  Future<void> _confirmCredential(
    PhoneAuthCredential credential,
    String phone,
  ) async {
    try {
      debugPrint('step=confirm-phone-code');
      final result = await FirebaseAuth.instance.signInWithCredential(
        credential,
      );
      final user = result.user;
      if (user == null) {
        throw FirebaseAuthException(
          code: 'invalid-credential',
          message: 'Firebase did not return a confirmed user.',
        );
      }
      debugPrint('step=get-phone-id-token');
      final idToken = await user.getIdToken();
      if (idToken == null || idToken.isEmpty) {
        throw FirebaseAuthException(
          code: 'invalid-credential',
          message: 'Firebase did not return an ID token.',
        );
      }
      debugPrint('step=send-phone-id-token-to-server');
      await (widget.api ?? ApiClient()).post('/auth/firebase', {
        'idToken': idToken,
      });
      if (!mounted) return;
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => AccountSetupScreen(
            phone: phone,
            api: widget.api,
            storage: widget.storage,
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = phoneAuthFailureMessage(error));
    }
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
      debugPrint('step=request-phone-code');
      await (widget.api ?? ApiClient()).post('/auth/phone-code', {
        'phone': '$_countryCode$digits',
      });
      if (!mounted) return;

      if (Platform.isWindows) {
        debugPrint('step=windows-phone-sign-in-unavailable');
        Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => CodeEntryScreen(
              phone: '$_countryCode$digits',
              api: widget.api,
              storage: widget.storage,
              windowsPhoneSignInUnavailable: true,
            ),
          ),
        );
        return;
      }

      if (Firebase.apps.isEmpty) {
        setState(
          () =>
              _error = 'Phone sign-in is not configured for this Android app.',
        );
        return;
      }

      debugPrint('step=start-firebase-phone-verification');
      await FirebaseAuth.instance.verifyPhoneNumber(
        phoneNumber: '$_countryCode$digits',
        verificationCompleted: (credential) async {
          debugPrint('step=firebase-verification-completed');
          await _confirmCredential(credential, '$_countryCode$digits');
        },
        verificationFailed: (error) {
          debugPrint(
            'firebase-phone-verification-failed code=${error.code} '
            'message=${error.message}',
          );
          if (!mounted) return;
          setState(() => _error = phoneAuthFailureMessage(error));
        },
        codeSent: (verificationId, resendToken) {
          if (!mounted) return;
          Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => CodeEntryScreen(
                phone: '$_countryCode$digits',
                api: widget.api,
                storage: widget.storage,
                verificationId: verificationId,
              ),
            ),
          );
        },
        codeAutoRetrievalTimeout: (_) {
          debugPrint('step=firebase-code-auto-retrieval-timeout');
        },
      );
    } catch (error, stackTrace) {
      debugPrint('error: $error');
      debugPrint('stackTrace:\n$stackTrace');
      if (error is FirebaseAuthException) {
        debugPrint(
          'firebase-phone-request-failed code=${error.code} '
          'message=${error.message}',
        );
      }
      if (!mounted) return;
      setState(() => _error = phoneAuthFailureMessage(error));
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
    this.verificationId,
    this.windowsPhoneSignInUnavailable = false,
  });
  final String phone;
  final ApiClient? api;
  final FlutterSecureStorage? storage;
  final String? verificationId;
  final bool windowsPhoneSignInUnavailable;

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
      if (widget.windowsPhoneSignInUnavailable) {
        throw StateError(
          'Windows does not support Firebase phone sign-in. Use the Android app route.',
        );
      }
      if (widget.verificationId == null || widget.verificationId!.isEmpty) {
        throw StateError(
          'Phone confirmation is unavailable. Request a new code on Android.',
        );
      }

      debugPrint('step=confirm-phone-code');
      final credential = PhoneAuthProvider.credential(
        verificationId: widget.verificationId!,
        smsCode: _code.text,
      );
      final result = await FirebaseAuth.instance.signInWithCredential(
        credential,
      );
      final user = result.user;
      if (user == null) {
        throw FirebaseAuthException(
          code: 'invalid-credential',
          message: 'Firebase did not return a confirmed user.',
        );
      }

      debugPrint('step=get-phone-id-token');
      final idToken = await user.getIdToken();
      if (idToken == null || idToken.isEmpty) {
        throw FirebaseAuthException(
          code: 'invalid-credential',
          message: 'Firebase did not return an ID token.',
        );
      }

      debugPrint('step=send-phone-id-token-to-server');
      await (widget.api ?? ApiClient()).post('/auth/firebase', {
        'idToken': idToken,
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
      if (error is StateError) {
        setState(() => _error = error.message.toString());
      } else {
        setState(() => _error = phoneAuthFailureMessage(error));
      }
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
  bool _passwordVisible = false;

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
        MaterialPageRoute(
          builder: (_) =>
              ChatListScreen(api: widget.api, storage: widget.storage),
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
                  obscureText: !_passwordVisible,
                  decoration: InputDecoration(
                    labelText: 'Password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      key: const Key('signup-password-toggle'),
                      tooltip: _passwordVisible
                          ? 'Hide password'
                          : 'Show password',
                      icon: Icon(
                        _passwordVisible
                            ? Icons.visibility_off
                            : Icons.visibility,
                      ),
                      onPressed: () {
                        setState(() => _passwordVisible = !_passwordVisible);
                      },
                    ),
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
  const LoginScreen({super.key, this.api, this.storage, this.initialError});
  final ApiClient? api;
  final FlutterSecureStorage? storage;
  final String? initialError;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _username = TextEditingController();
  final _password = TextEditingController();
  late String _error = widget.initialError ?? '';
  bool _loading = false;
  bool _passwordVisible = false;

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
        MaterialPageRoute(
          builder: (_) =>
              ChatListScreen(api: widget.api, storage: widget.storage),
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
                  obscureText: !_passwordVisible,
                  decoration: InputDecoration(
                    labelText: 'Password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      key: const Key('login-password-toggle'),
                      tooltip: _passwordVisible
                          ? 'Hide password'
                          : 'Show password',
                      icon: Icon(
                        _passwordVisible
                            ? Icons.visibility_off
                            : Icons.visibility,
                      ),
                      onPressed: () {
                        setState(() => _passwordVisible = !_passwordVisible);
                      },
                    ),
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
                TextButton(
                  key: const Key('forgot-password'),
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => ForgotPasswordScreen(
                          api: widget.api,
                          storage: widget.storage,
                        ),
                      ),
                    );
                  },
                  child: const Text('Forgot password'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.api, this.storage});
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  String _verificationId = '';
  String _error = '';
  bool _loading = false;
  bool _passwordVisible = false;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final phone = _phone.text.trim();
    if (phone.isEmpty) {
      setState(() => _error = 'Enter your phone number.');
      return;
    }
    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      await (widget.api ?? ApiClient()).post('/auth/forgot-password/code', {
        'phone': phone,
      });
      if (Platform.isWindows) {
        throw StateError(
          'Windows does not support Firebase phone sign-in. Use the Android app route.',
        );
      }
      await FirebaseAuth.instance.verifyPhoneNumber(
        phoneNumber: phone,
        verificationCompleted: (_) {},
        verificationFailed: (error) {
          if (!mounted) return;
          setState(() => _error = phoneAuthFailureMessage(error));
        },
        codeSent: (verificationId, _) {
          if (!mounted) return;
          setState(() => _verificationId = verificationId);
        },
        codeAutoRetrievalTimeout: (_) {},
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _resetPassword() async {
    if (!RegExp(r'^\d{6}$').hasMatch(_code.text)) {
      setState(() => _error = 'Enter the 6-digit code.');
      return;
    }
    if (_password.text.length < 8) {
      setState(() => _error = 'Password must be at least 8 characters.');
      return;
    }
    if (_verificationId.isEmpty) {
      setState(() => _error = 'Request a new verification code first.');
      return;
    }
    setState(() {
      _error = '';
      _loading = true;
    });
    try {
      final credential = PhoneAuthProvider.credential(
        verificationId: _verificationId,
        smsCode: _code.text,
      );
      final result = await FirebaseAuth.instance.signInWithCredential(
        credential,
      );
      final idToken = await result.user?.getIdToken();
      if (idToken == null || idToken.isEmpty) {
        throw FirebaseAuthException(
          code: 'invalid-credential',
          message: 'Firebase did not return an ID token.',
        );
      }
      await (widget.api ?? ApiClient()).post('/auth/forgot-password/reset', {
        'phone': _phone.text.trim(),
        'idToken': idToken,
        'password': _password.text,
      });
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (_) => LoginScreen(api: widget.api, storage: widget.storage),
        ),
        (_) => false,
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = phoneAuthFailureMessage(error));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Forgot password')),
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
                  key: const Key('forgot-phone'),
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                    labelText: 'Phone',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  key: const Key('forgot-send-code'),
                  onPressed: _loading ? null : _sendCode,
                  child: const Text('Send verification code'),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('forgot-code'),
                  controller: _code,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Verification code',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('forgot-password'),
                  controller: _password,
                  obscureText: !_passwordVisible,
                  decoration: InputDecoration(
                    labelText: 'New password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      key: const Key('forgot-password-toggle'),
                      tooltip: _passwordVisible
                          ? 'Hide password'
                          : 'Show password',
                      icon: Icon(
                        _passwordVisible
                            ? Icons.visibility_off
                            : Icons.visibility,
                      ),
                      onPressed: () {
                        setState(() => _passwordVisible = !_passwordVisible);
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  key: const Key('forgot-reset'),
                  onPressed: _loading ? null : _resetPassword,
                  child: const Text('Set new password'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class NewChatScreen extends StatefulWidget {
  const NewChatScreen({super.key, this.api, this.storage});
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<NewChatScreen> createState() => _NewChatScreenState();
}

class _NewChatScreenState extends State<NewChatScreen> {
  final _query = TextEditingController();
  List<Map<String, dynamic>> _users = [];
  String _error = '';
  bool _loading = false;

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    final query = _query.text.trim();
    if (query.isEmpty) {
      setState(() {
        _users = [];
        _error = 'Enter an exact username or phone number.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final token = await (widget.storage ?? const FlutterSecureStorage()).read(
        key: 'session_token',
      );
      final response = await (widget.api ?? ApiClient()).get(
        '/users/search?q=${Uri.encodeQueryComponent(query)}',
        token: token,
      );
      final users = response['users'];
      if (!mounted) return;
      setState(() {
        _users = users is List
            ? users.whereType<Map<String, dynamic>>().toList()
            : [];
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _openConversation(Map<String, dynamic> user) async {
    final userId = user['id'];
    if (userId is! String) return;
    try {
      final token = await (widget.storage ?? const FlutterSecureStorage()).read(
        key: 'session_token',
      );
      await (widget.api ?? ApiClient()).post('/conversations', {
        'type': 'direct',
        'memberIds': [userId],
      }, token: token);
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (_) =>
              ChatListScreen(api: widget.api, storage: widget.storage),
        ),
        (_) => false,
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New chat')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(
              key: const Key('new-chat-query'),
              controller: _query,
              decoration: const InputDecoration(
                labelText: 'Exact username or phone',
                border: OutlineInputBorder(),
              ),
              onSubmitted: (_) => _search(),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                key: const Key('new-chat-search'),
                onPressed: _loading ? null : _search,
                child: const Text('Search'),
              ),
            ),
            if (_error.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(_error),
            ],
            const SizedBox(height: 12),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
                      children: _users
                          .map(
                            (user) => ListTile(
                              key: Key('new-chat-user-${user['id']}'),
                              title: Text(
                                user['display_name'] is String
                                    ? user['display_name'] as String
                                    : user['username'] is String
                                    ? user['username'] as String
                                    : 'User',
                              ),
                              subtitle: user['username'] is String
                                  ? Text(user['username'] as String)
                                  : null,
                              onTap: () => _openConversation(user),
                            ),
                          )
                          .toList(),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({
    super.key,
    required this.conversationId,
    required this.title,
    this.api,
    this.storage,
    this.enableSocket = true,
  });
  final String conversationId;
  final String title;
  final ApiClient? api;
  final FlutterSecureStorage? storage;
  final bool enableSocket;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _message = TextEditingController();
  final List<Map<String, dynamic>> _messages = [];
  socket_io.Socket? _socket;
  String _error = '';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadMessages();
    if (widget.enableSocket) _connectSocket();
  }

  @override
  void dispose() {
    _socket?.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _loadMessages() async {
    try {
      final token = await (widget.storage ?? const FlutterSecureStorage()).read(
        key: 'session_token',
      );
      final response = await (widget.api ?? ApiClient()).get(
        '/conversations/${widget.conversationId}/messages',
        token: token,
      );
      final messages = response['messages'];
      if (!mounted) return;
      setState(() {
        _messages
          ..clear()
          ..addAll(
            messages is List
                ? messages.whereType<Map<String, dynamic>>().toList()
                : [],
          );
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _connectSocket() async {
    final token = await (widget.storage ?? const FlutterSecureStorage()).read(
      key: 'session_token',
    );
    final socket = socket_io.io(
      tazoServerAddress,
      socket_io.OptionBuilder()
          .setTransports(['websocket'])
          .enableReconnection()
          .setAuth({'token': token})
          .build(),
    );
    _socket = socket;
    socket.onConnect((_) {
      socket.emit('conversation.join', widget.conversationId);
    });
    socket.on('message.created', (data) {
      if (data is Map && data['conversation_id'] == widget.conversationId) {
        if (!mounted) return;
        setState(() {
          final message = Map<String, dynamic>.from(data);
          if (!_messages.any((item) => item['id'] == message['id'])) {
            _messages.add(message);
          }
        });
      }
    });
  }

  Future<void> _send() async {
    final body = _message.text.trim();
    if (body.isEmpty) return;
    final token = await (widget.storage ?? const FlutterSecureStorage()).read(
      key: 'session_token',
    );
    try {
      if (_socket != null && _socket!.connected) {
        _socket!.emitWithAck(
          'message.send',
          {'conversationId': widget.conversationId, 'body': body},
          ack: (response) {
            if (!mounted) return;
            if (response is Map &&
                response['ok'] == true &&
                response['message'] is Map) {
              final message = Map<String, dynamic>.from(
                response['message'] as Map,
              );
              setState(() {
                if (!_messages.any((item) => item['id'] == message['id'])) {
                  _messages.add(message);
                }
                _message.clear();
                _error = '';
              });
            } else {
              setState(
                () => _error = response is Map
                    ? response['message']?.toString() ??
                          'Could not send message.'
                    : 'Could not send message.',
              );
            }
          },
        );
        return;
      }
      final message = await (widget.api ?? ApiClient()).post(
        '/conversations/${widget.conversationId}/messages',
        {'body': body, 'messageType': 'text'},
        token: token,
      );
      if (!mounted) return;
      setState(() {
        if (!_messages.any((item) => item['id'] == message['id'])) {
          _messages.add(message);
        }
        _message.clear();
        _error = '';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Column(
        children: [
          if (_error.isNotEmpty) ErrorBanner(message: _error),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : ListView.builder(
                    key: const Key('chat-messages'),
                    itemCount: _messages.length,
                    itemBuilder: (context, index) {
                      final message = _messages[index];
                      final body = message['body'];
                      return ListTile(
                        key: Key('chat-message-${message['id']}'),
                        title: Text(body is String ? body : ''),
                      );
                    },
                  ),
          ),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('chat-message-input'),
                    controller: _message,
                    decoration: const InputDecoration(
                      labelText: 'Message',
                      border: OutlineInputBorder(),
                    ),
                    onSubmitted: (_) => _send(),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  key: const Key('chat-send'),
                  tooltip: 'Send',
                  onPressed: _send,
                  icon: const Icon(Icons.send),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class ChatListScreen extends StatefulWidget {
  const ChatListScreen({super.key, this.api, this.storage});
  final ApiClient? api;
  final FlutterSecureStorage? storage;

  @override
  State<ChatListScreen> createState() => _ChatListScreenState();
}

class _ChatListScreenState extends State<ChatListScreen> {
  List<Map<String, dynamic>> _chats = [];
  String _error = '';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadChats();
  }

  Future<void> _loadChats() async {
    try {
      final token = await (widget.storage ?? const FlutterSecureStorage()).read(
        key: 'session_token',
      );
      final response = await (widget.api ?? ApiClient()).get(
        '/conversations',
        token: token,
      );
      final conversations = response['conversations'];
      if (!mounted) return;
      setState(() {
        _chats = conversations is List
            ? conversations.whereType<Map<String, dynamic>>().toList()
            : [];
        _error = '';
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Future<void> _logout() async {
    try {
      final storage = widget.storage ?? const FlutterSecureStorage();
      final token = await storage.read(key: 'session_token');
      if (token != null && token.isNotEmpty) {
        await (widget.api ?? ApiClient()).post(
          '/auth/logout',
          {},
          token: token,
        );
      }
      await storage.delete(key: 'session_token');
    } catch (_) {
      await (widget.storage ?? const FlutterSecureStorage()).delete(
        key: 'session_token',
      );
    }
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (_) => LoginScreen(api: widget.api, storage: widget.storage),
      ),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        title: const Text('Chats'),
        actions: [
          TextButton(
            key: const Key('new-chat'),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) =>
                      NewChatScreen(api: widget.api, storage: widget.storage),
                ),
              );
            },
            child: const Text('New chat'),
          ),
          TextButton(onPressed: _logout, child: const Text('Log out')),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error.isNotEmpty
          ? Center(child: Text(_error))
          : _chats.isEmpty
          ? const Center(child: Text('No chats yet'))
          : ListView.separated(
              key: const Key('chat-list'),
              itemCount: _chats.length,
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, index) {
                final chat = _chats[index];
                final titleValue = chat['title'];
                final title =
                    titleValue is String && titleValue.trim().isNotEmpty
                    ? titleValue
                    : chat['type'] == 'group'
                    ? 'Group chat'
                    : 'Direct chat';
                final subtitleValue = chat['type'];
                final subtitle = subtitleValue is String
                    ? subtitleValue == 'group'
                          ? 'Group'
                          : 'Direct'
                    : '';
                return ListTile(
                  leading: CircleAvatar(child: Text(title.substring(0, 1))),
                  title: Text(title),
                  subtitle: subtitle.isEmpty ? null : Text(subtitle),
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => ChatScreen(
                          conversationId: chat['id'] is String
                              ? chat['id'] as String
                              : '',
                          title: title,
                          api: widget.api,
                          storage: widget.storage,
                        ),
                      ),
                    );
                  },
                );
              },
            ),
    );
  }
}
