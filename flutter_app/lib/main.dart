import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'game_server.dart';
import 'scan_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  bindToWifi().then((ok) => debugPrint('MBFIGHT bindWifi: $ok'));
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Color(0xFF0A0E14),
    statusBarIconBrightness: Brightness.light,
    systemNavigationBarColor: Color(0xFF0A0E14),
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  SystemChrome.setPreferredOrientations(
      [DeviceOrientation.portraitUp, DeviceOrientation.portraitDown]);
  runApp(const MbApp());
}

/// A phone joined to a hotspot has no internet on that Wi-Fi, and Android then
/// sends the app's own traffic out over mobile data, which is why a guest can
/// fail to reach the host even though both are on the same hotspot. Binding the
/// process to the Wi-Fi network keeps game traffic on the local network.
const MethodChannel _netChannel = MethodChannel('mbfight/net');

Future<bool> bindToWifi() async {
  try {
    final ok = await _netChannel.invokeMethod<bool>('bindWifi');
    return ok ?? false;
  } catch (_) {
    return false;
  }
}

const Color kBg = Color(0xFF0A0E14);
const Color kCard = Color(0xFF111A24);
const Color kGreen = Color(0xFF2EC27E);
const Color kLine = Color(0xFF1E2B39);

/// App language for the shell UI (the game page has its own switch).
bool gArabic = true;

String tr(String ar, String en) => gArabic ? ar : en;

class MbApp extends StatefulWidget {
  const MbApp({super.key});
  @override
  State<MbApp> createState() => _MbAppState();
}

class _MbAppState extends State<MbApp> {
  void _toggleLang() => setState(() => gArabic = !gArabic);

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Multi-fight',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: kBg,
        useMaterial3: true,
        colorScheme: const ColorScheme.dark(primary: kGreen, surface: kCard),
      ),
      home: HomeScreen(onToggleLang: _toggleLang, rebuild: () => setState(() {})),
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.onToggleLang, required this.rebuild});
  final VoidCallback onToggleLang;
  final VoidCallback rebuild;

  @override
  Widget build(BuildContext context) {
    final rtl = gArabic;
    return Directionality(
      textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const MbLogo(size: 40),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          'Multi-fight',
                          maxLines: 1,
                          softWrap: false,
                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                    TextButton(
                      onPressed: onToggleLang,
                      child: Text(rtl ? 'EN' : 'ع',
                          style: const TextStyle(fontWeight: FontWeight.w800, color: Colors.white70)),
                    ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  tr('لعبة تصويب جماعية على شبكة واحدة — بدون إنترنت', 'Local network arena shooter — no internet'),
                  style: const TextStyle(color: Colors.white54, fontSize: 12),
                  maxLines: 2,
                ),
                const Spacer(),
                _BigButton(
                  icon: Icons.wifi_tethering,
                  title: tr('استضافة غرفة', 'Host a room'),
                  subtitle: tr('هاتفك يصبح السيرفر ويظهر رمز QR', 'Your phone becomes the server and shows a QR'),
                  color: kGreen,
                  onTap: () async {
                    await Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => HostScreen(rebuild: rebuild),
                    ));
                    rebuild();
                  },
                ),
                const SizedBox(height: 12),
                _BigButton(
                  icon: Icons.login,
                  title: tr('الانضمام لغرفة', 'Join a room'),
                  subtitle: tr('اكتب عنوان المضيف أو امسح رمز QR', 'Type the host address or scan the QR'),
                  color: const Color(0xFF3F8CFF),
                  onTap: () async {
                    await Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => JoinScreen(rebuild: rebuild),
                    ));
                    rebuild();
                  },
                ),
                const Spacer(),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const AboutScreen()),
                  ),
                  child: Text(tr('عن التطبيق', 'About'),
                      style: const TextStyle(color: Colors.white60, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _BigButton extends StatelessWidget {
  const _BigButton({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.color,
    required this.onTap,
  });
  final IconData icon;
  final String title;
  final String subtitle;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
        decoration: BoxDecoration(
          color: kCard,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: kLine),
        ),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: color.withOpacity(0.15),
                borderRadius: BorderRadius.circular(13),
              ),
              child: Icon(icon, color: color, size: 26),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 3),
                  Text(subtitle, style: const TextStyle(fontSize: 12, color: Colors.white54)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right, color: Colors.white24),
          ],
        ),
      ),
    );
  }
}

class MbLogo extends StatelessWidget {
  const MbLogo({super.key, this.size = 40});
  final double size;
  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.3),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF38D68B), Color(0xFF127A4B)],
        ),
      ),
      child: Center(
        child: Text('MB',
            style: TextStyle(
                color: const Color(0xFF04120C),
                fontWeight: FontWeight.w900,
                fontSize: size * 0.38,
                letterSpacing: 0.5)),
      ),
    );
  }
}

