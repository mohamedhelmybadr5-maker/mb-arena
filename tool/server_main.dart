// Runs the exact game server that ships inside the app, from a desktop Dart VM.
// Used to verify networking and gameplay headlessly before building the APK.
//   dart run tool/server_main.dart [assetsDir] [port]
import 'dart:io';
import '../flutter_app/lib/game_server.dart';

Future<void> main(List<String> args) async {
  final dir = args.isNotEmpty ? args[0] : 'app';
  final port = args.length > 1 ? int.parse(args[1]) : 8080;
  final server = ArenaServer(
    loadAsset: (name) async => File('$dir/$name').readAsBytes(),
    port: port,
  );
  final p = await server.start();
  stdout.writeln('LISTENING $p');
  ProcessSignal.sigint.watch().listen((_) async {
    await server.stop();
    exit(0);
  });
}
