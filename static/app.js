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
      case 'fail2ban_disable': return ['Nonaktifkan fail2ban?', '<p>IP yang menebak sandi SSH tidak lagi diblokir otomatis. IP yang sedang diblokir fail2ban ikut dibuka.</p><p class="muted">Paket tetap terpasang; bisa diaktifkan lagi kapan saja.</p>', 'Nonaktifkan'];
      case 'fail2ban_enable': return ['Aktifkan fail2ban?', '<p>fail2ban diaktifkan lagi untuk SSH dengan aturan di Pengaturan (' + esc((d.settings || {}).f2b_maxretry || 5) + '× salah dalam ' + esc((d.settings || {}).f2b_findtime || 10) + ' menit → blokir ' + esc((d.settings || {}).f2b_bantime || 60) + ' menit).</p><p class="muted">IP Anda (<span class="mono">' + esc(d.me_ip || '?') + '</span>), IP yang login SSH berhasil, IP tepercaya, dan jaringan privat tidak pernah diblokir.</p>', 'Aktifkan', false];
      case 'ssh_password_off': return ['Matikan login SSH dengan sandi?', '<p>Setelah ini SSH <b>hanya menerima kunci SSH</b>. Saat ini ada <b>' + esc((d.sshd || {}).root_keys) + '</b> kunci terdaftar untuk root.</p>' +
        '<p><b>Pastikan Anda bisa login dengan kunci</b> dari setiap komputer/HP yang Anda pakai. Kalau tidak, Anda hanya bisa masuk lewat konsol web provider VPS.</p><p class="muted">Sesi SSH yang sedang terbuka tidak terputus. Konfigurasi diperiksa dengan sshd -t sebelum diterapkan.</p>', 'Matikan login sandi'];
      case 'ssh_password_on': return ['Hidupkan lagi login SSH dengan sandi?', '<p>SSH kembali menerima sandi.</p>', 'Hidupkan', false];
      case 'security_updates': return ['Pasang pembaruan keamanan?', '<p>Menjalankan <span class="mono">unattended-upgrade</span> untuk ' + esc((d.updates || {}).security || '') + ' pembaruan keamanan.</p><p class="muted">Berjalan di latar belakang, bisa beberapa menit. Layanan yang paketnya diperbarui bisa restart sebentar. Proses ini tidak bisa dibatalkan.</p>', 'Pasang pembaruan', false];
    }
    return ['Lanjutkan?', '', 'Ya'];
  }
  // Pop-up hasil tindakan: kind = ok | err | run (proses latar belakang dimulai)
  const RS_IC = {
    ok: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
    err: '<svg viewBox="0 0 24 24"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6Z"/></svg>',
    run: '<svg viewBox="0 0 24 24"><path d="M12 4V1L8 5l4 4V6a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8Z"/></svg>',
  };
  function resultDlg(kind, title, msg) {
    return new Promise(res => {
      const d = $('#dlgResult');
      if (d.open) d.close();
      $('#rsIc').className = 'gk-result-ic ' + kind;
      $('#rsIc').innerHTML = RS_IC[kind] || RS_IC.ok;
      $('#rsTitle').textContent = title;
      $('#rsMsg').innerHTML = msg;
      d.onclose = () => res();
      d.showModal();
      $('#rsOk').focus();
    });
  }
  async function act(a) {
    const [t, h, y, danger] = describe(a);
    if (!await confirmDlg(t, h, y, danger)) return false;
    try {
      const r = await api('api/action', a);
      const bg = /latar belakang/.test(r.message || '');
      setTimeout(load, 1200);
      await resultDlg(bg ? 'run' : 'ok', bg ? 'Sedang berjalan' : 'Berhasil',
        '<p>' + esc(r.message || 'Selesai.') + '</p>' + (bg ? '<p class="muted">Progres tampil di bagian atas halaman. Hasil akhirnya akan diberitahukan lewat pop-up.</p>' : ''));
      return true;
    } catch (e) {
      await resultDlg('err', 'Gagal', '<p>' + esc(e.message) + '</p><p class="muted">Tidak ada yang diubah. Detailnya tercatat di Riwayat tindakan.</p>');
      return false;
    }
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
  const ACT_LABEL = { close_port: 'Tutup dari internet', fail2ban_install: 'Pasang fail2ban', fail2ban_enable: 'Aktifkan fail2ban', security_updates: 'Pasang pembaruan', ssh_password_off: 'Matikan login sandi' };

  // ---------- render ----------
  const LVL ={ crit: ['crit', 'KRITIS'], warn: ['warn', 'PERIKSA'], info: ['', 'INFO'], ok: ['ok', 'AMAN'] };
  const kpi = (label, value, sub, cls) => '<div class="kpi ' + (cls || '') + '"><div class="l">' + label + '</div><div class="v">' + value + '</div><div class="s">' + (sub || '&nbsp;') + '</div></div>';

  function render(d) {
    const sy = d.system, ssh = d.ssh;
    S.panel = !!d.panel;
    $('#btnLogout').hidden = !!d.panel || !!d.demo;
    $('#btnPanel').hidden = !d.panel;
    $('#sideVer').textContent = 'v' + d.version;
    $('#userName').textContent = d.user ? d.user.charAt(0).toUpperCase() + d.user.slice(1) : 'Admin';
    $('#demoBanner').hidden = !d.demo;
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
      kpi('Skor keamanan', '<span class="vg-' + sc + '">' + d.score + '</span><small>/100</small>', grade + ' · ' + crit + ' kritis · ' + warn + ' periksa', sc) +
      kpi('Percobaan login SSH gagal', fmtNum(ssh.fails), 'dari ' + fmtNum(ssh.unique_ips) + ' IP · 24 jam', ssh.fails > 1000 && !d.fail2ban.active ? 'bad' : '') +
      kpi('Port terbuka ke internet', pub.length, odd.length ? '<span class="vg-warn">' + odd.length + ' perlu diperiksa</span>' : 'semua wajar', odd.length ? 'warn' : 'ok') +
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
      ' · <a href="#/blokir">' + nBlk + ' IP diblokir →</a>';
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
    $('#topIps').innerHTML = list(ssh.top_ips.slice(0, 10), 'ip');
    $('#topUsers').innerHTML = list(ssh.top_users.slice(0, 10), 'user');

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
      kv('fail2ban', f2bSwitch(d))
      : '<div class="empty">Pengaturan SSH tidak terbaca</div>';
    const setF2b = $('#setF2b'); // sakelar di halaman Pengaturan ikut diperbarui
    if (setF2b) setF2b.innerHTML = f2bSwitch(d);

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
    $('#history').innerHTML = hs.length ? hs.map(h => '<tr><td class="num">' + fmtTime(h.ts) + '</td><td><b>' + esc(h.action) + '</b></td><td class="muted vg-hist-d">' + esc(h.detail) + '</td><td>' + esc(h.user) + '</td><td class="mono">' + esc(h.ip || '') + '</td><td><span class="tag ' + (h.ok ? 'ok' : 'crit') + '">' + (h.ok ? 'berhasil' : 'gagal') + '</span></td></tr>').join('') : '<tr><td colspan="6" class="empty">Belum ada tindakan</td></tr>';
    renderSummary(d, { crit, warn, nSug, svcOn, pub, odd });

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

    $('#foot').innerHTML = 'VPS Guard v' + esc(d.version) + ' · © 2026 suwazed';
    // lencana di sidebar
  }
  // Sakelar fail2ban: Pasang & aktifkan / Aktifkan / Nonaktifkan
  function f2bSwitch(d) {
    const f = d.fail2ban || {}, busy = d.job && d.job.running;
    const act = f.active ? 'fail2ban_disable' : f.installed ? 'fail2ban_enable' : 'fail2ban_install';
    const label = f.active ? 'Aktif' + (isNum(f.banned) ? ' · ' + f.banned + ' IP diblokir' : '') : f.installed ? 'Nonaktif' : 'Belum terpasang';
    return '<button type="button" class="gk-switch" role="switch" aria-checked="' + !!f.active + '" data-act="' + act + '"' + (busy ? ' disabled' : '') +
      ' title="' + (f.active ? 'Nonaktifkan fail2ban' : f.installed ? 'Aktifkan fail2ban' : 'Pasang & aktifkan fail2ban') + '"><span class="gk-sw"></span><span>' + label + '</span></button>';
  }

  // ---------- Dasbor: ringkasan dari setiap halaman ----------
  function renderSummary(d, x) {
    const ssh = d.ssh, sy = d.system, u = d.updates, f2b = d.fail2ban || {};
    const card = (page, title, dotCls, rows, foot) => '<a class="vg-sum panel" href="#/' + page + '"><div class="vg-sum-h"><span class="vg-dot ' + dotCls + '"></span><h2>' + title + '</h2><span class="vg-sum-go">Lihat semua →</span></div>' +
      '<div class="vg-sum-rows">' + rows.map(r => '<div><span class="muted">' + r[0] + '</span><b>' + r[1] + '</b></div>').join('') + '</div>' + (foot ? '<div class="vg-sum-foot">' + foot + '</div>' : '') + '</a>';
    const mx = Math.max(1, ...ssh.hours);
    const spark = '<div class="vg-spark">' + ssh.hours.map(n => '<i style="height:' + Math.max(n ? 6 : 0, n / mx * 100) + '%"></i>').join('') + '</div>';
    const lastLogin = ssh.logins.length ? ssh.logins[ssh.logins.length - 1] : null;
    const newIps = ssh.logins.filter(l => l.new).length;
    const blk = (d.blocked || []).length, fb = (f2b.ips || []).length;
    const hs = d.history || [];
    const memPct = sy.mem_total ? Math.round(sy.mem_used / sy.mem_total * 100) : 0;
    const dskPct = sy.disk_total ? Math.round(sy.disk_used / sy.disk_total * 100) : 0;
    const svcOff = d.services.length - x.svcOn;
    $('#summary').innerHTML =
      card('ssh', 'Serangan &amp; login SSH', ssh.fails > 1000 && !f2b.active ? 'bad' : ssh.fails ? 'warn' : 'ok', [
        ['Percobaan gagal 24 jam', fmtNum(ssh.fails)], ['IP penyerang', fmtNum(ssh.unique_ips)],
        ['Login berhasil', fmtNum(ssh.logins.length) + (newIps ? ' <span class="tag warn">' + newIps + ' IP baru</span>' : '')],
        ['Login terakhir', lastLogin ? '<span class="mono">' + esc(lastLogin.ip) + '</span> · ' + fmtTime(lastLogin.ts) : '—']], spark) +
      card('port', 'Port', x.nSug ? 'warn' : 'ok', [
        ['Terbuka ke internet', x.pub.length], ['Disarankan ditutup', x.nSug ? '<span class="vg-warn">' + x.nSug + '</span>' : '0'],
        ['Ditutup VPS Guard', (d.closed || []).length], ['Diamati', d.ports.filter(p => (p.suggest || {}).code === 'watching').length]]) +
      card('blokir', 'IP diblokir', 'ok', [
        ['Blokir manual', blk], ['Blokir fail2ban', f2b.active ? fb : '<span class="muted">tidak aktif</span>'],
        ['IP Anda', '<span class="mono">' + esc(d.me_ip || '?') + '</span>']]) +
      card('server', 'Layanan &amp; sistem', svcOff ? 'bad' : (u.security || sy.reboot) ? 'warn' : 'ok', [
        ['Layanan aktif', x.svcOn + ' / ' + d.services.length], ['RAM · Disk', memPct + '% · ' + dskPct + '%'],
        ['Pembaruan keamanan', u.ok ? (u.security ? '<span class="vg-warn">' + u.security + ' tertunda</span>' : 'terbaru') : '—'],
        ['Perlu reboot', sy.reboot ? '<span class="vg-warn">ya</span>' : 'tidak']]) +
      card('riwayat', 'Riwayat tindakan', hs.some(h => !h.ok) ? 'warn' : 'ok',
        hs.slice(0, 3).map(h => [fmtTime(h.ts), esc(h.action)]).concat(hs.length ? [] : [['Belum ada tindakan', '']])) +
      (() => {
        const st = d.settings || {};
        return card('pengaturan', 'Pengaturan', 'ok', [
          ['Aturan fail2ban', (st.f2b_maxretry || 5) + '× salah / ' + (st.f2b_findtime || 10) + ' mnt → ' + (st.f2b_bantime || 60) + ' mnt'],
          ['IP tepercaya', (st.trusted || []).length], ['Port wajib tambahan', (st.keep_open || []).length],
          ['Pengamatan port', (st.min_obs_hours || 24) + ' jam']]);
      })();
  }
  const kv =(k, v) => '<div class="vg-kv-r"><span class="muted">' + k + '</span><span>' + v + '</span></div>';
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
      if ($('#searchIn').value) filterPage(); // data baru: saringan pencarian tetap berlaku
      pageBar();
      if (curPage() === 'pengaturan' && !S.setRendered) renderSettings();
      const running = d.job && d.job.running;
      if (wasRunning && !running) {
        api('api/refresh', { updates: true }).catch(() => {});
        schedule(5000);
        const tail = (d.job.log || '').trim().split('\n').slice(-4).join('\n');
        resultDlg(d.job.ok ? 'ok' : 'err', d.job.title + (d.job.ok ? ' selesai' : ' gagal'),
          '<p>' + (d.job.ok ? 'Proses selesai tanpa error.' : 'Proses berhenti dengan error. Log lengkapnya ada di bagian atas halaman.') + '</p>' +
          (tail ? '<pre class="logs" style="text-align:left;max-height:120px">' + esc(tail) + '</pre>' : ''));
        return;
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
  function renderSettings(values) {
    const d = S.data || {}, spec = d.settings_spec || {}, cur = values || d.settings || {};
    if (!d.settings_spec) { $('#setBody').innerHTML = '<div class="panel"><div class="empty">Memuat…</div></div>'; return; }
    $('#setBody').innerHTML = SET_GROUPS.map((g, gi) => '<section class="panel"><div class="panel-head"><div><h2>' + esc(g[0]) + '</h2>' + (g[1] ? '<p>' + esc(g[1]) + '</p>' : '') + '</div>' +
      (gi === 0 ? '<div id="setF2b">' + f2bSwitch(d) + '</div>' : '') + '</div>' +
      '<div class="vg-set-grid">' + g[2].filter(k => spec[k]).map(k => setField(k, spec[k], cur[k])).join('') + '</div></section>').join('') +
      (d.me_ip ? '<p class="muted sm">IP Anda sekarang: <span class="mono">' + esc(d.me_ip) + '</span></p>' : '');
    S.setRendered = true;
  }
  // ---------- halaman: setiap menu sidebar punya halaman sendiri (#/nama) ----------
  const PAGES = { dasbor: 'Dasbor', ssh: 'Serangan & login SSH', port: 'Port', blokir: 'IP diblokir', server: 'Layanan & sistem', riwayat: 'Riwayat tindakan', pengaturan: 'Pengaturan' };
  function curPage() {
    const p = (location.hash.match(/^#\/([a-z]+)/) || [])[1];
    return PAGES[p] ? p : 'dasbor';
  }
  function route() {
    const p = curPage();
    document.querySelectorAll('.gk-page').forEach(m => { m.hidden = m.dataset.page !== p; });
    document.querySelectorAll('#sideNav a[data-page]').forEach(a => a.classList.toggle('on', a.dataset.page === p));
    $('#crumbPage').textContent = PAGES[p];
    document.title = PAGES[p] + ' · VPS Guard';
    if (p === 'pengaturan') { if (!S.setRendered) renderSettings(); } else S.setRendered = false;
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  $('#setDefaults').addEventListener('click', async () => {
    if (!await confirmDlg('Kembalikan nilai bawaan?', '<p>Semua kolom di halaman ini diisi ulang dengan nilai bawaan.</p><p class="muted">Belum tersimpan: periksa dulu, lalu klik <b>Simpan pengaturan</b> untuk menerapkan.</p>', 'Isi nilai bawaan', false)) return;
    const spec = (S.data || {}).settings_spec || {};
    renderSettings(Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.default])));
    await resultDlg('ok', 'Nilai bawaan diisi', '<p>Klik <b>Simpan pengaturan</b> untuk menerapkannya, atau <b>Batal</b> untuk membatalkan.</p>');
  });
  $('#setForm').addEventListener('submit', async e => {
    e.preventDefault();
    const spec = (S.data || {}).settings_spec || {}, out = {};
    document.querySelectorAll('#setBody [data-k]').forEach(el => {
      const k = el.dataset.k, t = (spec[k] || {}).type;
      out[k] = t === 'bool' ? el.checked : (t === 'nets' || t === 'ports') ? el.value.split(/[\n,]+/).map(x => x.trim()).filter(Boolean) : el.value;
    });
    if (!await confirmDlg('Simpan pengaturan?', '<p>Pengaturan baru langsung berlaku. Bila fail2ban aktif, aturannya ikut diperbarui.</p><p class="muted">Perubahan dicatat di Riwayat tindakan.</p>', 'Simpan', false)) return;
    try {
      const r = await api('api/action', { action: 'save_settings', settings: out });
      api('api/refresh', {}).catch(() => {});
      setTimeout(async () => { await load(); renderSettings(); }, 1200);
      await resultDlg('ok', 'Pengaturan tersimpan', '<p>' + esc(r.message || 'Tersimpan.') + '</p>');
    } catch (err) {
      await resultDlg('err', 'Pengaturan tidak tersimpan', '<p>' + esc(err.message) + '</p><p class="muted">Perbaiki nilai yang salah lalu simpan lagi. Pengaturan lama tetap berlaku.</p>');
    }
  });

  $('#blkForm').addEventListener('submit', e => {
    e.preventDefault();
    const ip = $('#blkIp').value.trim();
    if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return resultDlg('err', 'Alamat IP tidak valid', '<p>Contoh yang benar: <span class="mono">203.0.113.5</span> atau <span class="mono">2001:db8::1</span>.</p>');
    act({ action: 'block_ip', ip }).then(ok => { if (ok) $('#blkIp').value = ''; });
  });
  $('#btnTheme').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('vg.theme', t); } catch (e) { /* abaikan */ }
  });
  // ---------- header: sidebar, pencarian, menu pengguna, aksi halaman ----------
  const app = document.querySelector('.gk-app');
  try { if (localStorage.getItem('vg.side') === '0') app.classList.add('gk-noside'); } catch (e) { /* abaikan */ }
  $('#btnSide').addEventListener('click', () => {
    app.classList.toggle('gk-noside');
    try { localStorage.setItem('vg.side', app.classList.contains('gk-noside') ? '0' : '1'); } catch (e) { /* abaikan */ }
  });
  const userMenu = $('#userMenu');
  $('#btnUser').addEventListener('click', e => { e.stopPropagation(); userMenu.hidden = !userMenu.hidden; $('#btnUser').setAttribute('aria-expanded', String(!userMenu.hidden)); });
  document.addEventListener('click', e => { if (!e.target.closest('#userBox')) userMenu.hidden = true; if (!e.target.closest('#search')) $('#searchRes').hidden = true; });

  const sIn = $('#searchIn'), sRes = $('#searchRes');
  let sItems = [], sIdx = 0;
  // Isi yang disaring di setiap halaman
  const FILTER = {
    dasbor: ['#checks .vg-chk', '#summary .vg-sum'],
    ssh: ['#topIps .vg-iprow', '#topUsers .vg-row', '#logins tr'],
    port: ['#ports tr'],
    blokir: ['#blocked .vg-kv-r'],
    server: ['#services tr', '#system .vg-kv-r'],
    riwayat: ['#history tr'],
    pengaturan: ['#setBody .vg-set-grid > *'],
  };
  const PH = { dasbor: 'Cari di Dasbor atau menu…', ssh: 'Cari IP atau username…', port: 'Cari port atau proses…', blokir: 'Cari IP diblokir…',
    server: 'Cari layanan…', riwayat: 'Cari tindakan atau IP…', pengaturan: 'Cari pengaturan…' };
  // Menyaring isi halaman aktif; dipanggil lagi setiap data dimuat ulang
  function filterPage() {
    const q = sIn.value.trim().toLowerCase(), p = curPage();
    let shown = 0, total = 0;
    document.querySelectorAll('.gk-page:not([hidden]) .vg-nomatch').forEach(el => el.remove());
    (FILTER[p] || []).forEach(sel => document.querySelectorAll(sel).forEach(el => {
      if (el.querySelector('.empty') || el.classList.contains('empty')) return;
      total++;
      const ok = !q || el.textContent.toLowerCase().includes(q) || Array.from(el.querySelectorAll('input,textarea')).some(i => (i.value || '').toLowerCase().includes(q));
      el.classList.toggle('vg-hide', !ok);
      if (ok) shown++;
    }));
    document.querySelectorAll('#setBody > .panel').forEach(sec => sec.classList.toggle('vg-hide', !!q && !sec.querySelector('.vg-set-grid > :not(.vg-hide)')));
    return { shown, total };
  }
  function searchRender() {
    const q = sIn.value.trim().toLowerCase();
    const r = filterPage();
    if (!q) { sRes.hidden = true; return; }
    sItems = [];
    if (r.total) sItems.push({ label: r.shown + ' dari ' + r.total + ' cocok di halaman ini', hint: PAGES[curPage()], here: true });
    Object.entries(PAGES).filter(([k, v]) => v.toLowerCase().includes(q) || k.includes(q)).forEach(([k, v]) => sItems.push({ label: v, hint: 'Buka menu', href: '#/' + k }));
    if (/^[0-9a-f:.]{3,45}$/i.test(q) && /[.:]/.test(q)) {
      const known = ((S.data || {}).ssh || {}).top_ips || [];
      known.filter(x => x.ip.includes(q)).slice(0, 5).forEach(x => sItems.push({ label: x.ip, hint: fmtNum(x.n) + ' percobaan', href: '#/ssh' }));
      sItems.push({ label: 'Blokir IP ' + q, hint: 'IP diblokir', href: '#/blokir', ip: q });
    }
    sIdx = 0;
    sRes.innerHTML = sItems.length ? sItems.map((x, i) => '<a href="' + (x.href || '#') + '" data-i="' + i + '"' + (i === sIdx ? ' class="on"' : '') + '><span>' + esc(x.label) + '</span><small>' + esc(x.hint) + '</small></a>').join('') : '<div class="empty">Tidak ditemukan</div>';
    sRes.hidden = false;
  }
  function searchGo(i) {
    const x = sItems[i]; if (!x) return;
    if (x.here) { sRes.hidden = true; return; } // tetap di halaman ini dengan hasil tersaring
    sIn.value = ''; sRes.hidden = true; sIn.blur();
    location.hash = x.href;
    if (x.ip) setTimeout(() => { $('#blkIp').value = x.ip; $('#blkIp').focus(); }, 50);
  }
  sIn.addEventListener('input', searchRender);
  sIn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!sItems.length) return;
      sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + sItems.length) % sItems.length;
      sRes.querySelectorAll('a').forEach((a, i) => a.classList.toggle('on', i === sIdx));
    } else if (e.key === 'Enter') { e.preventDefault(); searchGo(sIdx); }
    else if (e.key === 'Escape') { sIn.value = ''; sRes.hidden = true; filterPage(); sIn.blur(); }
  });
  sRes.addEventListener('click', e => { const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); searchGo(+a.dataset.i); } });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); sIn.focus(); }
  });

  // Tombol aksi utama di kanan baris judul: hanya bila memang relevan untuk halaman itu.
  // Status "Diperbarui" hanya di Dasbor.
  function pageBar() {
    const p = curPage(), d = S.data || {};
    let html = '';
    if (p === 'blokir') html = '<button class="btn primary" type="button" data-focus="blkIp">+ Blokir IP</button>';
    else if (p === 'server' && (d.updates || {}).security && !(d.job && d.job.running)) html = btn('Pasang pembaruan keamanan', { action: 'security_updates' }, 'primary');
    if ($('#pageActions').innerHTML !== html) $('#pageActions').innerHTML = html;
    $('#liveBox').hidden = p !== 'dasbor';
  }
  $('#pageActions').addEventListener('click', e => {
    const b = e.target.closest('[data-focus]'); if (!b) return;
    setTimeout(() => { const el = document.getElementById(b.dataset.focus); if (el) el.focus(); }, 60);
  });
  window.addEventListener('hashchange', () => {
    pageBar();
    sIn.placeholder = PH[curPage()] || 'Cari…';
    sIn.value = ''; // pindah halaman: saringan dikosongkan
    sRes.hidden = true; filterPage();
  });
  sIn.placeholder = PH[curPage()] || 'Cari…';

  if (!/^#\/[a-z]+/.test(location.hash)) history.replaceState(null, '', '#/dasbor');
  pageBar();
  route();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