/// Every usable LAN IPv4 address, most likely first.
/// A phone that is running a hotspot usually has two: the hotspot interface
/// (ap0 / swlan0 / wlan1) and, if it is also on a Wi-Fi network, wlan0.
/// The host screen shows the first one and lets him pick another if the
/// address friends should type is not the one on top.
Future<List<String>> lanIps() async {
  final scored = <MapEntry<String, int>>[];
  try {
    final ifaces = await NetworkInterface.list(type: InternetAddressType.IPv4, includeLinkLocal: false);
    for (final i in ifaces) {
      final n = i.name.toLowerCase();
      for (final a in i.addresses) {
        final ip = a.address;
        if (ip.startsWith('127.')) continue;
        var score = 1;
        if (n.startsWith('ap') || n.startsWith('swlan') || n.startsWith('softap') || n.startsWith('wlan1')) {
          score = 6; // hotspot / access point
        } else if (n.startsWith('wlan')) {
          score = 4;
        } else if (n.startsWith('eth') || n.startsWith('rndis') || n.startsWith('usb')) {
          score = 3; // usb tethering
        }
        if (ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) score += 1;
        scored.add(MapEntry(ip, score));
      }
    }
  } catch (_) {}
  scored.sort((a, b) => b.value.compareTo(a.value));
  return scored.map((e) => e.key).toList();
}

// ------------------------------------------------------------------ HOST
class HostScreen extends StatefulWidget {
  const HostScreen({super.key, required this.rebuild});
  final VoidCallback rebuild;
  @override
  State<HostScreen> createState() => _HostScreenState();
}

