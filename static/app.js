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
  async function api(path, body) {
    const opt = { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.headers['X-VG'] = '1'; opt.body = JSON.stringify(body); }
    let r;
    try { r = await fetch(path, opt); }
    catch (e) { throw new Error('Tidak dapat terhubung ke server'); }
    if (r.status === 401) { location.href = S.panel ? './' : 'login'; throw new Error('Sesi berakhir'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    return j;
  }

  // ---------- konfirmasi & tindakan ----------
  function confirmDlg(title, html, yes, danger) {
    return new Promise(res => {
      const d = $('#dlgConfirm');
      $('#cfTitle').textContent = title;
      $('#cfMsg').innerHTML = html;
      $('#cfYes').textContent = yes || 'Ya';
      $('#cfYes').className = 'btn ' + (danger === false ? 'primary' : 'danger');
      d.returnValue = '';
      d.onclose = () => res(d.returnValue === 'yes');
      d.showModal();
    });
  }
  const P = (p, proto) => '<b>' + p + '/' + String(proto).toUpperCase() + '</b>';
  function describe(a) {
    const d = S.data || {};
    switch (a.action) {
      case 'close_port': {
        const p = (d.ports || []).find(x => x.port === a.port && x.proto === a.proto) || {};
        return ['Tutup port ' + a.port + '/' + a.proto.toUpperCase() + ' dari internet?',
          '<p>Paket dari internet ke port ' + P(a.port, a.proto) + ' (' + esc(p.proc || '?') + ') akan ditolak.</p>' +
          '<p><b>Tetap bisa:</b> dari dalam VPS, dari VPN Gerbangku (router, perangkat WireGuard), dan jaringan internal.</p>' +
          (p.suggest ? '<p class="muted">' + esc(p.suggest.text) + '</p>' : '') + '<p class="muted">Bisa dibuka lagi kapan saja dengan tombol <b>Buka lagi</b>.</p>', 'Tutup dari internet'];
      }
      case 'open_port': return ['Buka lagi port ' + a.port + '/' + a.proto.toUpperCase() + '?', '<p>Port ' + P(a.port, a.proto) + ' kembali bisa diakses dari internet.</p>', 'Buka lagi'];
      case 'block_ip': return ['Blokir IP ' + a.ip + '?', '<p>Semua lalu lintas dari <b class="mono">' + esc(a.ip) + '</b> ke VPS ini ditolak (SSH, panel, dan semua layanan).</p><p class="muted">IP Anda sendiri, IP privat/VPN, dan IP yang pernah login SSH dengan berhasil tidak bisa diblokir.</p>', 'Blokir'];
      case 'unblock_ip': return ['Buka blokir ' + a.ip + '?', '<p>IP <b class="mono">' + esc(a.ip) + '</b> bisa mengakses VPS lagi.</p>', 'Buka blokir', false];
      case 'unban_f2b': return ['Buka blokir fail2ban untuk ' + a.ip + '?', '<p>IP <b class="mono">' + esc(a.ip) + '</b> bisa mencoba login SSH lagi. Bila terus salah sandi, fail2ban akan memblokirnya lagi.</p><p class="muted">Agar tidak pernah diblokir, tambahkan ke IP tepercaya di Pengaturan.</p>', 'Buka blokir', false];
      case 'fail2ban_install': return ['Pasang fail2ban?', '<p>fail2ban dipasang dari apt lalu diaktifkan untuk SSH:</p><ul><li>5 kali salah sandi dalam 10 menit → IP diblokir 1 jam, makin lama bila mengulang (maks. 1 minggu)</li>' +
        '<li><b>Tidak pernah diblokir:</b> IP Anda sekarang (<span class="mono">' + esc(d.me_ip || '?') + '</span>), IP yang login SSH berhasil dalam 24 jam, dan jaringan privat/VPN</li></ul><p class="muted">Berjalan di latar belakang, sekitar 1 menit. Bisa dimatikan lagi.</p>', 'Pasang fail2ban', false];
      case 'fail2ban_disable': return ['Matikan fail2ban?', '<p>IP yang menebak sandi SSH tidak lagi diblokir otomatis.</p>', 'Matikan'];
      case 'ssh_password_off': return ['Matikan login SSH dengan sandi?', '<p>Setelah ini SSH <b>hanya menerima kunci SSH</b>. Saat ini ada <b>' + esc((d.sshd || {}).root_keys) + '</b> kunci terdaftar untuk root.</p>' +
        '<p><b>Pastikan Anda bisa login dengan kunci</b> dari setiap komputer/HP yang Anda pakai. Kalau tidak, Anda hanya bisa masuk lewat konsol web provider VPS.</p><p class="muted">Sesi SSH yang sedang terbuka tidak terputus. Konfigurasi diperiksa dengan sshd -t sebelum diterapkan.</p>', 'Matikan login sandi'];
      case 'ssh_password_on': return ['Hidupkan lagi login SSH dengan sandi?', '<p>SSH kembali menerima sandi.</p>', 'Hidupkan', false];
      case 'security_updates': return ['Pasang pembaruan keamanan?', '<p>Menjalankan <span class="mono">unattended-upgrade</span> untuk ' + esc((d.updates || {}).security || '') + ' pembaruan keamanan.</p><p class="muted">Berjalan di latar belakang, bisa beberapa menit. Layanan yang paketnya diperbarui bisa restart sebentar. Proses ini tidak bisa dibatalkan.</p>', 'Pasang pembaruan', false];
    }
    return ['Lanjutkan?', '', 'Ya'];
  }
  async function act(a) {
    const [t, h, y, danger] = describe(a);
    if (!await confirmDlg(t, h, y, danger)) return;
    try {
      const r = await api('api/action', a);
      toast(r.message || 'Selesai', 'ok');
      setTimeout(load, 1500);
    } catch (e) { toast(e.message, 'err'); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    e.preventDefault();
    const a = { action: b.dataset.act };
    if (b.dataset.port) { a.port = +b.dataset.port; a.proto = b.dataset.proto; }
    if (b.dataset.ip) a.ip = b.dataset.ip;
    act(a);
  });
  const btn = (label, a, cls) => '<button class="btn sm ' + (cls || '') + '" data-act="' + a.action + '"' + (a.port ? ' data-port="' + a.port + '" data-proto="' + a.proto + '"' : '') + (a.ip ? ' data-ip="' + esc(a.ip) + '"' : '') + '>' + label + '</button>';
  const ACT_LABEL = { close_port: 'Tutup dari internet', fail2ban_install: 'Pasang fail2ban', security_updates: 'Pasang pembaruan' };

  // ---------- render ----------
  const LVL ={ crit: ['crit', 'KRITIS'], warn: ['warn', 'PERIKSA'], info: ['', 'INFO'], ok: ['ok', 'AMAN'] };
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
        (c.hint ? '<div class="vg-hint">' + esc(c.hint) + '</div>' : '') + '</div>' +
        (c.action && !(d.job && d.job.running) ? '<div class="vg-chk-a">' + btn(ACT_LABEL[c.action.action] || 'Perbaiki', c.action, c.level === 'crit' ? 'danger' : 'primary') + '</div>' : '') + '</div>';
    }).join('');

    // Grafik serangan per jam
    const mx = Math.max(1, ...ssh.hours);
    const nBlk = (d.blocked || []).length + ((d.fail2ban || {}).ips || []).length;
    $('#sshSum').innerHTML = fmtNum(ssh.fails) + ' percobaan · ' + (d.fail2ban.active ? 'fail2ban aktif' : 'fail2ban tidak aktif') +
      ' · <a href="#blkPanel">' + nBlk + ' IP diblokir ↓</a>';
    $('#sshBars').innerHTML = ssh.hours.map((n, i) => '<div class="vg-bar" title="' + (23 - i ? (23 - i) + ' jam lalu' : 'jam ini') + ': ' + fmtNum(n) + ' percobaan"><i style="height:' + Math.max(n ? 3 : 0, n / mx * 100) + '%"></i></div>').join('');
    const blockedSet = new Set((d.blocked || []).map(x => x.ip));
    const f2bSet = new Set((d.fail2ban || {}).ips || []);
    const ipAct = ip => blockedSet.has(ip) ? '<span class="vg-blk"><span class="tag ok">diblokir</span>' + btn('Buka', { action: 'unblock_ip', ip }, 'ghost') + '</span>'
      : f2bSet.has(ip) ? '<span class="vg-blk"><span class="tag ok" title="Diblokir otomatis oleh fail2ban">fail2ban</span>' + btn('Buka', { action: 'unban_f2b', ip }, 'ghost') + '</span>'
      : btn('Blokir', { action: 'block_ip', ip }, 'ghost');
    const list = (arr, key) => arr.length ? arr.map(x => key === 'ip'
      ? '<div class="vg-iprow"><span class="mono" title="' + esc(x.ip) + '">' + esc(x.ip) + '</span><b class="num">' + fmtNum(x.n) + '</b>' + ipAct(x.ip) +
        '<span class="vg-meter"><i style="width:' + (x.n / arr[0].n * 100) + '%"></i></span></div>'
      : '<div class="vg-row"><span>' + esc(x[key]) + '</span><span class="vg-meter"><i style="width:' + (x.n / arr[0].n * 100) + '%"></i></span><b class="num">' + fmtNum(x.n) + '</b></div>').join('') : '<div class="empty">Tidak ada</div>';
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
    const busy = d.job && d.job.running;
    const pwOn = c.passwordauthentication !== 'no';
    $('#sshConf').innerHTML = c.ok ?
      kv('Port SSH', (c.ports || []).join(', ')) +
      kv('Login root', yn(c.permitrootlogin, 'prohibit-password')) +
      kv('Login dengan sandi', yn(c.passwordauthentication, 'no') + (pwOn
        ? (c.root_keys > 0 ? btn('Matikan', { action: 'ssh_password_off' }, 'ghost') : '<span class="muted sm">pasang kunci SSH dulu</span>')
        : btn('Hidupkan', { action: 'ssh_password_on' }, 'ghost'))) +
      kv('Kunci SSH root', fmtNum(c.root_keys)) +
      kv('fail2ban', '<span class="tag ' + (d.fail2ban.active ? 'ok' : 'warn') + '">' + (d.fail2ban.active ? 'aktif' + (isNum(d.fail2ban.banned) ? ' · ' + d.fail2ban.banned + ' diblokir' : '') : 'tidak aktif') + '</span>' +
        (busy ? '' : d.fail2ban.active ? btn('Matikan', { action: 'fail2ban_disable' }, 'ghost') : btn('Pasang', { action: 'fail2ban_install' }, 'primary')))
      : '<div class="empty">Pengaturan SSH tidak terbaca</div>';

    // Port
    const ACC = { internet: ['crit', 'Internet'], filtered: ['ok', 'Diblokir'], unknown: ['warn', 'Tidak pasti'], internal: ['', 'Internal'], local: ['ok', 'Lokal'] };
    const SG = { essential: ['ok', 'WAJIB'], used: ['', 'DIPAKAI'], suggest_close: ['warn', 'TUTUP'], unused: ['warn', 'TIDAK DIPAKAI'], watching: ['', 'DIAMATI'], closed: ['ok', 'DITUTUP'] };
    let nSug = 0;
    $('#ports').innerHTML = d.ports.map(p => {
      const a = ACC[p.exposure] || ACC.unknown;
      const cls = p.exposure === 'internet' && p.status === 'ok' ? '' : a[0];
      const sg = p.suggest;
      let note = esc(p.note), action = '';
      if (sg) {
        const t = SG[sg.code] || ['', ''];
        note = '<span class="tag ' + (p.status === 'crit' ? 'crit' : t[0]) + '">' + t[1] + '</span> ' + esc(sg.text);
        if (sg.code === 'closed') action = btn('Buka lagi', { action: 'open_port', port: p.port, proto: p.proto }, 'ghost');
        else if (sg.code !== 'essential' && (sg.close || p.status === 'crit')) { action = btn('Tutup', { action: 'close_port', port: p.port, proto: p.proto }, sg.close ? 'primary' : 'ghost'); nSug += sg.close ? 1 : 0; }
        else if (sg.code !== 'essential') action = btn('Tutup', { action: 'close_port', port: p.port, proto: p.proto }, 'ghost');
      } else if (p.status !== 'ok') note = '<span class="tag ' + p.status + '">' + (p.status === 'crit' ? 'KRITIS' : 'PERIKSA') + '</span> ' + note;
      return '<tr class="' + (p.status !== 'ok' ? 'vg-row-' + p.status : '') + '"><td class="num"><b>' + p.port + '</b> <span class="muted sm">' + p.proto.toUpperCase() + '</span></td><td>' + esc(p.proc || '—') + '</td><td class="mono sm">' + esc(p.addr) + '</td>' +
        '<td><span class="tag ' + cls + '">' + a[1] + '</span></td><td class="vg-sg">' + note + '</td><td class="r">' + action + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="empty">Tidak terbaca</td></tr>';
    $('#portSum').textContent = nSug ? nSug + ' disarankan ditutup' : (d.firewall.guard ? 'diamati lewat penghitung firewall' : 'penghitung firewall belum aktif');

    // IP diblokir (manual + fail2ban) & riwayat
    const bl = d.blocked || [], fb = (d.fail2ban || {}).ips || [];
    $('#blkSum').textContent = bl.length + ' manual · ' + (d.fail2ban.active ? fb.length + ' oleh fail2ban' : 'fail2ban tidak aktif');
    $('#blocked').innerHTML = (bl.length || fb.length) ?
      bl.slice().reverse().map(x => '<div class="vg-kv-r"><span class="mono vg-ipfull">' + esc(x.ip) + '</span><span><span class="tag">manual</span><span class="muted sm">' + fmtTime(x.at) + '</span>' + btn('Buka blokir', { action: 'unblock_ip', ip: x.ip }, 'ghost') + '</span></div>').join('') +
      fb.map(ip => '<div class="vg-kv-r"><span class="mono vg-ipfull">' + esc(ip) + '</span><span><span class="tag ok" title="Diblokir otomatis, lepas sendiri setelah lama blokir habis">fail2ban</span>' + btn('Buka blokir', { action: 'unban_f2b', ip }, 'ghost') + '</span></div>').join('')
      : '<div class="empty">Belum ada IP yang diblokir</div>';
    $('#meIp').innerHTML = 'IP Anda: <span class="mono">' + esc(d.me_ip || '?') + '</span> (dilindungi)';
    const hs = d.history || [];
    $('#history').innerHTML = hs.length ? hs.slice(0, 12).map(h => '<div class="vg-kv-r"><span><b>' + esc(h.action) + '</b> <span class="muted sm">' + esc(h.detail) + '</span></span><span><span class="tag ' + (h.ok ? 'ok' : 'crit') + '">' + (h.ok ? 'berhasil' : 'gagal') + '</span><span class="muted sm">' + fmtTime(h.ts) + ' · ' + esc(h.user) + '</span></span></div>').join('') : '<div class="empty">Belum ada tindakan</div>';

    // Proses latar belakang
    const j = d.job || {};
    $('#jobPanel').hidden = !j.title || (!j.running && Date.now() / 1000 - j.started > 1800);
    if (j.title) {
      $('#jobTitle').textContent = j.title;
      $('#jobState').className = 'tag ' + (j.running ? 'warn' : j.ok ? 'ok' : 'crit');
      $('#jobState').textContent = j.running ? 'berjalan…' : j.ok ? 'selesai' : 'gagal';
      const lg = $('#jobLog'); lg.textContent = (j.log || '').split('\n').slice(-14).join('\n'); lg.scrollTop = lg.scrollHeight;
    }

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
      kv('Pembaruan', u.ok ? (u.security ? '<span class="tag warn">' + u.security + ' keamanan</span> ' : '<span class="tag ok">keamanan terbaru</span> ') + '<span class="muted sm">' + u.total + ' paket · dicek ' + ago(u.at) + '</span>' +
        (u.security && !busy ? btn('Pasang', { action: 'security_updates' }, 'ghost') : '') : '<span class="muted">belum dicek</span>') +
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
      const wasRunning = S.data && S.data.job && S.data.job.running;
      S.data = d;
      render(d);
      const running = d.job && d.job.running;
      if (wasRunning && !running) {
        toast(d.job.title + (d.job.ok ? ' selesai' : ' gagal, lihat log'), d.job.ok ? 'ok' : 'err');
        api('api/refresh', { updates: true }).catch(() => {});
        return schedule(5000);
      }
      schedule(running ? 4000 : 60000);
    } catch (e) {
      $('#liveDot').className = 'pulse bad';
      $('#liveTxt').textContent = 'Gagal memuat';
      toast(e.message, 'err');
      schedule(30000);
    }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(load, ms); }

  $('#btnRefresh').addEventListener('click', async () => {
    try { await api('api/refresh', {}); toast('Data sedang dikumpulkan ulang…', 'ok'); setTimeout(load, 4000); }
    catch (e) { toast(e.message, 'err'); }
  });
  // ---------- Pengaturan ----------
  const SET_GROUPS = [
    ['fail2ban (SSH)', 'Berlaku saat fail2ban dipasang lewat VPS Guard. Perubahan langsung diterapkan bila fail2ban sudah aktif.',
      ['f2b_maxretry', 'f2b_findtime', 'f2b_bantime', 'f2b_maxtime', 'f2b_increment']],
    ['IP & jaringan tepercaya', 'Tidak pernah diblokir (fail2ban maupun blokir manual), dihitung sebagai VPN/internal, dan tetap bisa melewati port yang ditutup. Satu IP atau jaringan per baris, misalnya IP kantor atau 203.0.113.0/24.',
      ['trusted']],
    ['Saran port', 'Port di daftar "selalu wajib terbuka" tidak akan disarankan ditutup dan tidak bisa ditutup. Format: 2128 atau 1194/udp, satu per baris.',
      ['keep_open', 'min_obs_hours', 'act_kb']],
    ['Peringatan', '', ['warn_ssh_fails', 'warn_disk', 'warn_mem']],
    ['Pengumpulan data', '', ['interval', 'apt_hours']],
  ];
  function setField(k, sp, v) {
    const id = 'set_' + k;
    if (sp.type === 'bool') return '<label class="chk vg-set-wide"><input type="checkbox" id="' + id + '" data-k="' + k + '"' + (v ? ' checked' : '') + '> ' + esc(sp.label) + '</label>';
    if (sp.type === 'nets' || sp.type === 'ports') return '<div class="vg-set-wide"><label for="' + id + '">' + esc(sp.label) + '</label><textarea id="' + id + '" data-k="' + k + '" rows="3" spellcheck="false" autocapitalize="none" placeholder="' + (sp.type === 'nets' ? '203.0.113.10&#10;198.51.100.0/24' : '2128&#10;1194/udp') + '">' + esc((v || []).join('\n')) + '</textarea></div>';
    return '<div><label for="' + id + '">' + esc(sp.label) + '</label><input id="' + id + '" data-k="' + k + '" type="number" min="' + sp.min + '" max="' + sp.max + '" value="' + esc(v) + '"><div class="muted sm">bawaan ' + esc(sp.default) + ' · ' + sp.min + '–' + sp.max + '</div></div>';
  }
  function openSettings(values) {
    const d = S.data || {}, spec = d.settings_spec || {}, cur = values || d.settings || {};
    $('#setBody').innerHTML = SET_GROUPS.map(g => '<section class="vg-set-sec"><h4>' + esc(g[0]) + '</h4>' + (g[1] ? '<p class="muted sm">' + esc(g[1]) + '</p>' : '') +
      '<div class="vg-set-grid">' + g[2].filter(k => spec[k]).map(k => setField(k, spec[k], cur[k])).join('') + '</div></section>').join('') +
      (d.me_ip ? '<p class="muted sm">IP Anda sekarang: <span class="mono">' + esc(d.me_ip) + '</span></p>' : '');
    const dl = $('#dlgSettings');
    if (!dl.open) dl.showModal();
  }
  $('#btnSettings').addEventListener('click', () => { if (!S.data) return toast('Data belum siap', 'err'); openSettings(); });
  $('#setDefaults').addEventListener('click', () => {
    const spec = (S.data || {}).settings_spec || {};
    openSettings(Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.default])));
    toast('Nilai bawaan diisi. Klik Simpan untuk menerapkan.', 'info');
  });
  document.querySelectorAll('#dlgSettings [data-close]').forEach(b => b.addEventListener('click', () => $('#dlgSettings').close()));
  $('#setForm').addEventListener('submit', async e => {
    e.preventDefault();
    const spec = (S.data || {}).settings_spec || {}, out = {};
    document.querySelectorAll('#setBody [data-k]').forEach(el => {
      const k = el.dataset.k, t = (spec[k] || {}).type;
      out[k] = t === 'bool' ? el.checked : (t === 'nets' || t === 'ports') ? el.value.split(/[\n,]+/).map(x => x.trim()).filter(Boolean) : el.value;
    });
    try {
      const r = await api('api/action', { action: 'save_settings', settings: out });
      $('#dlgSettings').close();
      toast(r.message || 'Tersimpan', 'ok');
      api('api/refresh', {}).catch(() => {});
      setTimeout(load, 2500);
    } catch (err) { toast(err.message, 'err'); }
  });

  $('#blkForm').addEventListener('submit', e => {
    e.preventDefault();
    const ip = $('#blkIp').value.trim();
    if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return toast('Alamat IP tidak valid', 'err');
    act({ action: 'block_ip', ip }).then(() => { $('#blkIp').value = ''; });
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
