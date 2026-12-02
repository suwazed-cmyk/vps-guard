/* VPS Guard — frontend (vanilla JS, tanpa library eksternal). Gaya mengikuti NOC Monitor. */
'use strict';
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNum = v => typeof v === 'number' && isFinite(v);
  const pad = n => String(n).padStart(2, '0');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const fmtNum = n => isNum(n) ? n.toLocaleString('id-ID') : '—';
  function fmtBytes(n) {
    if (!isNum(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return n.toFixed(n >= 100 || i === 0 ? 0 : 1).replace('.', ',') + ' ' + u[i];
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if (d) return d + ' hari ' + h + ' jam';
    if (h) return h + ' jam ' + m + ' mnt';
    return m + ' mnt';
  }
  function fmtTime(ts) {
    const d = new Date(ts * 1000), now = new Date();
    return (d.toDateString() === now.toDateString() ? '' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function ago(ts) {
    const s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 60) return 'baru saja';
    if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
    return Math.floor(s / 3600) + ' jam lalu';
  }

  // ---------- toast (selalu di lapisan teratas) ----------
  function toast(msg, type) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.textContent = msg;
    if (box.showPopover) { try { if (!box.matches(':popover-open')) box.showPopover(); } catch (e) { /* abaikan */ } }
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); if (!box.children.length && box.hidePopover) { try { box.hidePopover(); } catch (e) { /* abaikan */ } } }, 220); }, type === 'err' ? 5500 : 3000);
  }

  // ---------- API ----------
  const S = { data: null, panel: false };
  async function api(path, post) {
    let r;
    try { r = await fetch(path, { method: post ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store' }); }
    catch (e) { throw new Error('Tidak dapat terhubung ke server'); }
    if (r.status === 401) { location.href = S.panel ? './' : 'login'; throw new Error('Sesi berakhir'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    return j;
  }

  // ---------- render ----------
  const LVL = { crit: ['crit', 'KRITIS'], warn: ['warn', 'PERIKSA'], info: ['', 'INFO'], ok: ['ok', 'AMAN'] };
  const kpi = (label, value, sub, cls) => '<div class="kpi ' + (cls || '') + '"><div class="l">' + label + '</div><div class="v">' + value + '</div><div class="s">' + (sub || '&nbsp;') + '</div></div>';

  function render(d) {
    const sy = d.system, ssh = d.ssh;
    S.panel = !!d.panel;
    $('#btnLogout').hidden = !!d.panel || !!d.demo;
    $('#demoBanner').hidden = !d.demo;
    $('#host').textContent = sy.host || '';
    $('#meta').textContent = [sy.os, 'kernel ' + sy.kernel, 'menyala ' + fmtDur(sy.uptime)].join(' · ');
    $('#liveDot').className = 'pulse ok';
    $('#liveTxt').textContent = 'Diperbarui ' + fmtTime(d.at);

    // KPI
    const crit = d.checks.filter(c => c.level === 'crit').length, warn = d.checks.filter(c => c.level === 'warn').length;
    const grade = d.score >= 90 ? 'Baik' : d.score >= 70 ? 'Cukup' : d.score >= 40 ? 'Lemah' : 'Rawan';
    const sc = d.score >= 90 ? 'ok' : d.score >= 70 ? 'warn' : 'bad';
    const pub = d.ports.filter(p => p.exposure === 'internet');
    const odd = d.ports.filter(p => p.status !== 'ok');
    const svcOn = d.services.filter(s => s.active === 'active').length;
    $('#kpis').innerHTML =
      kpi('Skor keamanan', '<span class="vg-' + sc + '">' + d.score + '</span><small>/100</small>', grade + ' · ' + crit + ' kritis · ' + warn + ' periksa', sc === 'bad' ? 'bad' : sc === 'ok' ? 'ok' : '') +
      kpi('Percobaan login SSH gagal', fmtNum(ssh.fails), 'dari ' + fmtNum(ssh.unique_ips) + ' IP · 24 jam', ssh.fails > 1000 && !d.fail2ban.active ? 'bad' : '') +
      kpi('Port terbuka ke internet', pub.length, odd.length ? '<span class="vg-warn">' + odd.length + ' perlu diperiksa</span>' : 'semua wajar', odd.length ? 'bad' : 'ok') +
      kpi('Layanan aktif', svcOn + '<small>/' + d.services.length + '</small>', svcOn === d.services.length ? 'semua berjalan' : (d.services.length - svcOn) + ' tidak aktif', svcOn === d.services.length ? 'ok' : 'bad');

    // Pemeriksaan
    $('#chkSum').textContent = crit + warn ? (crit ? crit + ' kritis · ' : '') + warn + ' perlu diperiksa' : 'tidak ada masalah mendesak';
    $('#checks').innerHTML = d.checks.map(c => {
      const l = LVL[c.level] || LVL.info;
      return '<div class="vg-chk ' + c.level + '"><span class="tag ' + l[0] + '">' + l[1] + '</span><div class="vg-chk-b"><b>' + esc(c.title) + '</b>' +
        (c.detail ? '<div class="muted">' + esc(c.detail) + '</div>' : '') +
        (c.hint ? '<div class="vg-hint">' + esc(c.hint) + '</div>' : '') + '</div></div>';
    }).join('');

    // Grafik serangan per jam
    const mx = Math.max(1, ...ssh.hours);
    $('#sshSum').textContent = fmtNum(ssh.fails) + ' percobaan · ' + (d.fail2ban.active ? 'fail2ban aktif' + (isNum(d.fail2ban.banned) ? ' · ' + d.fail2ban.banned + ' IP diblokir' : '') : 'fail2ban tidak aktif');
    $('#sshBars').innerHTML = ssh.hours.map((n, i) => '<div class="vg-bar" title="' + (23 - i ? (23 - i) + ' jam lalu' : 'jam ini') + ': ' + fmtNum(n) + ' percobaan"><i style="height:' + Math.max(n ? 3 : 0, n / mx * 100) + '%"></i></div>').join('');
    const list = (arr, key) => arr.length ? arr.map(x => '<div class="vg-row"><span class="' + (key === 'ip' ? 'mono' : '') + '">' + esc(x[key]) + '</span><span class="vg-meter"><i style="width:' + (x.n / arr[0].n * 100) + '%"></i></span><b class="num">' + fmtNum(x.n) + '</b></div>').join('') : '<div class="empty">Tidak ada</div>';
    $('#topIps').innerHTML = list(ssh.top_ips.slice(0, 6), 'ip');
    $('#topUsers').innerHTML = list(ssh.top_users.slice(0, 6), 'user');

    // Login berhasil
    const lg = ssh.logins.slice().reverse();
    $('#loginSum').textContent = lg.length + ' login';
    $('#logins').innerHTML = lg.length ? lg.slice(0, 12).map(x => '<tr><td class="num">' + fmtTime(x.ts) + '</td><td>' + esc(x.user) + '</td><td class="mono">' + esc(x.ip) +
      (x.new ? ' <span class="tag warn">IP BARU</span>' : '') + '</td><td><span class="tag ' + (x.method === 'publickey' ? 'ok' : 'warn') + '">' + (x.method === 'publickey' ? 'kunci' : x.method === 'password' ? 'sandi' : esc(x.method)) + '</span></td></tr>').join('')
      : '<tr><td colspan="4" class="empty">Tidak ada login dalam 24 jam</td></tr>';
    const c = d.sshd;
    const yn = (v, good) => '<span class="tag ' + (v === good ? 'ok' : 'warn') + '">' + esc(v || '?') + '</span>';
    $('#sshConf').innerHTML = c.ok ?
      kv('Port SSH', (c.ports || []).join(', ')) +
      kv('Login root', yn(c.permitrootlogin, 'prohibit-password')) +
      kv('Login dengan sandi', yn(c.passwordauthentication, 'no')) +
      kv('Kunci SSH root', fmtNum(c.root_keys)) +
      kv('fail2ban', '<span class="tag ' + (d.fail2ban.active ? 'ok' : 'warn') + '">' + (d.fail2ban.active ? 'aktif' : 'tidak aktif') + '</span>')
      : '<div class="empty">Pengaturan SSH tidak terbaca</div>';

    // Port
    const ACC = { internet: ['crit', 'Internet'], filtered: ['ok', 'Diblokir'], unknown: ['warn', 'Tidak pasti'], internal: ['', 'Internal'], local: ['ok', 'Lokal'] };
    $('#ports').innerHTML = d.ports.map(p => {
      const a = ACC[p.exposure] || ACC.unknown;
      const cls = p.exposure === 'internet' && p.status === 'ok' ? '' : a[0];
      return '<tr class="' + (p.status !== 'ok' ? 'vg-row-' + p.status : '') + '"><td class="num"><b>' + p.port + '</b> <span class="muted sm">' + p.proto.toUpperCase() + '</span></td><td>' + esc(p.proc || '—') + '</td><td class="mono sm">' + esc(p.addr) + '</td>' +
        '<td><span class="tag ' + cls + '">' + a[1] + '</span></td><td>' + (p.status !== 'ok' ? '<span class="tag ' + p.status + '">' + (p.status === 'crit' ? 'KRITIS' : 'PERIKSA') + '</span> ' : '') + esc(p.note) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="empty">Tidak terbaca</td></tr>';

    // Layanan
    $('#svcSum').textContent = svcOn + ' dari ' + d.services.length + ' aktif';
    $('#services').innerHTML = d.services.map(s => '<tr><td><span class="pulse ' + (s.active === 'active' ? 'ok' : 'bad') + '"></span> ' + esc(s.label) + '</td><td class="mono sm">' + esc(s.unit) + '</td><td><span class="tag ' + (s.active === 'active' ? 'ok' : 'crit') + '">' + esc(s.active === 'active' ? (s.sub === 'exited' ? 'aktif' : 'berjalan') : s.active) + '</span></td></tr>').join('');

    // Sistem
    const memPct = sy.mem_total ? sy.mem_used / sy.mem_total * 100 : 0;
    const dskPct = sy.disk_total ? sy.disk_used / sy.disk_total * 100 : 0;
    const u = d.updates;
    $('#system').innerHTML =
      kv('Beban CPU', sy.load.map(x => x.toFixed(2)).join(' · ') + ' <span class="muted sm">(' + sy.cpus + ' CPU)</span>') +
      kv('RAM', meter(memPct) + fmtBytes(sy.mem_used) + ' / ' + fmtBytes(sy.mem_total)) +
      kv('Disk /', meter(dskPct) + fmtBytes(sy.disk_used) + ' / ' + fmtBytes(sy.disk_total)) +
      kv('Menyala', fmtDur(sy.uptime)) +
      kv('Sistem', esc(sy.os) + ' <span class="muted sm">' + esc(sy.kernel) + '</span>') +
      kv('Pembaruan', u.ok ? (u.security ? '<span class="tag warn">' + u.security + ' keamanan</span> ' : '<span class="tag ok">keamanan terbaru</span> ') + '<span class="muted sm">' + u.total + ' paket · dicek ' + ago(u.at) + '</span>' : '<span class="muted">belum dicek</span>') +
      kv('Perlu reboot', sy.reboot ? '<span class="tag warn">ya</span>' : '<span class="tag ok">tidak</span>') +
      kv('Firewall INPUT', 'kebijakan <b>' + esc(d.firewall.policy) + '</b> · ' + d.firewall.rules + ' aturan');

    $('#foot').innerHTML = 'VPS Guard v' + esc(d.version) + ' · © suwazed';
  }
  const kv = (k, v) => '<div class="vg-kv-r"><span class="muted">' + k + '</span><span>' + v + '</span></div>';
  const meter = p => '<span class="vg-meter sm ' + (p >= 90 ? 'bad' : p >= 75 ? 'warn' : '') + '"><i style="width:' + Math.min(100, p) + '%"></i></span>';

  // ---------- muat ----------
  let timer = null;
  async function load() {
    try {
      const d = await api('api/status');
      if (d.loading) { $('#liveTxt').textContent = 'Mengumpulkan data…'; schedule(3000); return; }
      S.data = d;
      render(d);
      schedule(60000);
    } catch (e) {
      $('#liveDot').className = 'pulse bad';
      $('#liveTxt').textContent = 'Gagal memuat';
      toast(e.message, 'err');
      schedule(30000);
    }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(load, ms); }

  $('#btnRefresh').addEventListener('click', async () => {
    try { await api('api/refresh', true); toast('Data sedang dikumpulkan ulang…', 'ok'); setTimeout(load, 4000); }
    catch (e) { toast(e.message, 'err'); }
  });
  $('#btnTheme').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('vg.theme', t); } catch (e) { /* abaikan */ }
    $('meta[name=theme-color]').setAttribute('content', t === 'dark' ? '#0E1626' : '#2563EB');
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
