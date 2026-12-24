// MB Arena — authoritative LAN game server.
// Pure dart:io / dart:convert: no Flutter dependency, so the exact same code
// runs inside the app and in the standalone test harness (tool/server_main.dart).
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

const int kWorldW = 1100;
const int kWorldH = 560;
const int kMaxPlayers = 4;
const double kSpeed = 200;
const double kRadius = 30;
const double kBulletSpeed = 780;
const double kFireDelay = 0.155;
const int kDamage = 14;
const double kRespawn = 2.5;
const double kRoundTime = 90;
const int kRoundTarget = 5;
const double kHold = 5;
const int kWinsNeeded = 2;

const List<Map<String, num>> kWalls = [
  {'x': 0, 'y': 0, 'w': 1100, 'h': 16},
  {'x': 0, 'y': 544, 'w': 1100, 'h': 16},
  {'x': 0, 'y': 0, 'w': 16, 'h': 560},
  {'x': 1084, 'y': 0, 'w': 16, 'h': 560},
  {'x': 505, 'y': 235, 'w': 90, 'h': 90},
  {'x': 330, 'y': 90, 'w': 32, 'h': 120},
  {'x': 330, 'y': 350, 'w': 32, 'h': 120},
  {'x': 738, 'y': 90, 'w': 32, 'h': 120},
  {'x': 738, 'y': 350, 'w': 32, 'h': 120},
  {'x': 470, 'y': 90, 'w': 160, 'h': 32},
  {'x': 470, 'y': 438, 'w': 160, 'h': 32},
];

const List<List<double>> kSpawns = [
  [70, 170], [70, 390], [1030, 170], [1030, 390],
];

int _shots = 0;
double _pageW = 0, _pageH = 0, _pageDpr = 1;
int _pageLand = 0, _pageFt = -1, _pageFb = -1;
String _pageFd = '?';

class _Player {
  _Player(this.id, this.ws, this.team);
  final String id;
  final WebSocket ws;
  int team;
  String name = 'Player';
  String look = 'scout';
  double x = 0, y = 0, a = 0;
  int hp = 100;
  bool alive = true;
  bool ready = false;
  int kills = 0, deaths = 0, roundKills = 0;
  double rs = 0;
  double mx = 0, my = 0, aim = 0;
  bool fire = false;
  double nextShot = 0;
  int spawnSlot = 0;

  Map<String, dynamic> toJson(bool host) => {
        'id': id,
        'name': name,
        'look': look,
        'team': team,
        'x': double.parse(x.toStringAsFixed(1)),
        'y': double.parse(y.toStringAsFixed(1)),
        'a': double.parse(a.toStringAsFixed(2)),
        'hp': hp,
        'alive': alive,
        'ready': ready,
        'kills': kills,
        'deaths': deaths,
        'rs': double.parse(rs.toStringAsFixed(1)),
        'host': host,
      };
}

class _Bullet {
  _Bullet(this.x, this.y, this.a, this.team, this.owner);
  double x, y, a;
  int team;
  String owner;
  double life = 1.1;
}

/// Serves the game page over HTTP and runs the authoritative match over a
/// WebSocket at /ws. Bind to 0.0.0.0 so phones on the same Wi-Fi can join.
class ArenaServer {
  ArenaServer({
    required this.loadAsset,
    this.assets = const ['index.html', 'styles.css', 'game.js'],
    this.port = 8080,
  });

  final Future<Uint8List> Function(String path) loadAsset;
  final List<String> assets;
  final int port;

  HttpServer? _http;
  Timer? _ticker;
  final Map<String, _Player> _players = {};
  final List<_Bullet> _bullets = [];
  final Map<String, Uint8List> _cache = {};
  int _seq = 0;
  String? _hostId;
  String phase = 'lobby';
  int mode = 1;
  int roundNo = 0;
  List<int> roundWins = [0, 0];
  List<int> roundKills = [0, 0];
  double timeLeft = kRoundTime;
  double holdLeft = 0;
  int lastWinner = -1;
  DateTime _lastTick = DateTime.now();
  bool _started = false;

  int get boundPort => _http?.port ?? port;
  int get playerCount => _players.length;
  String? get hostId => _hostId;

