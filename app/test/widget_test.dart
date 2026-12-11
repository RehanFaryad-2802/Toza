import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:tazo/main.dart';
import 'package:tazo/screens.dart';

void main() {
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