class _HostScreenState extends State<HostScreen> {
  ArenaServer? _server;
  int? _port;
  List<String> _ips = const [];
  int _primary = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    try {
      final server = ArenaServer(
        loadAsset: (name) async {
          final data = await rootBundle.load('assets/web/$name');
          return data.buffer.asUint8List();
        },
        port: 8080,
      );
      final p = await server.start();
      final ips = await lanIps();
      if (!mounted) return;
      setState(() {
        _server = server;
        _port = p;
        _ips = ips;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  @override
  void dispose() {
    _server?.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final rtl = gArabic;
    final url = _ips.isEmpty ? null : 'http://${_ips[_primary]}:$_port/';
    return Directionality(
      textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: kBg,
          title: Text(tr('استضافة غرفة', 'Host a room')),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_error != null)
                  _CardBox(
                    child: Text(tr('تعذر تشغيل السيرفر: $_error', 'Could not start the server: $_error'),
                        style: const TextStyle(color: Color(0xFFFF9AA8))),
                  )
                else if (url == null)
                  _CardBox(
                    child: Column(
                      children: [
                        const CircularProgressIndicator(color: kGreen),
                        const SizedBox(height: 12),
                        Text(tr('جارٍ تشغيل السيرفر…', 'Starting the server…')),
                      ],
                    ),
                  )
                else ...[
                  _CardBox(
                    child: Column(
                      children: [
                        Text(tr('اللاعبون ينضمون عبر', 'Friends join at'),
                            style: const TextStyle(color: Colors.white54, fontSize: 12)),
                        const SizedBox(height: 6),
                        SelectableText(url,
                            textDirection: TextDirection.ltr,
                            style: const TextStyle(
                                fontSize: 19, fontWeight: FontWeight.w900, color: Color(0xFF4BE0A0))),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
                          child: QrImageView(
                            data: url,
                            version: QrVersions.auto,
                            size: 180,
                            backgroundColor: Colors.white,
                            padding: EdgeInsets.zero,
                          ),
                        ),
                        const SizedBox(height: 10),
                        Text(
                          tr('امسح الرمز من هاتف صديق، أو اكتب العنوان في شاشة الانضمام',
                              'Scan this from a friend\'s phone, or type the address on the Join screen'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 11.5, color: Colors.white54),
                        ),
                        if (_ips.length > 1) ...[
                          const SizedBox(height: 8),
                          Text(tr('عناوين أخرى على هذا الهاتف — اختر العنوان الذي يراه أصدقاؤك',
                                  'Other addresses on this phone — pick the one your friends can reach'),
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 10.5, color: Colors.white38)),
                          const SizedBox(height: 4),
                          Wrap(
                            alignment: WrapAlignment.center,
                            spacing: 6,
                            children: [
                              for (var i = 0; i < _ips.length; i++)
                                ChoiceChip(
                                  label: Text(_ips[i],
                                      textDirection: TextDirection.ltr,
                                      style: const TextStyle(fontSize: 11)),
                                  selected: i == _primary,
                                  onSelected: (_) => setState(() => _primary = i),
                                  selectedColor: kGreen.withOpacity(0.25),
                                  backgroundColor: const Color(0xFF0B131C),
                                  side: const BorderSide(color: kLine),
                                ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: kGreen,
                      foregroundColor: const Color(0xFF04120C),
                      minimumSize: const Size.fromHeight(54),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                      // the host page gets the LAN address so the in-game lobby
                      // shows the address friends must type, not 127.0.0.1
                      builder: (_) => GameScreen(url: '$url?host=1&ip=${_ips[_primary]}&port=$_port'),
                    )),
                    child: Text(tr('افتح اللعبة', 'Open the game'),
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    tr('ابقَ على هذه الشاشة إذا أردت أن يرى أصدقاؤك العنوان.',
                        'Keep this screen open if friends still need the address.'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 11, color: Colors.white38),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _CardBox extends StatelessWidget {
  const _CardBox({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: kCard,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: kLine),
      ),
      child: child,
    );
  }
}

// ------------------------------------------------------------------ JOIN
class JoinScreen extends StatefulWidget {
  const JoinScreen({super.key, required this.rebuild});
  final VoidCallback rebuild;
  @override
  State<JoinScreen> createState() => _JoinScreenState();
}

class _JoinScreenState extends State<JoinScreen> {
  final TextEditingController _ctrl = TextEditingController(text: lastAddress);
  bool _busy = false;
  String? _error;
  String? _lastUrl;

  static String lastAddress = '';

  Future<void> _connect() async {
    var raw = _ctrl.text.trim();
    if (raw.isEmpty) return;
    if (!raw.startsWith('http')) raw = 'http://$raw';
    if (!raw.endsWith('/')) raw = '$raw/';
    final uri = Uri.tryParse(raw);
    if (uri == null || uri.host.isEmpty) {
      setState(() => _error = tr('عنوان غير صحيح', 'Invalid address'));
      return;
    }
    setState(() { _busy = true; _error = null; });
    await bindToWifi();
    // confirm the host is reachable before opening the game view
    try {
      final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
      final req = await client.getUrl(uri.replace(path: '/ping'));
      final res = await req.close().timeout(const Duration(seconds: 6));
      final body = await res.transform(const SystemEncoding().decoder).join();
      client.close(force: true);
      if (res.statusCode != 200) throw Exception('HTTP ${res.statusCode}');
      if (body.trim() != 'ok') throw Exception('not an arena host');
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _lastUrl = raw;
        _error = tr('لم أجد المضيف على هذا العنوان. تأكد أن الهاتفين على نفس الشبكة وأن الاستضافة مفتوحة.',
            'No host answered at that address. Check both phones are on the same network and hosting is on.');
      });
      return;
    }
    lastAddress = raw;
    if (!mounted) return;
    setState(() => _busy = false);
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => GameScreen(url: raw)));
    widget.rebuild();
  }

  Future<void> _scan() async {
    final result = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const ScanScreen()),
    );
    if (result != null && result.isNotEmpty) {
      var r = result.trim();
      if (r.startsWith('http')) {
        final u = Uri.tryParse(r);
        if (u != null) r = '${u.host}${u.hasPort ? ':${u.port}' : ''}';
      }
      _ctrl.text = r;
      await _connect();
    }
  }

  @override
  Widget build(BuildContext context) {
    final rtl = gArabic;
    return Directionality(
      textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: kBg,
          title: Text(tr('الانضمام لغرفة', 'Join a room')),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _CardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(tr('عنوان المضيف', 'Host address'),
                          style: const TextStyle(color: Colors.white54, fontSize: 12)),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _ctrl,
                        textDirection: TextDirection.ltr,
                        keyboardType: TextInputType.url,
                        decoration: InputDecoration(
                          hintText: '192.168.1.5:8080',
                          filled: true,
                          fillColor: const Color(0xFF0B131C),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                            borderSide: const BorderSide(color: kLine),
                          ),
                        ),
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(46),
                          side: const BorderSide(color: kLine),
                          foregroundColor: Colors.white70,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _busy ? null : _scan,
                        icon: const Icon(Icons.qr_code_scanner, size: 20),
                        label: Text(tr('امسح رمز QR من هاتف المضيف', 'Scan the host QR code')),
                      ),
                    ],
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: Color(0xFFFF9AA8), fontSize: 12.5)),
                  if (_lastUrl != null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(44),
                        side: const BorderSide(color: kLine),
                        foregroundColor: Colors.white70,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => GameScreen(url: _lastUrl!)),
                      ),
                      child: Text(tr('المتابعة على أي حال', 'Try anyway')),
                    ),
                  ],
                ],
                const SizedBox(height: 16),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF3F8CFF),
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(54),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: _busy ? null : _connect,
                  child: _busy
                      ? const SizedBox(
                          width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : Text(tr('اتصال', 'Connect'),
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                ),
                const SizedBox(height: 14),
                Text(
                  tr('تأكد أن الهاتفين على نفس شبكة الواي فاي أو على نقطة اتصال واحدة.\nإذا لم يتصل، أغلق بيانات الموبايل مؤقتًا ثم حاول مرة أخرى.',
                      'Both phones must be on the same Wi-Fi or the same hotspot.\nIf it will not connect, turn mobile data off for a moment and try again.'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 11.5, color: Colors.white38),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ GAME
class GameScreen extends StatefulWidget {
  const GameScreen({super.key, required this.url});
  final String url;
  @override
  State<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends State<GameScreen> {
  InAppWebViewController? _web;

  @override
  void initState() {
    super.initState();
    bindToWifi();
    // the match is played with the phone sideways, like every phone shooter
    SystemChrome.setPreferredOrientations(
        [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  }

  // The WebView must be created only after the phone is actually sideways: if it
  // is built while the window is still portrait it keeps that 320-wide viewport
  // for the rest of the match, and the lobby renders squeezed into a strip.
  bool _landscape = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final size = MediaQuery.of(context).size;
    final land = size.width > size.height;
    if (land && !_landscape) {
      setState(() => _landscape = true);
    } else if (!land) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_landscape) setState(() {});
      });
    }
  }

  @override
  void dispose() {
    // leaving the match puts the phone back the way it was
    SystemChrome.setPreferredOrientations(
        [DeviceOrientation.portraitUp, DeviceOrientation.portraitDown]);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final src = widget.url;
    return PopScope(
      canPop: false,
      onPopInvoked: (didPop) async {
        if (didPop) return;
        // the game is one page with no in-app navigation, so back always leaves
        // the match: that is what puts the phone back in portrait
        if (mounted) Navigator.of(context).pop();
      },
      child: Scaffold(
        backgroundColor: kBg,
        body: SafeArea(
          child: !_landscape
              ? const Center(child: CircularProgressIndicator(color: kGreen))
              : InAppWebView(
            initialUrlRequest: URLRequest(url: WebUri(src)),
            initialSettings: InAppWebViewSettings(
              javaScriptEnabled: true,
              domStorageEnabled: true,
              mediaPlaybackRequiresUserGesture: false,
              supportZoom: false,
              builtInZoomControls: false,
              displayZoomControls: false,
              overScrollMode: OverScrollMode.NEVER,
              disableVerticalScroll: true,
              disableHorizontalScroll: true,
              transparentBackground: true,
              useHybridComposition: true,
              allowFileAccess: false,
              allowContentAccess: false,
              cacheEnabled: false,
              clearCache: true,
            ),
            onWebViewCreated: (c) => _web = c,
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ ABOUT
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final rtl = gArabic;
    return Directionality(
      textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: kBg,
          title: Text(tr('عن التطبيق', 'About')),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  const MbLogo(size: 84),
                  const SizedBox(height: 16),
                  const Text('Multi-fight',
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 2),
                  Text(tr('MB لإطلاق النار', 'MB Shooting'),
                      style: const TextStyle(fontSize: 12, color: Colors.white38)),
                  const SizedBox(height: 6),
                  Text(tr('لعبة ساحة تصويب جماعية على الشبكة المحلية',
                      'Local-network arena shooter for 1v1 and 2v2'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 12.5, color: Colors.white54)),
                  const SizedBox(height: 22),
                  _CardBox(
                    child: Column(
                      children: [
                        _InfoRow(label: tr('المطور', 'Developer'), value: 'محمد بدر'),
                        const Divider(color: kLine, height: 20),
                        _InfoRow(label: tr('للتواصل', 'Contact'), value: '01040982518', ltr: true),
                        const Divider(color: kLine, height: 20),
                        _InfoRow(label: tr('الإصدار', 'Version'), value: '1.0.0', ltr: true),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    tr('تعمل اللعبة على شبكة محلية فقط: لا حسابات ولا إنترنت ولا سيرفرات خارجية.',
                        'Runs on the local network only: no accounts, no internet, no external servers.'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 11.5, color: Colors.white38),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value, this.ltr = false});
  final String label;
  final String value;
  final bool ltr;
  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Text(label, style: const TextStyle(color: Colors.white54, fontSize: 13)),
        const Spacer(),
        Text(value,
            textDirection: ltr ? TextDirection.ltr : null,
            style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800)),
      ],
    );
  }
}