  static const Map<String, String> _mime = {
    'html': 'text/html; charset=utf-8',
    'css': 'text/css; charset=utf-8',
    'js': 'application/javascript; charset=utf-8',
    'json': 'application/json; charset=utf-8',
    'png': 'image/png',
    'svg': 'image/svg+xml',
    'ico': 'image/x-icon',
  };

  /// Starts listening, trying [port] then the next few ports if busy.
  Future<int> start() async {
    Object? lastErr;
    for (var p = port; p < port + 8; p++) {
      try {
        final server = await HttpServer.bind(InternetAddress.anyIPv4, p, shared: false);
        _http = server;
        server.listen(_onRequest, onError: (e) {});
        _lastTick = DateTime.now();
        _ticker = Timer.periodic(const Duration(milliseconds: 33), (_) => _tick());
        _started = true;
        return p;
      } catch (e) {
        lastErr = e;
      }
    }
    throw StateError('Could not bind a port: $lastErr');
  }

  Future<void> stop() async {
    _ticker?.cancel();
    _ticker = null;
    for (final p in _players.values) {
      try { await p.ws.close(); } catch (_) {}
    }
    _players.clear();
    await _http?.close(force: true);
    _http = null;
    _started = false;
  }

  Future<void> _onRequest(HttpRequest req) async {
    final res = req.response;
    res.headers.set('Cache-Control', 'no-store');
    try {
      final path = req.uri.path;
      if (path == '/ws') {
        if (WebSocketTransformer.isUpgradeRequest(req)) {
          final ws = await WebSocketTransformer.upgrade(req);
          _onSocket(ws, req.uri.queryParameters['host'] == '1');
        } else {
          res.statusCode = HttpStatus.badRequest;
          await res.close();
        }
        return;
      }
      if (path == '/favicon.ico') {
        res.statusCode = HttpStatus.noContent;
        await res.close();
        return;
      }
      if (path == '/ping') {
        res.headers.contentType = ContentType.text;
        res.write('ok');
        await res.close();
        return;
      }
      if (path == '/stats') {
        res.headers.contentType = ContentType.json;
        res.write(jsonEncode({
          'phase': phase,
          'mode': mode,
          'players': _players.length,
          'round': roundNo,
          'roundWins': roundWins,
          'names': _players.values.map((p) => p.name).toList(),
          'bullets': _bullets.length,
          'shots': _shots,
          'firing': _players.values.where((p) => p.fire).length,
          'fireFlags': _players.values.map((p) => p.fire ? 1 : 0).toList(),
          'hold': holdLeft > 0 ? holdLeft : 0,
          'page': '${_pageW.round()}x${_pageH.round()}@${_pageDpr}',
          'pageLand': _pageLand,
          'footer': '$_pageFt..$_pageFb $_pageFd',
        }));
        await res.close();
        return;
      }
      final name = (path == '/' || path.isEmpty) ? 'index.html' : path.substring(1);
      if (!assets.contains(name)) {
        res.statusCode = HttpStatus.notFound;
        await res.close();
        return;
      }
      var bytes = _cache[name];
      if (bytes == null) {
        bytes = await loadAsset(name);
        _cache[name] = bytes;
      }
      final ext = name.contains('.') ? name.split('.').last : 'html';
      res.headers.set('Content-Type', _mime[ext] ?? 'application/octet-stream');
      // the page is served from the app itself, so a cached copy can only ever be
      // stale after an update: never let the WebView keep one
      res.headers.set('Cache-Control', 'no-store, must-revalidate');
      res.add(bytes);
      await res.close();
    } catch (e) {
      try {
        res.statusCode = HttpStatus.internalServerError;
        await res.close();
      } catch (_) {}
    }
  }

  // ---------------------------------------------------------------- sockets
  void _onSocket(WebSocket ws, bool wantsHost) {
    final id = 'p${++_seq}';
    final team = _pickTeam();
    final p = _Player(id, ws, team);
    final spawn = _spawnFor(team);
    p.x = spawn[0];
    p.y = spawn[1];
    p.name = 'Player $id';
    if (wantsHost && _hostId == null) _hostId = id;
    if (wantsHost) _hostId ??= id;

    if (_players.length >= kMaxPlayers) {
      try {
        ws.add(jsonEncode({'t': 'full'}));
        ws.close();
      } catch (_) {}
      return;
    }

    _players[id] = p;
    ws.add(jsonEncode({
      't': 'welcome',
      'id': id,
      'team': team,
      'world': {'w': kWorldW, 'h': kWorldH},
      'walls': kWalls,
      'mode': mode,
    }));

    ws.listen(
      (data) => _onMessage(p, data),
      onDone: () => _drop(id),
      onError: (_) => _drop(id),
      cancelOnError: true,
    );
    _broadcast();
  }

