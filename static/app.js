/* VPS Guard — frontend (vanilla JS, tanpa library eksternal). Gaya mengikuti NOC Monitor.
   Dua bahasa: English (bawaan) dan Bahasa Indonesia. T(en, id) untuk teks di sini; teks statis di index.html
   memakai atribut data-id; teks dari server berupa objek {en, id} yang ditampilkan lewat tx(). */
'use strict';
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNum = v => typeof v === 'number' && isFinite(v);
  const pad = n => String(n).padStart(2, '0');

  // ---------- bahasa ----------
  const LANG_KEY = 'vg.lang';
  let LANG = 'en';
  try { if (localStorage.getItem(LANG_KEY) === 'id') LANG = 'id'; } catch (e) { /* abaikan */ }
  const T = (en, id) => LANG === 'id' ? id : en;
  // Teks dari server: string biasa atau objek dua bahasa {en, id}
  const tx = v => v && typeof v === 'object' ? (v[LANG] || v.en || v.id || '') : (v == null ? '' : String(v));
  const LOC = () => LANG === 'id' ? 'id-ID' : 'en-US';
  const plural = (n, one, many) => n === 1 ? one : many;

  const fmtNum = n => isNum(n) ? n.toLocaleString(LOC()) : '—';
  function fmtBytes(n) {
    if (!isNum(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return n.toLocaleString(LOC(), { maximumFractionDigits: n >= 100 || i === 0 ? 0 : 1, minimumFractionDigits: n >= 100 || i === 0 ? 0 : 1 }) + ' ' + u[i];
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if (d) return T(d + plural(d, ' day ', ' days ') + h + ' h', d + ' hari ' + h + ' jam');
    if (h) return T(h + ' h ' + m + ' min', h + ' jam ' + m + ' mnt');
    return T(m + ' min', m + ' mnt');
  }
  function fmtTime(ts) {
    const d = new Date(ts * 1000), now = new Date();
    return (d.toDateString() === now.toDateString() ? '' : d.toLocaleDateString(LOC(), { day: 'numeric', month: 'short' }) + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function ago(ts) {
    const s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 60) return T('just now', 'baru saja');
    if (s < 3600) return T(Math.floor(s / 60) + ' min ago', Math.floor(s / 60) + ' mnt lalu');
    const h = Math.floor(s / 3600);
    return T(h + plural(h, ' hour ago', ' hours ago'), h + ' jam lalu');
  }

  // Teks statis di index.html: isi bawaan English, data-id = Indonesia, data-id-<atribut> = atribut Indonesia
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  function applyStatic() {
    document.querySelectorAll('[data-id]').forEach(el => {
      if (el.dataset.en === undefined) el.dataset.en = el.textContent;
      el.textContent = LANG === 'id' ? el.dataset.id : el.dataset.en;
    });
    ATTRS.forEach(a => document.querySelectorAll('[data-id-' + a + ']').forEach(el => {
      const keep = 'data-en-' + a;
      if (!el.hasAttribute(keep)) el.setAttribute(keep, el.getAttribute(a) || '');
      el.setAttribute(a, LANG === 'id' ? el.getAttribute('data-id-' + a) : el.getAttribute(keep));
    }));
    document.documentElement.lang = LANG;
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
    const opt = { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: { 'X-Lang': LANG } };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.headers['X-VG'] = '1'; opt.body = JSON.stringify(body); }
    let r;
    try { r = await fetch(path, opt); }
    catch (e) { throw new Error(T('Cannot connect to the server', 'Tidak dapat terhubung ke server')); }
    if (r.status === 401) { location.href = S.panel ? './' : 'login'; throw new Error(T('Session ended', 'Sesi berakhir')); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && (tx(j.error_i18n) || j.error)) || ('HTTP ' + r.status));
    return j;
  }

  // ---------- konfirmasi & tindakan ----------
  function confirmDlg(title, html, yes, danger) {
    return new Promise(res => {
      const d = $('#dlgConfirm');
      $('#cfTitle').textContent = title;
      $('#cfMsg').innerHTML = html;
      $('#cfYes').textContent = yes || T('Yes', 'Ya');
      $('#cfYes').className = 'btn ' + (danger === false ? 'primary' : 'danger');
      d.returnValue = '';
      d.onclose = () => res(d.returnValue === 'yes');
      d.showModal();
    });
  }
  const P = (p, proto) => '<b>' + p + '/' + String(proto).toUpperCase() + '</b>';
  function describe(a) {
    const d = S.data || {}, st = d.settings || {};
    const pp = a.port + '/' + String(a.proto || '').toUpperCase();
    const me = '<span class="mono">' + esc(d.me_ip || '?') + '</span>';
    switch (a.action) {
      case 'close_port': {
        const p = (d.ports || []).find(x => x.port === a.port && x.proto === a.proto) || {};
        const sg = p.suggest ? '<p class="muted">' + esc(tx(p.suggest.text)) + '</p>' : '';
        return [T('Close port ' + pp + ' to the internet?', 'Tutup port ' + pp + ' dari internet?'),
          T('<p>Packets from the internet to port ' + P(a.port, a.proto) + ' (' + esc(p.proc || '?') + ') will be rejected.</p>' +
            '<p><b>Still works:</b> from inside the VPS, from the Gerbangku VPN (routers, WireGuard devices), and the internal network.</p>' +
            sg + '<p class="muted">You can reopen it any time with the <b>Reopen</b> button.</p>',
          '<p>Paket dari internet ke port ' + P(a.port, a.proto) + ' (' + esc(p.proc || '?') + ') akan ditolak.</p>' +
            '<p><b>Tetap bisa:</b> dari dalam VPS, dari VPN Gerbangku (router, perangkat WireGuard), dan jaringan internal.</p>' +
            sg + '<p class="muted">Bisa dibuka lagi kapan saja dengan tombol <b>Buka lagi</b>.</p>'),
          T('Close to the internet', 'Tutup dari internet')];
      }
      case 'open_port': return [T('Reopen port ' + pp + '?', 'Buka lagi port ' + pp + '?'),
        T('<p>Port ' + P(a.port, a.proto) + ' becomes reachable from the internet again.</p>', '<p>Port ' + P(a.port, a.proto) + ' kembali bisa diakses dari internet.</p>'),
        T('Reopen', 'Buka lagi')];
      case 'block_ip': return [T('Block IP ' + a.ip + '?', 'Blokir IP ' + a.ip + '?'),
        T('<p>All traffic from <b class="mono">' + esc(a.ip) + '</b> to this VPS is rejected (SSH, panel, and every service).</p><p class="muted">Your own IP, private/VPN IPs, and IPs that have logged in to SSH successfully cannot be blocked.</p>',
          '<p>Semua lalu lintas dari <b class="mono">' + esc(a.ip) + '</b> ke VPS ini ditolak (SSH, panel, dan semua layanan).</p><p class="muted">IP Anda sendiri, IP privat/VPN, dan IP yang pernah login SSH dengan berhasil tidak bisa diblokir.</p>'),
        T('Block', 'Blokir')];
      case 'unblock_ip': return [T('Unblock ' + a.ip + '?', 'Buka blokir ' + a.ip + '?'),
        T('<p>IP <b class="mono">' + esc(a.ip) + '</b> can reach the VPS again.</p>', '<p>IP <b class="mono">' + esc(a.ip) + '</b> bisa mengakses VPS lagi.</p>'),
        T('Unblock', 'Buka blokir'), false];
      case 'unban_f2b': return [T('Remove the fail2ban block for ' + a.ip + '?', 'Buka blokir fail2ban untuk ' + a.ip + '?'),
        T('<p>IP <b class="mono">' + esc(a.ip) + '</b> can try to log in to SSH again. If it keeps getting the password wrong, fail2ban will block it again.</p><p class="muted">To never block it, add it to the trusted IPs in Settings.</p>',
          '<p>IP <b class="mono">' + esc(a.ip) + '</b> bisa mencoba login SSH lagi. Bila terus salah sandi, fail2ban akan memblokirnya lagi.</p><p class="muted">Agar tidak pernah diblokir, tambahkan ke IP tepercaya di Pengaturan.</p>'),
        T('Unblock', 'Buka blokir'), false];
      case 'fail2ban_install': return [T('Install fail2ban?', 'Pasang fail2ban?'),
        T('<p>fail2ban is installed from apt and enabled for SSH:</p><ul><li>5 wrong passwords within 10 minutes → IP blocked for 1 hour, longer for repeat offenders (max. 1 week)</li>' +
            '<li><b>Never blocked:</b> your current IP (' + me + '), IPs with a successful SSH login in the last 24 hours, and private/VPN networks</li></ul><p class="muted">Runs in the background, about 1 minute. Can be turned off again.</p>',
          '<p>fail2ban dipasang dari apt lalu diaktifkan untuk SSH:</p><ul><li>5 kali salah sandi dalam 10 menit → IP diblokir 1 jam, makin lama bila mengulang (maks. 1 minggu)</li>' +
            '<li><b>Tidak pernah diblokir:</b> IP Anda sekarang (' + me + '), IP yang login SSH berhasil dalam 24 jam, dan jaringan privat/VPN</li></ul><p class="muted">Berjalan di latar belakang, sekitar 1 menit. Bisa dimatikan lagi.</p>'),
        T('Install fail2ban', 'Pasang fail2ban'), false];
      case 'fail2ban_disable': return [T('Disable fail2ban?', 'Nonaktifkan fail2ban?'),
        T('<p>IPs guessing SSH passwords are no longer blocked automatically. IPs currently blocked by fail2ban are released too.</p><p class="muted">The package stays installed; you can enable it again any time.</p>',
          '<p>IP yang menebak sandi SSH tidak lagi diblokir otomatis. IP yang sedang diblokir fail2ban ikut dibuka.</p><p class="muted">Paket tetap terpasang; bisa diaktifkan lagi kapan saja.</p>'),
        T('Disable', 'Nonaktifkan')];
      case 'fail2ban_enable': {
        const r = esc(st.f2b_maxretry || 5), f = esc(st.f2b_findtime || 10), b = esc(st.f2b_bantime || 60);
        return [T('Enable fail2ban?', 'Aktifkan fail2ban?'),
          T('<p>fail2ban is enabled again for SSH with the rules in Settings (' + r + '× wrong within ' + f + ' minutes → block for ' + b + ' minutes).</p><p class="muted">Your IP (' + me + '), IPs with a successful SSH login, trusted IPs, and private networks are never blocked.</p>',
            '<p>fail2ban diaktifkan lagi untuk SSH dengan aturan di Pengaturan (' + r + '× salah dalam ' + f + ' menit → blokir ' + b + ' menit).</p><p class="muted">IP Anda (' + me + '), IP yang login SSH berhasil, IP tepercaya, dan jaringan privat tidak pernah diblokir.</p>'),
          T('Enable', 'Aktifkan'), false];
      }
      case 'ssh_password_off': {
        const k = esc((d.sshd || {}).root_keys);
        return [T('Turn off SSH password login?', 'Matikan login SSH dengan sandi?'),
          T('<p>After this, SSH <b>only accepts SSH keys</b>. There are currently <b>' + k + '</b> keys registered for root.</p>' +
              '<p><b>Make sure you can log in with a key</b> from every computer/phone you use. Otherwise you can only get in through the VPS provider\'s web console.</p><p class="muted">Open SSH sessions are not disconnected. The configuration is checked with sshd -t before it is applied.</p>',
            '<p>Setelah ini SSH <b>hanya menerima kunci SSH</b>. Saat ini ada <b>' + k + '</b> kunci terdaftar untuk root.</p>' +
              '<p><b>Pastikan Anda bisa login dengan kunci</b> dari setiap komputer/HP yang Anda pakai. Kalau tidak, Anda hanya bisa masuk lewat konsol web provider VPS.</p><p class="muted">Sesi SSH yang sedang terbuka tidak terputus. Konfigurasi diperiksa dengan sshd -t sebelum diterapkan.</p>'),
          T('Turn off password login', 'Matikan login sandi')];
      }
      case 'ssh_password_on': return [T('Turn SSH password login back on?', 'Hidupkan lagi login SSH dengan sandi?'),
        T('<p>SSH accepts passwords again.</p>', '<p>SSH kembali menerima sandi.</p>'), T('Turn on', 'Hidupkan'), false];
      case 'security_updates': {
        const n = esc((d.updates || {}).security || '');
        return [T('Install security updates?', 'Pasang pembaruan keamanan?'),
          T('<p>Runs <span class="mono">unattended-upgrade</span> for ' + n + ' security updates.</p><p class="muted">Runs in the background and can take a few minutes. Services whose packages are updated may restart briefly. This process cannot be cancelled.</p>',
            '<p>Menjalankan <span class="mono">unattended-upgrade</span> untuk ' + n + ' pembaruan keamanan.</p><p class="muted">Berjalan di latar belakang, bisa beberapa menit. Layanan yang paketnya diperbarui bisa restart sebentar. Proses ini tidak bisa dibatalkan.</p>'),
          T('Install updates', 'Pasang pembaruan'), false];
      }
    }
    return [T('Continue?', 'Lanjutkan?'), '', T('Yes', 'Ya')];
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
      $('#rsOk').textContent = T('OK', 'Oke');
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
      const bg = !!r.background;
      if (bg) { load(); return true; } // proses panjang: cukup bilah progres; pop-up muncul saat selesai
      setTimeout(load, 1200);
      await resultDlg('ok', T('Done', 'Berhasil'), '<p>' + esc(tx(r.message_i18n) || r.message || T('Done.', 'Selesai.')) + '</p>');
      return true;
    } catch (e) {
      await resultDlg('err', T('Failed', 'Gagal'), '<p>' + esc(e.message) + '</p><p class="muted">' +
        T('Nothing was changed. The details are recorded in Action history.', 'Tidak ada yang diubah. Detailnya tercatat di Riwayat tindakan.') + '</p>');
      return false;
    }
  }
  // Klik baris "Perlu diperhatikan": pop-up berisi masalahnya lalu penjelasan tindakan
  // Dasbor hanya mengarahkan: klik baris → halaman terkait, bagian yang dimaksud disorot
  const FOCUS = { sshd: '#sshConf', logins: '#logins', ports: '#ports', services: '#services', system: '#system' };
  function openCheck(i) {
    const c = ((S.data || {}).checks || [])[i]; if (!c || !c.page) return;
    S.focus = c.focus || '';
    if (curPage() === c.page) focusItem(); else location.hash = '#/' + c.page;
  }
  function focusItem() {
    const f = S.focus; S.focus = '';
    if (!f) return;
    let el = null;
    if (f.startsWith('port:')) el = document.querySelector('#ports tr[data-key="' + f.slice(5) + '"]');
    if (!el && FOCUS[f.split(':')[0]]) el = document.querySelector(FOCUS[f.split(':')[0]]);
    if (!el) return;
    const box = el.tagName === 'TR' ? el : (el.closest('.panel') || el);
    setTimeout(() => {
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
      box.classList.remove('vg-flash'); void box.offsetWidth; box.classList.add('vg-flash');
    }, 60);
  }
  $('#checks').addEventListener('click', e => { const r = e.target.closest('[data-ci]'); if (r) openCheck(+r.dataset.ci); });
  $('#checks').addEventListener('keydown', e => {
    const r = e.target.closest('[data-ci]');
    if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCheck(+r.dataset.ci); }
  });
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
  const actLabel = n => ({
    close_port: T('Close to the internet', 'Tutup dari internet'), fail2ban_install: T('Install fail2ban', 'Pasang fail2ban'),
    fail2ban_enable: T('Enable fail2ban', 'Aktifkan fail2ban'), security_updates: T('Install updates', 'Pasang pembaruan'),
    ssh_password_off: T('Turn off password login', 'Matikan login sandi'),
  }[n] || T('Fix', 'Perbaiki'));

  // ---------- render ----------
  const lvl = l => ({ crit: ['crit', T('CRITICAL', 'KRITIS')], warn: ['warn', T('CHECK', 'PERIKSA')], info: ['', 'INFO'], ok: ['ok', T('SAFE', 'AMAN')] }[l] || ['', 'INFO']);
  const kpi = (label, value, sub, cls) => '<div class="kpi ' + (cls || '') + '"><div class="l">' + label + '</div><div class="v">' + value + '</div><div class="s">' + (sub || '&nbsp;') + '</div></div>';
  const jobLog = s => String(s || '').replace(/VG-SELESAI/g, T('Done.', 'Selesai.')).replace(/VG-GAGAL/g, T('Failed', 'Gagal'));

  function render(d) {
    const sy = d.system, ssh = d.ssh;
    S.panel = !!d.panel;
    $('#btnLogout').hidden = !!d.panel || !!d.demo;
    $('#btnPanel').hidden = !d.panel;
    $('#sideVer').textContent = 'v' + d.version;
    $('#userName').textContent = d.user ? d.user.charAt(0).toUpperCase() + d.user.slice(1) : 'Admin';
    $('#demoBanner').hidden = !d.demo;
    $('#liveDot').className = 'pulse ok';
    $('#liveTxt').textContent = T('Updated ', 'Diperbarui ') + fmtTime(d.at);

    // KPI
    const crit = d.checks.filter(c => c.level === 'crit').length, warn = d.checks.filter(c => c.level === 'warn').length;
    const grade = d.score >= 90 ? T('Good', 'Baik') : d.score >= 70 ? T('Fair', 'Cukup') : d.score >= 40 ? T('Weak', 'Lemah') : T('At risk', 'Rawan');
    const sc = d.score >= 90 ? 'ok' : d.score >= 70 ? 'warn' : 'bad';
    const pub = d.ports.filter(p => p.exposure === 'internet');
    const odd = d.ports.filter(p => p.status !== 'ok');
    const svcOn = d.services.filter(s => s.active === 'active').length;
    $('#kpis').innerHTML =
      kpi(T('Security score', 'Skor keamanan'), '<span class="vg-' + sc + '">' + d.score + '</span><small>/100</small>', grade + ' · ' + crit + T(' critical · ', ' kritis · ') + warn + T(' to check', ' periksa'), sc) +
      kpi(T('Failed SSH logins', 'Percobaan login SSH gagal'), fmtNum(ssh.fails), T('from ' + fmtNum(ssh.unique_ips) + ' IPs · 24 hours', 'dari ' + fmtNum(ssh.unique_ips) + ' IP · 24 jam'), ssh.fails > 1000 && !d.fail2ban.active ? 'bad' : '') +
      kpi(T('Ports open to the internet', 'Port terbuka ke internet'), pub.length, odd.length ? '<span class="vg-warn">' + odd.length + T(' to check', ' perlu diperiksa') + '</span>' : T('all expected', 'semua wajar'), odd.length ? 'warn' : 'ok') +
      kpi(T('Active services', 'Layanan aktif'), svcOn + '<small>/' + d.services.length + '</small>', svcOn === d.services.length ? T('all running', 'semua berjalan') : (d.services.length - svcOn) + T(' not active', ' tidak aktif'), svcOn === d.services.length ? 'ok' : 'bad');

    // Pemeriksaan
    $('#chkSum').textContent = crit + warn ? (crit ? crit + T(' critical · ', ' kritis · ') : '') + warn + T(' to check', ' perlu diperiksa') : T('no urgent issues', 'tidak ada masalah mendesak');
    // Baris yang punya tindakan cukup diklik → pop-up (masalah + penjelasan tindakan) dengan satu tombol.
    const chev = '<svg class="vg-chk-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    $('#checks').innerHTML = d.checks.map((c, i) => {
      const l = lvl(c.level), det = tx(c.detail), hint = tx(c.hint), link = !!c.page;
      return '<div class="vg-chk ' + c.level + (link ? ' is-link" role="button" tabindex="0" data-ci="' + i + '"' : '"') + '><span class="tag ' + l[0] + '">' + l[1] + '</span><div class="vg-chk-b"><b>' + esc(tx(c.title)) + '</b>' +
        (det ? '<div class="muted">' + esc(det) + '</div>' : '') +
        (hint ? '<div class="vg-hint">' + esc(hint) + '</div>' : '') + '</div>' + (link ? chev : '') + '</div>';
    }).join('');

    // Grafik serangan per jam
    const mx = Math.max(1, ...ssh.hours);
    const nBlk = (d.blocked || []).length + ((d.fail2ban || {}).ips || []).length;
    $('#sshSum').innerHTML = fmtNum(ssh.fails) + T(' attempts · ', ' percobaan · ') + (d.fail2ban.active ? T('fail2ban active', 'fail2ban aktif') : T('fail2ban not active', 'fail2ban tidak aktif')) +
      ' · <a href="#/blokir">' + nBlk + T(' IPs blocked →', ' IP diblokir →') + '</a>';
    $('#sshBars').innerHTML = ssh.hours.map((n, i) => {
      const hAgo = 23 - i;
      const when = hAgo ? T(hAgo + plural(hAgo, ' hour ago', ' hours ago'), hAgo + ' jam lalu') : T('this hour', 'jam ini');
      return '<div class="vg-bar" title="' + when + ': ' + fmtNum(n) + T(' attempts', ' percobaan') + '"><i style="height:' + Math.max(n ? 3 : 0, n / mx * 100) + '%"></i></div>';
    }).join('');
    const blockedSet = new Set((d.blocked || []).map(x => x.ip));
    const f2bSet = new Set((d.fail2ban || {}).ips || []);
    const ipAct = ip => blockedSet.has(ip) ? '<span class="vg-blk"><span class="tag ok">' + T('blocked', 'diblokir') + '</span>' + btn(T('Unblock', 'Buka'), { action: 'unblock_ip', ip }, 'ghost') + '</span>'
      : f2bSet.has(ip) ? '<span class="vg-blk"><span class="tag ok" title="' + T('Blocked automatically by fail2ban', 'Diblokir otomatis oleh fail2ban') + '">fail2ban</span>' + btn(T('Unblock', 'Buka'), { action: 'unban_f2b', ip }, 'ghost') + '</span>'
      : btn(T('Block', 'Blokir'), { action: 'block_ip', ip }, 'ghost');
    const uname = u => u === '(kosong)' ? T('(empty)', '(kosong)') : u;
    const list = (arr, key) => arr.length ? arr.map(x => key === 'ip'
      ? '<div class="vg-iprow"><span class="mono" title="' + esc(x.ip) + '">' + esc(x.ip) + '</span><b class="num">' + fmtNum(x.n) + '</b>' + ipAct(x.ip) +
        '<span class="vg-meter"><i style="width:' + (x.n / arr[0].n * 100) + '%"></i></span></div>'
      : '<div class="vg-row"><span>' + esc(uname(x[key])) + '</span><span class="vg-meter"><i style="width:' + (x.n / arr[0].n * 100) + '%"></i></span><b class="num">' + fmtNum(x.n) + '</b></div>').join('') : '<div class="empty">' + T('None', 'Tidak ada') + '</div>';
    $('#topIps').innerHTML = list(ssh.top_ips.slice(0, 10), 'ip');
    $('#topUsers').innerHTML = list(ssh.top_users.slice(0, 10), 'user');

    // Login berhasil
    const lg = ssh.logins.slice().reverse();
    $('#loginSum').textContent = lg.length + T(plural(lg.length, ' login', ' logins'), ' login');
    $('#logins').innerHTML = lg.length ? lg.slice(0, 12).map(x => '<tr><td class="num">' + fmtTime(x.ts) + '</td><td>' + esc(x.user) + '</td><td class="mono">' + esc(x.ip) +
      (x.new ? ' <span class="tag warn">' + T('NEW IP', 'IP BARU') + '</span>' : '') + '</td><td><span class="tag ' + (x.method === 'publickey' ? 'ok' : 'warn') + '">' + (x.method === 'publickey' ? T('key', 'kunci') : x.method === 'password' ? T('password', 'sandi') : esc(x.method)) + '</span></td></tr>').join('')
      : '<tr><td colspan="4" class="empty">' + T('No logins in 24 hours', 'Tidak ada login dalam 24 jam') + '</td></tr>';
    const c = d.sshd;
    const yn = (v, good) => '<span class="tag ' + (v === good ? 'ok' : 'warn') + '">' + esc(v || '?') + '</span>';
    const busy = d.job && d.job.running;
    const pwOn = c.passwordauthentication !== 'no';
    $('#sshConf').innerHTML = c.ok ?
      kv(T('SSH port', 'Port SSH'), (c.ports || []).join(', ')) +
      kv(T('Root login', 'Login root'), yn(c.permitrootlogin, 'prohibit-password')) +
      kv(T('Password login', 'Login dengan sandi'), yn(c.passwordauthentication, 'no') + (pwOn
        ? (c.root_keys > 0 ? btn(T('Turn off', 'Matikan'), { action: 'ssh_password_off' }, 'ghost') : '<span class="muted sm">' + T('add an SSH key first', 'pasang kunci SSH dulu') + '</span>')
        : btn(T('Turn on', 'Hidupkan'), { action: 'ssh_password_on' }, 'ghost'))) +
      kv(T('Root SSH keys', 'Kunci SSH root'), fmtNum(c.root_keys)) +
      kv('fail2ban', f2bSwitch(d))
      : '<div class="empty">' + T('SSH settings could not be read', 'Pengaturan SSH tidak terbaca') + '</div>';
    const setF2b = $('#setF2b'); // sakelar di halaman Pengaturan ikut diperbarui
    if (setF2b) setF2b.innerHTML = f2bSwitch(d);

    // Port
    const ACC = { internet: ['crit', 'Internet'], filtered: ['ok', T('Blocked', 'Diblokir')], unknown: ['warn', T('Uncertain', 'Tidak pasti')], internal: ['', 'Internal'], local: ['ok', T('Local', 'Lokal')] };
    const SG = { essential: ['ok', T('REQUIRED', 'WAJIB')], used: ['', T('IN USE', 'DIPAKAI')], suggest_close: ['warn', T('CLOSE', 'TUTUP')], unused: ['warn', T('UNUSED', 'TIDAK DIPAKAI')], watching: ['', T('OBSERVING', 'DIAMATI')], closed: ['ok', T('CLOSED', 'DITUTUP')] };
    let nSug = 0;
    $('#ports').innerHTML = d.ports.map(p => {
      const a = ACC[p.exposure] || ACC.unknown;
      const cls = p.exposure === 'internet' && p.status === 'ok' ? '' : a[0];
      const sg = p.suggest;
      let note = esc(tx(p.note)), action = '';
      if (sg) {
        const t = SG[sg.code] || ['', ''];
        note = '<span class="tag ' + (p.status === 'crit' ? 'crit' : t[0]) + '">' + t[1] + '</span> ' + esc(tx(sg.text));
        if (sg.code === 'closed') action = btn(T('Reopen', 'Buka lagi'), { action: 'open_port', port: p.port, proto: p.proto }, 'ghost');
        else if (sg.code !== 'essential' && (sg.close || p.status === 'crit')) { action = btn(T('Close', 'Tutup'), { action: 'close_port', port: p.port, proto: p.proto }, sg.close ? 'primary' : 'ghost'); nSug += sg.close ? 1 : 0; }
        else if (sg.code !== 'essential') action = btn(T('Close', 'Tutup'), { action: 'close_port', port: p.port, proto: p.proto }, 'ghost');
      } else if (p.status !== 'ok') note = '<span class="tag ' + p.status + '">' + (p.status === 'crit' ? T('CRITICAL', 'KRITIS') : T('CHECK', 'PERIKSA')) + '</span> ' + note;
      return '<tr data-key="' + p.proto + ':' + p.port + '" class="' + (p.status !== 'ok' ? 'vg-row-' + p.status : '') + '"><td class="num"><b>' + p.port + '</b> <span class="muted sm">' + p.proto.toUpperCase() + '</span></td><td>' + esc(p.proc || '—') + '</td><td class="mono sm">' + esc(p.addr) + '</td>' +
        '<td><span class="tag ' + cls + '">' + a[1] + '</span></td><td class="vg-sg">' + note + '</td><td class="r">' + action + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="empty">' + T('Could not be read', 'Tidak terbaca') + '</td></tr>';
    $('#portSum').textContent = nSug ? nSug + T(' suggested to close', ' disarankan ditutup') : (d.firewall.guard ? T('observed via firewall counters', 'diamati lewat penghitung firewall') : T('firewall counters not active yet', 'penghitung firewall belum aktif'));

    // IP diblokir (manual + fail2ban) & riwayat
    const bl = d.blocked || [], fb = (d.fail2ban || {}).ips || [];
    $('#blkSum').textContent = bl.length + T(' manual · ', ' manual · ') + (d.fail2ban.active ? fb.length + T(' by fail2ban', ' oleh fail2ban') : T('fail2ban not active', 'fail2ban tidak aktif'));
    $('#blocked').innerHTML = (bl.length || fb.length) ?
      bl.slice().reverse().map(x => '<div class="vg-kv-r"><span class="mono vg-ipfull">' + esc(x.ip) + '</span><span><span class="tag">manual</span><span class="muted sm">' + fmtTime(x.at) + '</span>' + btn(T('Unblock', 'Buka blokir'), { action: 'unblock_ip', ip: x.ip }, 'ghost') + '</span></div>').join('') +
      fb.map(ip => '<div class="vg-kv-r"><span class="mono vg-ipfull">' + esc(ip) + '</span><span><span class="tag ok" title="' + T('Blocked automatically; released by itself when the block time ends', 'Diblokir otomatis, lepas sendiri setelah lama blokir habis') + '">fail2ban</span>' + btn(T('Unblock', 'Buka blokir'), { action: 'unban_f2b', ip }, 'ghost') + '</span></div>').join('')
      : '<div class="empty">' + T('No blocked IPs yet', 'Belum ada IP yang diblokir') + '</div>';
    $('#meIp').innerHTML = T('Your IP: ', 'IP Anda: ') + '<span class="mono">' + esc(d.me_ip || '?') + '</span>' + T(' (protected)', ' (dilindungi)');
    const hs = d.history || [];
    $('#history').innerHTML = hs.length ? hs.map(h => '<tr><td class="num">' + fmtTime(h.ts) + '</td><td><b>' + esc(tx(h.action)) + '</b></td><td class="muted vg-hist-d">' + esc(tx(h.detail)) + '</td><td>' + esc(h.user) + '</td><td class="mono">' + esc(h.ip || '') + '</td><td><span class="tag ' + (h.ok ? 'ok' : 'crit') + '">' + (h.ok ? T('succeeded', 'berhasil') : T('failed', 'gagal')) + '</span></td></tr>').join('') : '<tr><td colspan="6" class="empty">' + T('No actions yet', 'Belum ada tindakan') + '</td></tr>';
    $('#blkStats').innerHTML = $('#blkStats2').innerHTML = blockStats(d);
    renderSummary(d, { crit, warn, nSug, svcOn, pub, odd });

    // Proses latar belakang
    // Hanya bilah progres selama berjalan; log tidak ditampilkan (hasil akhir lewat pop-up)
    const j = d.job || {};
    $('#jobPanel').hidden = !j.running;
    if (j.running) {
      $('#jobTitle').textContent = tx(j.title) + '…';
      const sec = Math.max(0, Math.round(Date.now() / 1000 - (j.started || Date.now() / 1000)));
      $('#jobState').textContent = (sec < 60 ? T(sec + ' s', sec + ' dtk') : T(Math.floor(sec / 60) + ' min', Math.floor(sec / 60) + ' mnt')) +
        ' · ' + T('runs in the background, you can keep working', 'berjalan di latar belakang, Anda bisa lanjut bekerja');
    }

    // Layanan
    $('#svcSum').textContent = T(svcOn + ' of ' + d.services.length + ' active', svcOn + ' dari ' + d.services.length + ' aktif');
    $('#services').innerHTML = d.services.map(s => '<tr><td><span class="pulse ' + (s.active === 'active' ? 'ok' : 'bad') + '"></span> ' + esc(tx(s.label)) + '</td><td class="mono sm">' + esc(s.unit) + '</td><td><span class="tag ' + (s.active === 'active' ? 'ok' : 'crit') + '">' + esc(s.active === 'active' ? (s.sub === 'exited' ? T('active', 'aktif') : T('running', 'berjalan')) : s.active) + '</span></td></tr>').join('');

    // Sistem
    const memPct = sy.mem_total ? sy.mem_used / sy.mem_total * 100 : 0;
    const dskPct = sy.disk_total ? sy.disk_used / sy.disk_total * 100 : 0;
    const u = d.updates;
    $('#system').innerHTML =
      kv(T('CPU load', 'Beban CPU'), sy.load.map(x => x.toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })).join(' · ') + ' <span class="muted sm">(' + sy.cpus + ' CPU)</span>') +
      kv('RAM', meter(memPct) + fmtBytes(sy.mem_used) + ' / ' + fmtBytes(sy.mem_total)) +
      kv('Disk /', meter(dskPct) + fmtBytes(sy.disk_used) + ' / ' + fmtBytes(sy.disk_total)) +
      kv(T('Uptime', 'Menyala'), fmtDur(sy.uptime)) +
      kv(T('System', 'Sistem'), esc(sy.os) + ' <span class="muted sm">' + esc(sy.kernel) + '</span>') +
      kv(T('Updates', 'Pembaruan'), u.ok ? (u.security ? '<span class="tag warn">' + u.security + T(' security', ' keamanan') + '</span> ' : '<span class="tag ok">' + T('security up to date', 'keamanan terbaru') + '</span> ') + '<span class="muted sm">' + u.total + T(plural(u.total, ' package', ' packages') + ' · checked ', ' paket · dicek ') + ago(u.at) + '</span>' +
        (u.security && !busy ? btn(T('Install', 'Pasang'), { action: 'security_updates' }, 'ghost') : '') : '<span class="muted">' + T('not checked yet', 'belum dicek') + '</span>') +
      kv(T('Reboot needed', 'Perlu reboot'), sy.reboot ? '<span class="tag warn">' + T('yes', 'ya') + '</span>' : '<span class="tag ok">' + T('no', 'tidak') + '</span>') +
      kv('Firewall INPUT', T('policy ', 'kebijakan ') + '<b>' + esc(d.firewall.policy) + '</b> · ' + d.firewall.rules + T(plural(d.firewall.rules, ' rule', ' rules'), ' aturan'));

    $('#foot').innerHTML = 'VPS Guard v' + esc(d.version) + ' · © 2026 suwazed';
  }
  // Sakelar fail2ban: Pasang & aktifkan / Aktifkan / Nonaktifkan
  function f2bSwitch(d) {
    const f = d.fail2ban || {}, busy = d.job && d.job.running;
    const act = f.active ? 'fail2ban_disable' : f.installed ? 'fail2ban_enable' : 'fail2ban_install';
    const label = f.active ? T('Active', 'Aktif') + (isNum(f.banned) ? ' · ' + f.banned + T(' IPs blocked', ' IP diblokir') : '') : f.installed ? T('Inactive', 'Nonaktif') : T('Not installed', 'Belum terpasang');
    return '<button type="button" class="gk-switch" role="switch" aria-checked="' + !!f.active + '" data-act="' + act + '"' + (busy ? ' disabled' : '') +
      ' title="' + (f.active ? T('Disable fail2ban', 'Nonaktifkan fail2ban') : f.installed ? T('Enable fail2ban', 'Aktifkan fail2ban') : T('Install & enable fail2ban', 'Pasang & aktifkan fail2ban')) + '"><span class="gk-sw"></span><span>' + label + '</span></button>';
  }

  // ---------- Dasbor: ringkasan dari setiap halaman ----------
  function renderSummary(d, x) {
    const ssh = d.ssh, sy = d.system, u = d.updates, f2b = d.fail2ban || {};
    const card = (page, title, dotCls, rows, foot) => '<a class="vg-sum panel" href="#/' + page + '"><div class="vg-sum-h"><span class="vg-dot ' + dotCls + '"></span><h2>' + title + '</h2><span class="vg-sum-go">' + T('View all →', 'Lihat semua →') + '</span></div>' +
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
    const st = d.settings || {};
    $('#summary').innerHTML =
      card('ssh', T('SSH attacks &amp; logins', 'Serangan &amp; login SSH'), ssh.fails > 1000 && !f2b.active ? 'bad' : ssh.fails ? 'warn' : 'ok', [
        [T('Failed attempts 24 h', 'Percobaan gagal 24 jam'), fmtNum(ssh.fails)], [T('Attacking IPs', 'IP penyerang'), fmtNum(ssh.unique_ips)],
        [T('Successful logins', 'Login berhasil'), fmtNum(ssh.logins.length) + (newIps ? ' <span class="tag warn">' + newIps + T(plural(newIps, ' new IP', ' new IPs'), ' IP baru') + '</span>' : '')],
        [T('Last login', 'Login terakhir'), lastLogin ? '<span class="mono">' + esc(lastLogin.ip) + '</span> · ' + fmtTime(lastLogin.ts) : '—']], spark) +
      card('port', T('Ports', 'Port'), x.nSug ? 'warn' : 'ok', [
        [T('Open to the internet', 'Terbuka ke internet'), x.pub.length], [T('Suggested to close', 'Disarankan ditutup'), x.nSug ? '<span class="vg-warn">' + x.nSug + '</span>' : '0'],
        [T('Closed by VPS Guard', 'Ditutup VPS Guard'), (d.closed || []).length], [T('Observing', 'Diamati'), d.ports.filter(p => (p.suggest || {}).code === 'watching').length]]) +
      card('blokir', T('Blocked IPs', 'IP diblokir'), 'ok', [
        [T('Manual blocks', 'Blokir manual'), blk], [T('fail2ban blocks', 'Blokir fail2ban'), f2b.active ? fb : '<span class="muted">' + T('not active', 'tidak aktif') + '</span>'],
        [T('Your IP', 'IP Anda'), '<span class="mono">' + esc(d.me_ip || '?') + '</span>']]) +
      card('server', T('Services &amp; system', 'Layanan &amp; sistem'), svcOff ? 'bad' : (u.security || sy.reboot) ? 'warn' : 'ok', [
        [T('Active services', 'Layanan aktif'), x.svcOn + ' / ' + d.services.length], ['RAM · Disk', memPct + '% · ' + dskPct + '%'],
        [T('Security updates', 'Pembaruan keamanan'), u.ok ? (u.security ? '<span class="vg-warn">' + u.security + T(' pending', ' tertunda') + '</span>' : T('up to date', 'terbaru')) : '—'],
        [T('Reboot needed', 'Perlu reboot'), sy.reboot ? '<span class="vg-warn">' + T('yes', 'ya') + '</span>' : T('no', 'tidak')]]) +
      card('riwayat', T('Action history', 'Riwayat tindakan'), hs.some(h => !h.ok) ? 'warn' : 'ok',
        hs.slice(0, 3).map(h => [fmtTime(h.ts), esc(tx(h.action))]).concat(hs.length ? [] : [[T('No actions yet', 'Belum ada tindakan'), '']])) +
      card('pengaturan', T('Settings', 'Pengaturan'), 'ok', [
        [T('fail2ban rule', 'Aturan fail2ban'), T((st.f2b_maxretry || 5) + '× wrong / ' + (st.f2b_findtime || 10) + ' min → ' + (st.f2b_bantime || 60) + ' min',
          (st.f2b_maxretry || 5) + '× salah / ' + (st.f2b_findtime || 10) + ' mnt → ' + (st.f2b_bantime || 60) + ' mnt')],
        [T('Trusted IPs', 'IP tepercaya'), (st.trusted || []).length], [T('Extra required ports', 'Port wajib tambahan'), (st.keep_open || []).length],
        [T('Port observation', 'Pengamatan port'), T((st.min_obs_hours || 24) + ' hours', (st.min_obs_hours || 24) + ' jam')]]);
  }
  // ---------- Statistik pemblokiran (manual + fail2ban), dipakai di Dasbor dan halaman IP diblokir ----------
  function blockStats(d) {
    const f2b = d.fail2ban || {}, fd = f2b.days || {}, md = d.block_days || {};
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const t = new Date(Date.now() - i * 86400000);
      const k = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      days.push({ t, m: md[k] || 0, f: fd[k] || 0 });
    }
    const man = (d.blocked || []).length, fb = (f2b.ips || []).length;
    const sumM = days.reduce((a, x) => a + x.m, 0), sumF = days.reduce((a, x) => a + x.f, 0);
    const mx = Math.max(1, ...days.map(x => x.m + x.f));
    const na = '<span class="muted">' + T('not active', 'tidak aktif') + '</span>';
    const cell = (l, v, s, dot) => '<div class="vg-bstat-c"><div class="l">' + (dot ? '<i class="vg-lg ' + dot + '"></i>' : '') + l + '</div><div class="v">' + v + '</div><div class="muted sm">' + s + '</div></div>';
    const wd = new Intl.DateTimeFormat(LOC(), { weekday: 'short' });
    const bars = days.map((x, i) => {
      const n = x.m + x.f, tip = wd.format(x.t) + ' ' + x.t.getDate() + ': ' + x.f + ' fail2ban · ' + x.m + ' manual';
      return '<div class="vg-sb" title="' + esc(tip) + '"><span class="vg-sb-n">' + (n ? fmtNum(n) : '') + '</span>' +
        '<div class="vg-sb-col">' + (x.m ? '<i class="m" style="height:' + Math.max(4, x.m / mx * 100) + '%"></i>' : '') + (x.f ? '<i class="f" style="height:' + Math.max(4, x.f / mx * 100) + '%"></i>' : '') + '</div>' +
        '<span class="vg-sb-d' + (i === 6 ? ' today' : '') + '">' + (i === 6 ? T('Today', 'Hari ini') : wd.format(x.t)) + '</span></div>';
    }).join('');
    return '<div class="panel-head"><div><h2>' + T('Blocking statistics', 'Statistik pemblokiran') + '</h2><p>' + T('Manual blocks and blocks by fail2ban', 'Blokir manual dan blokir oleh fail2ban') + '</p></div><span class="muted sm">' + T('last 7 days', '7 hari terakhir') + '</span></div>' +
      '<div class="vg-bstat">' +
        '<div class="vg-bstat-g">' +
          cell(T('Blocked now', 'Diblokir sekarang'), fmtNum(man + fb), T('all IPs currently blocked', 'semua IP yang sedang diblokir')) +
          cell('Manual', fmtNum(man), T(sumM + ' new in 7 days', sumM + ' baru dalam 7 hari'), 'm') +
          cell('fail2ban', f2b.active ? fmtNum(fb) : na, f2b.active ? T(fmtNum(sumF) + ' bans in 7 days', fmtNum(sumF) + ' blokir dalam 7 hari') : T('automatic blocking is off', 'blokir otomatis mati'), 'f') +
          cell(T('fail2ban total', 'Total fail2ban'), isNum(f2b.total) ? fmtNum(f2b.total) : '—', T('since fail2ban last started', 'sejak fail2ban terakhir dijalankan')) +
        '</div>' +
        '<div class="vg-bstat-ch"><div class="vg-sbars">' + bars + '</div>' +
          '<div class="vg-bstat-lg"><span><i class="vg-lg f"></i>fail2ban</span><span><i class="vg-lg m"></i>Manual</span><span class="muted">' + T('new blocks per day', 'blokir baru per hari') + '</span></div></div>' +
      '</div>';
  }
  const kv = (k, v) => '<div class="vg-kv-r"><span class="muted">' + k + '</span><span>' + v + '</span></div>';
  const meter = p => '<span class="vg-meter sm ' + (p >= 90 ? 'bad' : p >= 75 ? 'warn' : '') + '"><i style="width:' + Math.min(100, p) + '%"></i></span>';

  // ---------- muat ----------
  let timer = null;
  async function load() {
    try {
      const d = await api('api/status');
      if (d.loading) { $('#liveTxt').textContent = T('Collecting data…', 'Mengumpulkan data…'); schedule(3000); return; }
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
        const jt = tx(d.job.title);
        const DONE = {
          fail2ban: T('fail2ban is installed and protecting SSH.', 'fail2ban terpasang dan melindungi SSH.'),
          updates: T('Security updates are installed.', 'Pembaruan keamanan sudah terpasang.'),
        };
        if (d.job.ok) {
          resultDlg('ok', T('Finished', 'Selesai'), '<p>' + esc(DONE[d.job.kind] || T(jt + ' finished.', jt + ' selesai.')) + '</p>');
        } else {
          // gagal: log hanya ditampilkan bila diminta (Lihat detail)
          const tail = jobLog(d.job.log).trim().split('\n').slice(-10).join('\n');
          resultDlg('err', T('Failed', 'Gagal'), '<p>' + esc(T(jt + ' did not finish.', jt + ' tidak selesai.')) + '</p>' +
            (tail ? '<details class="vg-detail"><summary>' + T('Show details', 'Lihat detail') + '</summary><pre class="logs">' + esc(tail) + '</pre></details>' : ''));
        }
        return;
      }
      schedule(running ? 4000 : 60000);
    } catch (e) {
      $('#liveDot').className = 'pulse bad';
      $('#liveTxt').textContent = T('Failed to load', 'Gagal memuat');
      toast(e.message, 'err');
      schedule(30000);
    }
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(load, ms); }

  $('#btnRefresh').addEventListener('click', async () => {
    try { await api('api/refresh', {}); toast(T('Collecting data again…', 'Data sedang dikumpulkan ulang…'), 'ok'); setTimeout(load, 4000); }
    catch (e) { toast(e.message, 'err'); }
  });
  // ---------- Pengaturan ----------
  const setGroups = () => [
    ['fail2ban (SSH)', T('Applies when fail2ban is installed through VPS Guard. Changes take effect immediately if fail2ban is already active.',
      'Berlaku saat fail2ban dipasang lewat VPS Guard. Perubahan langsung diterapkan bila fail2ban sudah aktif.'),
      ['f2b_maxretry', 'f2b_findtime', 'f2b_bantime', 'f2b_maxtime', 'f2b_increment']],
    [T('Trusted IPs & networks', 'IP & jaringan tepercaya'), T('Never blocked (by fail2ban or manually), counted as VPN/internal, and can still pass closed ports. One IP or network per line, for example an office IP or 203.0.113.0/24.',
      'Tidak pernah diblokir (fail2ban maupun blokir manual), dihitung sebagai VPN/internal, dan tetap bisa melewati port yang ditutup. Satu IP atau jaringan per baris, misalnya IP kantor atau 203.0.113.0/24.'),
      ['trusted']],
    [T('Port suggestions', 'Saran port'), T('Ports in the "always must stay open" list are never suggested for closing and cannot be closed. Format: 2128 or 1194/udp, one per line.',
      'Port di daftar "selalu wajib terbuka" tidak akan disarankan ditutup dan tidak bisa ditutup. Format: 2128 atau 1194/udp, satu per baris.'),
      ['keep_open', 'min_obs_hours', 'act_kb']],
    [T('Warnings', 'Peringatan'), '', ['warn_ssh_fails', 'warn_disk', 'warn_mem']],
    [T('Data collection', 'Pengumpulan data'), '', ['interval', 'apt_hours']],
  ];
  function setField(k, sp, v) {
    const id = 'set_' + k, label = esc(tx(sp.label));
    if (sp.type === 'bool') return '<label class="chk vg-set-wide"><input type="checkbox" id="' + id + '" data-k="' + k + '"' + (v ? ' checked' : '') + '> ' + label + '</label>';
    if (sp.type === 'nets' || sp.type === 'ports') return '<div class="vg-set-wide"><label for="' + id + '">' + label + '</label><textarea id="' + id + '" data-k="' + k + '" rows="3" spellcheck="false" autocapitalize="none" placeholder="' + (sp.type === 'nets' ? '203.0.113.10&#10;198.51.100.0/24' : '2128&#10;1194/udp') + '">' + esc((v || []).join('\n')) + '</textarea></div>';
    return '<div><label for="' + id + '">' + label + '</label><input id="' + id + '" data-k="' + k + '" type="number" min="' + sp.min + '" max="' + sp.max + '" value="' + esc(v) + '"><div class="muted sm">' + T('default ', 'bawaan ') + esc(sp.default) + ' · ' + sp.min + '–' + sp.max + '</div></div>';
  }
  // Nilai yang sedang diisi di formulir (dipakai saat ganti bahasa agar isian tidak hilang)
  function formValues() {
    const spec = (S.data || {}).settings_spec || {}, out = {};
    document.querySelectorAll('#setBody [data-k]').forEach(el => {
      const k = el.dataset.k, t = (spec[k] || {}).type;
      out[k] = t === 'bool' ? el.checked : (t === 'nets' || t === 'ports') ? el.value.split(/[\n,]+/).map(x => x.trim()).filter(Boolean) : el.value;
    });
    return out;
  }
  function renderSettings(values) {
    const d = S.data || {}, spec = d.settings_spec || {}, cur = values || d.settings || {};
    if (!d.settings_spec) { $('#setBody').innerHTML = '<div class="panel"><div class="empty">' + T('Loading…', 'Memuat…') + '</div></div>'; return; }
    $('#setBody').innerHTML = setGroups().map((g, gi) => '<section class="panel"><div class="panel-head"><div><h2>' + esc(g[0]) + '</h2>' + (g[1] ? '<p>' + esc(g[1]) + '</p>' : '') + '</div>' +
      (gi === 0 ? '<div id="setF2b">' + f2bSwitch(d) + '</div>' : '') + '</div>' +
      '<div class="vg-set-grid">' + g[2].filter(k => spec[k]).map(k => setField(k, spec[k], cur[k])).join('') + '</div></section>').join('') +
      (d.me_ip ? '<p class="muted sm">' + T('Your current IP: ', 'IP Anda sekarang: ') + '<span class="mono">' + esc(d.me_ip) + '</span></p>' : '');
    S.setRendered = true;
  }
  // ---------- halaman: setiap menu sidebar punya halaman sendiri (#/nama) ----------
  const PAGE_KEYS = ['dasbor', 'ssh', 'port', 'blokir', 'server', 'riwayat', 'pengaturan'];
  const pages = () => ({
    dasbor: T('Dashboard', 'Dasbor'), ssh: T('SSH attacks & logins', 'Serangan & login SSH'), port: T('Ports', 'Port'), blokir: T('Blocked IPs', 'IP diblokir'),
    server: T('Services & system', 'Layanan & sistem'), riwayat: T('Action history', 'Riwayat tindakan'), pengaturan: T('Settings', 'Pengaturan'),
  });
  function curPage() {
    const p = (location.hash.match(/^#\/([a-z]+)/) || [])[1];
    return PAGE_KEYS.includes(p) ? p : 'dasbor';
  }
  function pageTitle() {
    const p = curPage(), name = pages()[p];
    $('#crumbPage').textContent = name;
    document.title = name + ' · VPS Guard';
  }
  function route() {
    const p = curPage();
    document.querySelectorAll('.gk-page').forEach(m => { m.hidden = m.dataset.page !== p; });
    document.querySelectorAll('#sideNav a[data-page]').forEach(a => a.classList.toggle('on', a.dataset.page === p));
    pageTitle();
    if (p === 'pengaturan') { if (!S.setRendered) renderSettings(); } else S.setRendered = false;
    window.scrollTo(0, 0);
    focusItem();
  }
  window.addEventListener('hashchange', route);
  $('#setDefaults').addEventListener('click', async () => {
    if (!await confirmDlg(T('Restore default values?', 'Kembalikan nilai bawaan?'),
      T('<p>Every field on this page is refilled with its default value.</p><p class="muted">Not saved yet: check first, then click <b>Save settings</b> to apply.</p>',
        '<p>Semua kolom di halaman ini diisi ulang dengan nilai bawaan.</p><p class="muted">Belum tersimpan: periksa dulu, lalu klik <b>Simpan pengaturan</b> untuk menerapkan.</p>'),
      T('Fill in defaults', 'Isi nilai bawaan'), false)) return;
    const spec = (S.data || {}).settings_spec || {};
    renderSettings(Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.default])));
    await resultDlg('ok', T('Default values filled in', 'Nilai bawaan diisi'),
      T('<p>Click <b>Save settings</b> to apply them, or <b>Cancel</b> to discard.</p>', '<p>Klik <b>Simpan pengaturan</b> untuk menerapkannya, atau <b>Batal</b> untuk membatalkan.</p>'));
  });
  $('#setForm').addEventListener('submit', async e => {
    e.preventDefault();
    const out = formValues();
    if (!await confirmDlg(T('Save settings?', 'Simpan pengaturan?'),
      T('<p>The new settings take effect immediately. If fail2ban is active, its rules are updated too.</p><p class="muted">The change is recorded in Action history.</p>',
        '<p>Pengaturan baru langsung berlaku. Bila fail2ban aktif, aturannya ikut diperbarui.</p><p class="muted">Perubahan dicatat di Riwayat tindakan.</p>'),
      T('Save', 'Simpan'), false)) return;
    try {
      const r = await api('api/action', { action: 'save_settings', settings: out });
      api('api/refresh', {}).catch(() => {});
      setTimeout(async () => { await load(); renderSettings(); }, 1200);
      await resultDlg('ok', T('Settings saved', 'Pengaturan tersimpan'), '<p>' + esc(tx(r.message_i18n) || r.message || T('Saved.', 'Tersimpan.')) + '</p>');
    } catch (err) {
      await resultDlg('err', T('Settings not saved', 'Pengaturan tidak tersimpan'), '<p>' + esc(err.message) + '</p><p class="muted">' +
        T('Fix the wrong value and save again. The old settings stay in effect.', 'Perbaiki nilai yang salah lalu simpan lagi. Pengaturan lama tetap berlaku.') + '</p>');
    }
  });

  $('#blkForm').addEventListener('submit', e => {
    e.preventDefault();
    const ip = $('#blkIp').value.trim();
    if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) return resultDlg('err', T('Invalid IP address', 'Alamat IP tidak valid'),
      '<p>' + T('Correct examples: ', 'Contoh yang benar: ') + '<span class="mono">203.0.113.5</span>' + T(' or ', ' atau ') + '<span class="mono">2001:db8::1</span>.</p>');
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
  const placeholder = () => ({
    dasbor: T('Search the Dashboard or menu…', 'Cari di Dasbor atau menu…'), ssh: T('Search IP or username…', 'Cari IP atau username…'),
    port: T('Search port or process…', 'Cari port atau proses…'), blokir: T('Search blocked IPs…', 'Cari IP diblokir…'),
    server: T('Search services…', 'Cari layanan…'), riwayat: T('Search actions or IPs…', 'Cari tindakan atau IP…'), pengaturan: T('Search settings…', 'Cari pengaturan…'),
  }[curPage()] || T('Search…', 'Cari…'));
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
    const P2 = pages();
    if (r.total) sItems.push({ label: T(r.shown + ' of ' + r.total + ' match on this page', r.shown + ' dari ' + r.total + ' cocok di halaman ini'), hint: P2[curPage()], here: true });
    Object.entries(P2).filter(([k, v]) => v.toLowerCase().includes(q) || k.includes(q)).forEach(([k, v]) => sItems.push({ label: v, hint: T('Open menu', 'Buka menu'), href: '#/' + k }));
    if (/^[0-9a-f:.]{3,45}$/i.test(q) && /[.:]/.test(q)) {
      const known = ((S.data || {}).ssh || {}).top_ips || [];
      known.filter(x => x.ip.includes(q)).slice(0, 5).forEach(x => sItems.push({ label: x.ip, hint: fmtNum(x.n) + T(' attempts', ' percobaan'), href: '#/ssh' }));
      sItems.push({ label: T('Block IP ', 'Blokir IP ') + q, hint: P2.blokir, href: '#/blokir', ip: q });
    }
    sIdx = 0;
    sRes.innerHTML = sItems.length ? sItems.map((x, i) => '<a href="' + (x.href || '#') + '" data-i="' + i + '"' + (i === sIdx ? ' class="on"' : '') + '><span>' + esc(x.label) + '</span><small>' + esc(x.hint) + '</small></a>').join('') : '<div class="empty">' + T('Nothing found', 'Tidak ditemukan') + '</div>';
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
    if (p === 'blokir') html = '<button class="btn primary" type="button" data-focus="blkIp">' + T('+ Block IP', '+ Blokir IP') + '</button>';
    else if (p === 'server' && (d.updates || {}).security && !(d.job && d.job.running)) html = btn(T('Install security updates', 'Pasang pembaruan keamanan'), { action: 'security_updates' }, 'primary');
    if ($('#pageActions').innerHTML !== html) $('#pageActions').innerHTML = html;
    $('#liveBox').hidden = p !== 'dasbor';
  }
  $('#pageActions').addEventListener('click', e => {
    const b = e.target.closest('[data-focus]'); if (!b) return;
    setTimeout(() => { const el = document.getElementById(b.dataset.focus); if (el) el.focus(); }, 60);
  });
  window.addEventListener('hashchange', () => {
    pageBar();
    sIn.placeholder = placeholder();
    sIn.value = ''; // pindah halaman: saringan dikosongkan
    sRes.hidden = true; filterPage();
  });

  // ---------- ganti bahasa: tampilan ditulis ulang tanpa memuat ulang halaman ----------
  const langSel = $('#langSel');
  function setLang(l) {
    const keep = curPage() === 'pengaturan' && S.setRendered ? formValues() : null;
    LANG = l === 'id' ? 'id' : 'en';
    try { localStorage.setItem(LANG_KEY, LANG); } catch (e) { /* abaikan */ }
    langSel.value = LANG;
    applyStatic();
    pageTitle();
    sIn.placeholder = placeholder();
    if (S.data) {
      render(S.data);
      if (keep) renderSettings(keep);
    } else {
      $('#liveTxt').textContent = T('Loading…', 'Memuat…');
      if (curPage() === 'pengaturan') renderSettings();
    }
    pageBar();
    if (sIn.value) searchRender(); else filterPage();
  }
  langSel.addEventListener('change', () => setLang(langSel.value));

  langSel.value = LANG;
  applyStatic();
  $('#liveTxt').textContent = T('Loading…', 'Memuat…');
  sIn.placeholder = placeholder();
  if (!/^#\/[a-z]+/.test(location.hash)) history.replaceState(null, '', '#/dasbor');
  pageBar();
  route();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
