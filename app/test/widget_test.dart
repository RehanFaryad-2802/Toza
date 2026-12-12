import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:tazo/main.dart';
import 'package:tazo/screens.dart';
import 'package:tazo/api_client.dart';

void main() {
  testWidgets('chat screen loads old text and sends a text message', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'test-session-token',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        if (request.url.path.endsWith('/messages') && request.method == 'GET') {
          expect(request.headers['authorization'], 'Bearer test-session-token');
          return http.Response(
            '{"messages":[{"id":"old-message","conversation_id":"conversation-1","body":"Old hello","message_type":"text"}]}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path.endsWith('/messages') &&
            request.method == 'POST') {
          expect(request.headers['authorization'], 'Bearer test-session-token');
          return http.Response(
            '{"id":"new-message","conversation_id":"conversation-1","body":"New hello","message_type":"text"}',
            201,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: ChatScreen(
          conversationId: 'conversation-1',
          title: 'Alice',
          api: api,
          storage: const FlutterSecureStorage(),
          enableSocket: false,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Old hello'), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('chat-message-input')),
      'New hello',
    );
    await tester.tap(find.byKey(const Key('chat-send')));
    await tester.pumpAndSettle();
    expect(find.text('New hello'), findsOneWidget);
  });

  testWidgets(
    'forgot password screen exposes verification and password fields',
    (tester) async {
      await tester.pumpWidget(const MaterialApp(home: ForgotPasswordScreen()));

      expect(find.text('Forgot password'), findsWidgets);
      expect(find.byKey(const Key('forgot-phone')), findsOneWidget);
      expect(find.byKey(const Key('forgot-code')), findsOneWidget);
      expect(find.byKey(const Key('forgot-password')), findsOneWidget);

      TextField password = tester.widget(
        find.byKey(const Key('forgot-password')),
      );
      expect(password.obscureText, isTrue);
      await tester.tap(find.byKey(const Key('forgot-password-toggle')));
      await tester.pump();
      password = tester.widget(find.byKey(const Key('forgot-password')));
      expect(password.obscureText, isFalse);
    },
  );

  testWidgets('new chat searches an exact result and opens a conversation', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'test-session-token',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        if (request.url.path == '/users/search') {
          expect(request.url.queryParameters['q'], 'alice');
          return http.Response(
            '{"users":[{"id":"user-alice","username":"alice","display_name":"Alice","avatar_url":null}]}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path == '/conversations' && request.method == 'POST') {
          expect(request.headers['authorization'], 'Bearer test-session-token');
          return http.Response(
            '{"id":"conversation-alice","type":"direct"}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path == '/conversations') {
          return http.Response(
            '{"conversations":[{"id":"conversation-alice","type":"direct","title":null}]}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: NewChatScreen(api: api, storage: const FlutterSecureStorage()),
      ),
    );
    await tester.enterText(find.byKey(const Key('new-chat-query')), 'alice');
    await tester.tap(find.byKey(const Key('new-chat-search')));
    await tester.pumpAndSettle();

    expect(find.text('Alice'), findsOneWidget);
    await tester.tap(find.byKey(const Key('new-chat-user-user-alice')));
    await tester.pumpAndSettle();

    expect(find.text('Chats'), findsOneWidget);
  });

  testWidgets('startup opens chats for a valid stored session', (tester) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'valid-session',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        if (request.url.path == '/users/me') {
          expect(request.headers['authorization'], 'Bearer valid-session');
          return http.Response(
            '{"user":{"id":"user-1"}}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path == '/conversations') {
          return http.Response(
            '{"conversations":[]}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404);
      }),
    );

    await tester.pumpWidget(
      TazoApp(api: api, storage: const FlutterSecureStorage()),
    );
    await tester.pumpAndSettle();

    expect(find.text('Chats'), findsOneWidget);
  });

  testWidgets('startup opens login for an invalid stored session', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'invalid-session',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        expect(request.url.path, '/users/me');
        return http.Response(
          '{"message":"Authentication is invalid or expired.","code":"UNAUTHORIZED"}',
          401,
          headers: {'content-type': 'application/json'},
        );
      }),
    );

    await tester.pumpWidget(
      TazoApp(api: api, storage: const FlutterSecureStorage()),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('login')), findsOneWidget);
  });

  testWidgets('logout clears the stored session and opens login', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'valid-session',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        if (request.url.path == '/conversations') {
          return http.Response(
            '{"conversations":[]}',
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path == '/auth/logout') {
          expect(request.headers['authorization'], 'Bearer valid-session');
          return http.Response('', 204);
        }
        return http.Response('{}', 404);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: ChatListScreen(api: api, storage: const FlutterSecureStorage()),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Log out'));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('login')), findsOneWidget);
    final storage = const FlutterSecureStorage();
    expect(await storage.read(key: 'session_token'), isNull);
  });

  testWidgets('chat list shows No chats yet for an empty server response', (
    tester,
  ) async {
    FlutterSecureStorage.setMockInitialValues({
      'session_token': 'test-session-token',
    });
    final api = ApiClient(
      client: MockClient((request) async {
        expect(request.url.path, '/conversations');
        expect(request.headers['authorization'], 'Bearer test-session-token');
        return http.Response(
          '{"conversations":[]}',
          200,
          headers: {'content-type': 'application/json'},
        );
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: ChatListScreen(api: api, storage: const FlutterSecureStorage()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('No chats yet'), findsOneWidget);
  });

  test('phone auth shows the Firebase exception code and message', () {
    final error = FirebaseAuthException(
      code: 'invalid-app-credential',
      message: 'Invalid app credential',
    );

    expect(
      phoneAuthFailureMessage(error),
      'invalid-app-credential: Invalid app credential',
    );
  });

  testWidgets('phone entry screen opens with country prefix', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: PhoneEntryScreen()));
    expect(find.text('Phone number'), findsWidgets);
    expect(find.byKey(const Key('country-code')), findsOneWidget);
    expect(find.byKey(const Key('phone-number')), findsOneWidget);
  });

  testWidgets('login screen opens the phone create-account flow', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: LoginScreen()));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('phone-number')), findsOneWidget);
  });

  testWidgets('register and login password fields show and hide text', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(home: AccountSetupScreen(phone: '+15551234567')),
    );

    TextField signupPassword = tester.widget(
      find.byKey(const Key('signup-password')),
    );
    expect(signupPassword.obscureText, isTrue);
    await tester.tap(find.byKey(const Key('signup-password-toggle')));
    await tester.pump();
    signupPassword = tester.widget(find.byKey(const Key('signup-password')));
    expect(signupPassword.obscureText, isFalse);

    await tester.pumpWidget(const MaterialApp(home: LoginScreen()));
    TextField loginPassword = tester.widget(find.byKey(const Key('password')));
    expect(loginPassword.obscureText, isTrue);
    await tester.tap(find.byKey(const Key('login-password-toggle')));
    await tester.pump();
    loginPassword = tester.widget(find.byKey(const Key('password')));
    expect(loginPassword.obscureText, isFalse);
  });

  testWidgets('code entry screen rejects an incomplete code', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: CodeEntryScreen(phone: '+15551234567')),
    );
    await tester.enterText(find.byKey(const Key('verification-code')), '123');
    await tester.tap(find.byKey(const Key('verify-code')));
    await tester.pump();
    expect(find.text('Enter the 6-digit code.'), findsOneWidget);
  });

  testWidgets('Windows phone verification explains unsupported sign-in', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: CodeEntryScreen(
          phone: '+15551234567',
          windowsPhoneSignInUnavailable: true,
        ),
      ),
    );
    await tester.enterText(
      find.byKey(const Key('verification-code')),
      '123456',
    );
    await tester.tap(find.byKey(const Key('verify-code')));
    await tester.pump();
    expect(
      find.text(
        'Windows does not support Firebase phone sign-in. Use the Android app route.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('account setup validates a short password', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: AccountSetupScreen(phone: '+15551234567')),
    );
    await tester.enterText(
      find.byKey(const Key('signup-username')),
      'valid_user',
    );
    await tester.enterText(find.byKey(const Key('signup-password')), '123');
    await tester.tap(find.byKey(const Key('create-account')));
    await tester.pump();
    expect(
      find.text('Password must be at least 8 characters.'),
      findsOneWidget,
    );
  });
}