  void _drop(String id) {
    final p = _players.remove(id);
    if (p == null) return;
    if (_hostId == id) _hostId = _players.keys.isEmpty ? null : _players.keys.first;
    if (phase == 'playing' && _players.isEmpty) _toLobby();
    _broadcast();
  }

  int _pickTeam() {
    var b = 0, r = 0;
    for (final p in _players.values) {
      if (p.team == 0) b++; else r++;
    }
    final cap = mode;
    if (b < cap && b <= r) return 0;
    if (r < cap) return 1;
    return b <= r ? 0 : 1;
  }

  List<double> _spawnFor(int team) {
    final base = team == 0 ? 0 : 2;
    final used = <int>{};
    for (final p in _players.values) {
      if (p.team == team) used.add(p.spawnSlot);
    }
    final slot = used.contains(0) ? 1 : 0;
    return kSpawns[base + slot];
  }

  void _onMessage(_Player p, dynamic raw) {
    Map<String, dynamic> m;
    try {
      m = jsonDecode(raw as String) as Map<String, dynamic>;
    } catch (_) {
      return;
    }
    final isHost = p.id == _hostId;
    switch (m['t']) {
      case 'join':
        var nm = (m['name'] as String?)?.trim() ?? '';
        if (nm.isEmpty) nm = 'Player';
        p.name = nm.length > 12 ? nm.substring(0, 12) : nm;
        final lk = m['look'] as String?;
        if (lk != null && lk.isNotEmpty) p.look = lk;
        break;
      case 'name':
        var nm = (m['name'] as String?)?.trim() ?? '';
        if (nm.isEmpty) nm = 'Player';
        p.name = nm.length > 12 ? nm.substring(0, 12) : nm;
        break;
      case 'look':
        final lk = m['look'] as String?;
        if (lk != null && lk.isNotEmpty) p.look = lk;
        break;
      case 'team':
        if (phase != 'lobby') break;
        final team = (m['team'] as num?)?.toInt() ?? 0;
        if (team != 0 && team != 1) break;
        if (team == p.team) break;
        var count = 0;
        for (final o in _players.values) {
          if (o.team == team) count++;
        }
        if (count < mode) p.team = team;
        break;
      case 'ready':
        if (phase == 'lobby') p.ready = m['ready'] == true || m['ready'] == 1;
        break;
      case 'mode':
        if (isHost && phase == 'lobby') {
          final mm = (m['mode'] as num?)?.toInt() ?? 1;
          if (mm == 1 || mm == 2) {
            mode = mm;
            _rebalanceTeams();
          }
        }
        break;
      case 'start':
        if (isHost && phase == 'lobby' && _canStart()) _startRound();
        break;
      case 'rematch':
        if (isHost && phase == 'matchEnd') _toLobby();
        break;
      case 'size':
        _pageW = (m['w'] as num?)?.toDouble() ?? 0;
        _pageH = (m['h'] as num?)?.toDouble() ?? 0;
        _pageDpr = (m['dpr'] as num?)?.toDouble() ?? 1;
        _pageLand = (m['land'] as num?)?.toInt() ?? 0;
        _pageFt = (m['ft'] as num?)?.toInt() ?? -1;
        _pageFb = (m['fb'] as num?)?.toInt() ?? -1;
        _pageFd = (m['fd'] as String?) ?? '?';
        break;
      case 'in':
        p.mx = ((m['mx'] as num?)?.toDouble() ?? 0).clamp(-1.0, 1.0).toDouble();
        p.my = ((m['my'] as num?)?.toDouble() ?? 0).clamp(-1.0, 1.0).toDouble();
        p.aim = (m['aim'] as num?)?.toDouble() ?? 0;
        p.fire = m['fire'] == 1 || m['fire'] == true;
        break;
    }
    _broadcast();
  }

