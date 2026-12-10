import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:tazo/main.dart';

void main() {
  testWidgets('login screen opens', (tester) async {
    await tester.pumpWidget(const TazoApp());
    expect(find.text('Tazo'), findsOneWidget);
    expect(find.byKey(const Key('username')), findsOneWidget);
  });

  testWidgets('login opens chat list', (tester) async {
    await tester.pumpWidget(const TazoApp());
    await tester.tap(find.byKey(const Key('login')));
    await tester.pumpAndSettle();
    expect(find.text('Chats'), findsOneWidget);
    expect(find.byKey(const Key('chat-list')), findsOneWidget);
  });

  testWidgets('chat list opens chat screen', (tester) async {
    await tester.pumpWidget(const TazoApp());
    await tester.tap(find.byKey(const Key('login')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ahmed'));
    await tester.pumpAndSettle();
    expect(find.text('Ahmed'), findsOneWidget);
    expect(find.byKey(const Key('message-input')), findsOneWidget);
  });
}
