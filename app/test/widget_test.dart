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
    await tester.pumpWidget(const TazoApp());
    expect(find.text('Phone number'), findsWidgets);
    expect(find.byKey(const Key('country-code')), findsOneWidget);
    expect(find.byKey(const Key('phone-number')), findsOneWidget);
  });

  testWidgets('login screen opens from create account link', (tester) async {
    await tester.pumpWidget(const TazoApp());
    await tester.tap(find.text('I already have an account'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('username')), findsOneWidget);
    expect(find.byKey(const Key('password')), findsOneWidget);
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