  void _rebalanceTeams() {
    var i = 0;
    for (final p in _players.values) {
      p.team = i % 2;
      i++;
    }
  }

  bool _canStart() {
    final need = mode * 2;
    if (_players.length != need) return false;
    var b = 0, r = 0;
    for (final p in _players.values) {
      if (!p.ready) return false;
      if (p.team == 0) b++; else r++;
    }
    return b == mode && r == mode;
  }

  // ---------------------------------------------------------------- match
  void _startRound() {
    roundNo++;
    roundKills = [0, 0];
    _bullets.clear();
    lastWinner = -1;
    timeLeft = kRoundTime;
    holdLeft = 3;
    phase = 'playing';
    var slotB = 0, slotR = 0;
    for (final p in _players.values) {
      p.alive = true;
      p.hp = 100;
      p.rs = 0;
      p.roundKills = 0;
      p.mx = 0; p.my = 0; p.fire = false;
      p.spawnSlot = p.team == 0 ? slotB++ : slotR++;
      final sp = kSpawns[(p.team == 0 ? 0 : 2) + (p.spawnSlot % 2)];
      p.x = sp[0];
      p.y = sp[1];
      p.a = p.team == 0 ? 0 : math.pi;
    }
    _broadcast();
  }

  void _endRound(int winner) {
    lastWinner = winner;
    if (winner == 0 || winner == 1) roundWins[winner]++;
    holdLeft = kHold;
    phase = 'roundEnd';
    for (final p in _players.values) {
      p.mx = 0; p.my = 0; p.fire = false;
    }
    _broadcast();
  }

  void _toLobby() {
    phase = 'lobby';
    roundNo = 0;
    roundWins = [0, 0];
    roundKills = [0, 0];
    lastWinner = -1;
    holdLeft = 0;
    timeLeft = kRoundTime;
    _bullets.clear();
    for (final p in _players.values) {
      p.ready = false;
      p.kills = 0;
      p.deaths = 0;
      p.roundKills = 0;
      p.alive = true;
      p.hp = 100;
      p.mx = 0; p.my = 0; p.fire = false;
    }
    _broadcast();
  }

  void _tick() {
    final now = DateTime.now();
    var dt = now.difference(_lastTick).inMicroseconds / 1e6;
    _lastTick = now;
    if (dt <= 0) return;
    if (dt > 0.2) dt = 0.2;

    if (phase == 'playing') {
      if (holdLeft > 0) {
        holdLeft -= dt;
      } else {
        timeLeft -= dt;
        _simulate(dt);
        if (timeLeft <= 0) {
          final a = roundKills[0], b = roundKills[1];
          _endRound(a == b ? -1 : (a > b ? 0 : 1));
        }
      }
    } else if (phase == 'roundEnd') {
      holdLeft -= dt;
      if (holdLeft <= 0) {
        if (roundWins[0] >= kWinsNeeded || roundWins[1] >= kWinsNeeded) {
          phase = 'matchEnd';
          holdLeft = 0;
        } else {
          _startRound();
        }
      }
    }
    _broadcast();
  }

