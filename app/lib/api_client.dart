import 'dart:convert';

import 'package:http/http.dart' as http;

import 'config.dart';

class ApiException implements Exception {
  ApiException(this.message);
  final String message;

  @override
  String toString() => message;
}

class ApiClient {
  ApiClient({http.Client? client}) : _client = client ?? http.Client();

  final http.Client _client;

  Future<Map<String, dynamic>> get(String path, {String? token}) async {
    try {
      final response = await _client.get(
        Uri.parse('$tazoServerAddress$path'),
        headers: {if (token != null) 'Authorization': 'Bearer $token'},
      );

      final decoded = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return decoded;
      }

      final message = decoded['message'];
      if (message is String && message.isNotEmpty) {
        throw ApiException(message);
      }
      throw ApiException('The request could not be completed.');
    } catch (error) {
      if (error is ApiException) rethrow;
      throw ApiException('Could not reach the server.');
    }
  }

  Future<Map<String, dynamic>> post(
    String path,
    Map<String, dynamic> body, {
    String? token,
  }) async {
    try {
      final response = await _client.post(
        Uri.parse('$tazoServerAddress$path'),
        headers: {
          'Content-Type': 'application/json',
          if (token != null) 'Authorization': 'Bearer $token',
        },
        body: jsonEncode(body),
      );

      final decoded = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return decoded;
      }

      final message = decoded['message'];
      if (message is String && message.isNotEmpty) {
        throw ApiException(_friendlyFirebaseMessage(message));
      }
      throw ApiException('The request could not be completed.');
    } catch (error) {
      if (error is ApiException) rethrow;
      throw ApiException('Could not reach the server.');
    }
  }

  String _friendlyFirebaseMessage(String message) {
    if (message.contains('Firebase SMS') ||
        message.contains('Firebase is not ready') ||
        message.contains('Firebase')) {
      return message.replaceFirst(
        'Firebase SMS is not configured.',
        'Firebase SMS is not configured on the server.',
      );
    }
    return message;
  }
}