  void _simulate(double dt) {
    final t = DateTime.now().millisecondsSinceEpoch / 1000.0;
    for (final p in _players.values) {
      if (!p.alive) {
        p.rs -= dt;
        if (p.rs <= 0) _respawn(p);
        continue;
      }
      final len = math.sqrt(p.mx * p.mx + p.my * p.my);
      if (len > 0.08) {
        final nx = p.mx / math.max(1.0, len);
        final ny = p.my / math.max(1.0, len);
        _move(p, nx * kSpeed * dt, ny * kSpeed * dt);
      }
      if (p.fire && t >= p.nextShot) {
        _shots++;
        p.nextShot = t + kFireDelay;
        _bullets.add(_Bullet(
          p.x + math.cos(p.aim) * (kRadius + 8),
          p.y + math.sin(p.aim) * (kRadius + 8),
          p.aim,
          p.team,
          p.id,
        ));
      }
    }
    for (var i = _bullets.length - 1; i >= 0; i--) {
      final b = _bullets[i];
      b.life -= dt;
      if (b.life <= 0) { _bullets.removeAt(i); continue; }
      b.x += math.cos(b.a) * kBulletSpeed * dt;
      b.y += math.sin(b.a) * kBulletSpeed * dt;
      if (_hitsWallPoint(b.x, b.y, 2)) { _bullets.removeAt(i); continue; }
      _Player? victim;
      for (final p in _players.values) {
        if (!p.alive || p.team == b.team) continue;
        final dx = p.x - b.x, dy = p.y - b.y;
        if (dx * dx + dy * dy <= (kRadius + 3) * (kRadius + 3)) { victim = p; break; }
      }
      if (victim != null) {
        _bullets.removeAt(i);
        victim.hp -= kDamage;
        if (victim.hp <= 0) {
          victim.hp = 0;
          victim.alive = false;
          victim.deaths++;
          victim.rs = kRespawn;
          final killer = _players[b.owner];
          if (killer != null) {
            killer.kills++;
            killer.roundKills++;
            roundKills[killer.team]++;
          }
          _send(victim.ws, {'t': 'hit', 'by': b.owner, 'on': victim.id, 'name': killer?.name ?? ''});
          _send(killer?.ws, {'t': 'hit', 'by': b.owner, 'on': victim.id, 'name': victim.name});
          final team = roundKills[0] >= kRoundTarget ? 0 : (roundKills[1] >= kRoundTarget ? 1 : -1);
          if (team >= 0 && phase == 'playing') _endRound(team);
        }
      }
    }
  }

  void _respawn(_Player p) {
    p.alive = true;
    p.hp = 100;
    p.rs = 0;
    final sp = kSpawns[(p.team == 0 ? 0 : 2) + (p.spawnSlot % 2)];
    p.x = sp[0];
    p.y = sp[1];
  }

  void _move(_Player p, double dx, double dy) {
    if (!_hitsWall(p.x + dx, p.y)) p.x += dx;
    if (!_hitsWall(p.x, p.y + dy)) p.y += dy;
  }

  // Bullets are points, not bodies: testing them against walls inflated by the
  // player radius killed every shot fired within 30px of cover, including shots
  // that spawned next to the wall the player was standing against.
  bool _hitsWallPoint(double x, double y, double pad) {
    for (final w in kWalls) {
      final wx = w['x']!.toDouble(), wy = w['y']!.toDouble();
      final ww = w['w']!.toDouble(), wh = w['h']!.toDouble();
      if (x + pad > wx && x - pad < wx + ww && y + pad > wy && y - pad < wy + wh) {
        return true;
      }
    }
    return false;
  }

  bool _hitsWall(double x, double y) {
    for (final w in kWalls) {
      final wx = w['x']!.toDouble(), wy = w['y']!.toDouble();
      final ww = w['w']!.toDouble(), wh = w['h']!.toDouble();
      if (x + kRadius > wx && x - kRadius < wx + ww && y + kRadius > wy && y - kRadius < wy + wh) {
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- output
  void _send(WebSocket? ws, Map<String, dynamic> m) {
    if (ws == null) return;
    try {
      ws.add(jsonEncode(m));
    } catch (_) {}
  }

  void _broadcast() {
    if (!_started || _players.isEmpty) return;
    final msg = jsonEncode(_snapshot());
    for (final p in _players.values) {
      try {
        p.ws.add(msg);
      } catch (_) {}
    }
  }

  Map<String, dynamic> _snapshot() => {
        't': 's',
        'phase': phase,
        'mode': mode,
        'hostId': _hostId,
        'roundNo': roundNo == 0 ? 1 : roundNo,
        'roundWins': roundWins,
        'roundKills': roundKills,
        'timeLeft': double.parse(timeLeft.toStringAsFixed(1)),
        'holdLeft': double.parse(holdLeft.toStringAsFixed(1)),
        'lastWinner': lastWinner,
        'players': _players.values.map((p) => p.toJson(p.id == _hostId)).toList(),
        'bullets': _bullets
            .map((b) => {
                  'x': double.parse(b.x.toStringAsFixed(1)),
                  'y': double.parse(b.y.toStringAsFixed(1)),
                  'a': double.parse(b.a.toStringAsFixed(2)),
                  'team': b.team,
                  'o': b.owner,
                })
            .toList(),
      };
}
