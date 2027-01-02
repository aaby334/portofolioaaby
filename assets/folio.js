/* =====================================================================
   FOLIO ROOM — interaksi publik (vanilla JS, tanpa dependensi)
   ===================================================================== */
(function () {
  'use strict';
  var D = document, root = D.documentElement, body = D.body;
  var $ = function (s, c) { return (c || D).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };
  var mm = function (q) { return window.matchMedia ? window.matchMedia(q).matches : false; };
  var reduce = mm('(prefers-reduced-motion: reduce)');
  var touch = mm('(hover: none)');
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function typing(el) { el = el || D.activeElement; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable); }

  var F = window.FOLIO || {};
  var Hooks = {};
  var BOOKS = Array.isArray(F.books) ? F.books : [];

  /* ---------- Ready hook (tanpa animasi welcome) ---------- */
  var onReady = [];
  requestAnimationFrame(function () {
    body.classList.add('ready');
    onReady.forEach(function (f) { try { f(); } catch (e) {} });
  });

  /* ---------- Toast ---------- */
  var toastEl = $('#toast'), toastT = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }
  /* ---------- Share karya: Web Share API, fallback salin tautan ---------- */
  function workUrl(id) {
    var base = location.origin + location.pathname;
    return id ? base + '#/karya/' + id : base;
  }
  function shareWork(title, id) {
    var url = workUrl(id);
    var data = { title: title || document.title,
                 text: title ? ('Lihat karya "' + title + '" di portofolio Aaby Graphic Designer') : document.title,
                 url: url };
    if (navigator.share) {
      navigator.share(data).catch(function () {});
      return;
    }
    function done() { toast('Tautan karya disalin!'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { toast(url); });
    } else {
      var ta = D.createElement('textarea');
      ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
      D.body.appendChild(ta); ta.select();
      try { D.execCommand('copy'); done(); } catch (e) { toast(url); }
      ta.remove();
    }
  }

  /* ---------- Theme ---------- */
  function setTheme(t) {
    if (['dark', 'light', 'auto'].indexOf(t) < 0) t = 'auto';
    root.setAttribute('data-theme', t);
    store('theme', t);
    $$('#themeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-pressed', b.dataset.t === t ? 'true' : 'false'); });
  }
  setTheme(store('theme') || 'auto');
  $$('#themeSeg button').forEach(function (b) { b.addEventListener('click', function () { setTheme(b.dataset.t); closePops(); }); });

  /* ---------- Popovers: tema / rak ---------- */
  var pops = {
    theme: { btn: $('#themeBtn'), el: $('#themeDrop') }
  };
  function setPop(name, open) {
    var p = pops[name]; if (!p || !p.el) return;
    if (p.btn) p.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      if (name === 'shelf' && Hooks.shelf) Hooks.shelf();
      if (name === 'more' && Hooks.more) Hooks.more();
      p.el.hidden = false;
      p.open = true;
    } else {
      if (!p.open && p.el.hidden) return;
      p.open = false;
      p.el.hidden = true;
    }
  }
  function closePops(except) { Object.keys(pops).forEach(function (k) { if (k !== except) setPop(k, false); }); }
  function anyPop() { return Object.keys(pops).some(function (k) { return pops[k].open; }); }
  Object.keys(pops).forEach(function (k) {
    var p = pops[k]; if (!p.btn || !p.el) return;
    p.btn.addEventListener('click', function (e) { e.stopPropagation(); var o = !p.open; closePops(k); setPop(k, o); });
    p.el.addEventListener('click', function (e) { e.stopPropagation(); if (e.target.closest('a')) closePops(); });
  });
  D.addEventListener('click', function () { closePops(); });

  /* ---------- Top bar: hilang saat halaman di-scroll ---------- */
  var topbarEl = $('.topbar');
  function syncTopbar() {
    if (!topbarEl) return;
    var hide = (window.pageYOffset || 0) > 36;
    topbarEl.classList.toggle('is-hidden', hide);
    if (hide) closePops();
  }
  window.addEventListener('scroll', syncTopbar, { passive: true });
  syncTopbar();

  /* ---------- Music ---------- */
  var au = $('#bgm'), pPlay = $('#pPlay');
  function syncMusic() {
    var playing = au && !au.paused;
    if (pPlay) {
      pPlay.innerHTML = playing ? window.PAUSE_ICON : window.PLAY_ICON;
      pPlay.setAttribute('aria-label', playing ? 'Jeda musik' : 'Putar musik');
      pPlay.classList.toggle('playing', !!playing);
    }
  }
  function toggleMusic() {
    if (!au) return;
    if (au.paused) { var pr = au.play(); if (pr && pr.then) pr.then(syncMusic).catch(syncMusic); else syncMusic(); } else { au.pause(); syncMusic(); }
  }
  if (pPlay) pPlay.addEventListener('click', toggleMusic);
  if (au) { au.addEventListener('play', syncMusic); au.addEventListener('pause', syncMusic); }

  /* ---------- Reveal + count-up ---------- */
  var io = null, ioCount = null, batch = 0, batchT = 0;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        if (el.classList.contains('in')) return;
        el.style.transitionDelay = Math.min(batch++, 10) * 60 + 'ms';
        el.classList.add('in');
      });
      clearTimeout(batchT); batchT = setTimeout(function () { batch = 0; }, 120);
    }, { threshold: 0.06 });
    $$('.rv').forEach(function (el) { io.observe(el); });
    ioCount = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting && !en.target._done) { en.target._done = true; countUp(en.target); } });
    }, { threshold: 0.4 });
  } else {
    $$('.rv').forEach(function (el) { el.classList.add('in'); });
  }
  function countUp(el) {
    var to = +el.dataset.count || 0, t0 = null;
    if (reduce) { el.textContent = to; return; }
    function step(t) { if (!t0) t0 = t; var p = Math.min((t - t0) / 1300, 1); el.textContent = Math.floor(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }

  /* ---------- Tilt (kartu) ---------- */
  if (!reduce && !touch) {
    var tiltEl = null;
    D.addEventListener('pointermove', function (e) {
      var t = e.target.closest && e.target.closest('.tilt');
      if (tiltEl && tiltEl !== t) { tiltEl.style.transform = ''; }
      tiltEl = t; if (!t) return;
      var r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      t.style.transform = 'perspective(800px) rotateX(' + (-y * 7) + 'deg) rotateY(' + (x * 7) + 'deg) translateY(-4px)';
    }, { passive: true });
  }

  /* ---------- Lightbox Modern (dengan navigasi prev/next) ---------- */
  var lb = $('#lightbox'), lbPrev = $('#lbPrev'), lbNext = $('#lbNext');
  var lbItems = [], lbIdx = -1;
  /* Order WA per karya: nomor + harga promo dari settings (FOLIO.wa/services,
     diperbarui live oleh settings-live.js dari price_list/whatsapp Appwrite) */
  function serviceForCat(cat) {
    var c = String(cat || '').toLowerCase();
    var rules = [['carousel','Carousel Instagram'],['thumbnail','Thumbnail'],
      ['website','Pembuatan Website'],['web ','Pembuatan Website'],
      ['social','Desain Social Media'],['sosmed','Desain Social Media'],
      ['feed','Desain Social Media'],['story','Desain Social Media'],
      ['film','Poster Film'],['manipul','Manipulasi'],
      ['promosi','Poster Promosi'],['merch','Poster Promosi'],
      ['flyer','Poster Promosi'],['peringatan','Poster Promosi']];
    var want = 'Poster Promosi';
    for (var i = 0; i < rules.length; i++) if (c.indexOf(rules[i][0]) >= 0) { want = rules[i][1]; break; }
    var svcs = Array.isArray(F.services) ? F.services : [];
    for (var j = 0; j < svcs.length; j++) {
      if (String(svcs[j][0] || '').toLowerCase() === want.toLowerCase()) return svcs[j];
    }
    return null;
  }
  function promoStart(price) {
    var promo = String(price || '').replace(/^~[^~]+~\s*/, '');
    var m = promo.match(/Rp\s?[\d.]+/);
    return m ? m[0].replace(/\s/, '') : '';
  }
  function orderWork(it) {
    var wa = String(F.wa || '').replace(/\D/g, '');
    if (!wa) { var f = $('.wa-float'); var m = f && f.href.match(/wa\.me\/(\d+)/); wa = m ? m[1] : ''; }
    if (!wa || !it) return;
    var svc = serviceForCat(it.cat);
    var start = svc ? promoStart(svc[1]) : '';
    var text = "Halo kak, saya mau order desain seperti karya '" + (it.title || 'ini') + "'" +
      (it.cat ? ' (folder ' + it.cat + ')' : '') + '.' +
      (start ? ' Harga ' + ((F.promo && Date.now() < Date.parse(F.promo.end)) ? 'promo ' : '') + 'mulai ' + start + ' ya?' : '') +
      ' Mohon info Basic/Standard/Premium.';
    window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  function renderLightboxItem(item) {
    if (!lb || !item) return;
    var im = $('.lb-photo img', lb) || $('img', lb);
    var ti = $('.lb-title', lb), me = $('.lb-meta', lb), dp = $('.lb-cap p', lb) || $('p', lb);
    if (im) { im.src = item.src || ''; im.alt = item.title || ''; }
    if (ti) { ti.textContent = item.title || ''; ti.hidden = !item.title; }
    var metaTxt = [item.cat || '', item.year || ''].filter(Boolean).join(' · ');
    if (me) { me.textContent = metaTxt; me.hidden = !metaTxt; }
    if (dp) { dp.textContent = item.desc || ''; dp.hidden = !item.desc; }
    var multi = lbItems.length > 1;
    if (lbPrev) lbPrev.hidden = !multi;
    if (lbNext) lbNext.hidden = !multi;
  }
  function openLightbox(src, title, desc, cat, year, id) {
    if (!lb) return;
    lbItems = [{ src: src, title: title || '', desc: desc || '', cat: cat || '', year: year || '', id: id || '' }];
    lbIdx = 0;
    renderLightboxItem(lbItems[0]);
    lb.classList.add('on');
    setTimeout(function () { var x = $('.x', lb); if (x) x.focus({ preventScroll: true }); }, 30);
  }
  function openLightboxGallery(list, idx) {
    if (!lb || !list || !list.length) return;
    lbItems = list;
    lbIdx = ((idx % list.length) + list.length) % list.length;
    renderLightboxItem(lbItems[lbIdx]);
    lb.classList.add('on');
    setTimeout(function () { var x = $('.x', lb); if (x) x.focus({ preventScroll: true }); }, 30);
  }
  function stepLightbox(dir) {
    if (!lb || !lb.classList.contains('on') || lbItems.length <= 1) return;
    lbIdx = (lbIdx + dir + lbItems.length) % lbItems.length;
    renderLightboxItem(lbItems[lbIdx]);
  }
  function closeLightbox() { if (lb && lb.classList.contains('on')) { lb.classList.remove('on'); return true; } return false; }
  if (lbPrev) lbPrev.addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(-1); });
  if (lbNext) lbNext.addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(1); });
  if (lb) lb.addEventListener('click', function (e) { if (!e.target.closest('.lb-card, .lb-nav')) closeLightbox(); });

  /* ---------- Modal Donasi / Traktir Kopi ---------- */
  var donateModal = $('#donateModal'), openDonateBtn = $('#openDonate'), dmClose = $('#dmClose');
  function setPath(pth) { try { if (location.pathname !== pth) history.pushState(null, '', pth); } catch (e) {} }
  window.__setPath = setPath;
  function openDonate() {
    if (!donateModal) return;
    setPath('/donasi');
    donateModal.hidden = false;
    try {
      var sv = JSON.parse(localStorage.getItem('dmOrder') || 'null');
      if (sv && sv.id && window.dmShowOrderRef) window.dmShowOrderRef(sv);
    } catch (e) {}
    setTimeout(function () { if (dmClose) dmClose.focus({ preventScroll: true }); }, 30);
  }
  function closeDonate() {
    if (window.dmWaTimer) { clearInterval(window.dmWaTimer); window.dmWaTimer = null; }
    if (donateModal && !donateModal.hidden) { donateModal.hidden = true; if (location.pathname === '/donasi') setPath('/'); return true; }
    return false;
  }
  if (openDonateBtn) openDonateBtn.addEventListener('click', openDonate);
  if (dmClose) dmClose.addEventListener('click', closeDonate);
  if (donateModal) donateModal.addEventListener('click', function (e) { if (e.target === donateModal) closeDonate(); });
  /* QRIS nominal: payload statis DANA dibuat dinamis (tag 54 + CRC16 ulang),
     jadi nominal terkunci pas di-scan. Cek manual tetap di DANA admin. */
  var QRIS_BASE = '00020101021126570011ID.DANA.WWW011893600915303621554902090362155490303UMI51440014ID.CO.QRIS.WWW0215ID10266205695520303UMI5204899953033605802ID5925Aaby Digital Payment, Ser6009Banyuasin61053096763046F96';
  var dmAmt = $('#dmAmt'), dmNote = $('#dmAmtNote'), dmImg = $('#dmQrisImg'), dmDl = $('#dmQrisDl'), dmStaticSrc = '';
  var dmPayBtn = $('#dmPayBtn'), dmPayStatus = $('#dmPayStatus'), dmCancelBtn = $('#dmCancelBtn'), dmResult = $('#dmResult');
  var dmCurAmt = 0, dmPoll = null, dmKeepOrder = false;
  function dmStopPoll() { if (dmPoll) { clearInterval(dmPoll); dmPoll = null; } }
  function dmFmtTime(dt) {
    return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
      dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/\./g, ':');
  }
  function dmReceipt(state, d) {
    if (!dmResult) return;
    var paid = state === 'paid', expired = state === 'expired';
    var jamExp = new Date(d.expires_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    dmResult.className = 'dm-result ' + state;
    dmResult.innerHTML =
      '<div class="rc-dash"></div>' +
      '<div class="rc-ico">' + (paid ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.5 7"/></svg>' : expired ? '\u2715' : '\u25f7') + '</div>' +
      '<h3>' + (paid ? 'Pembayaran Berhasil' : expired ? 'Tagihan Kedaluwarsa' : 'Menunggu Pembayaran') + '</h3>' +
      '<p class="rc-time">' + dmFmtTime(new Date()) + '</p>' +
      '<div class="rc-amt">IDR ' + d.amount_total.toLocaleString('id-ID') + '.00</div>' +
      '<div class="rc-rows">' +
      '<div class="rc-row"><span>Nama Penerima</span><b>Aaby Digital Payment</b></div>' +
      '<div class="rc-row"><span>Metode</span><b>QRIS DANA</b></div>' +
      '<div class="rc-row"><span>Nominal</span><b>' + fmtRp(d.amount_base) + '</b></div>' +
      '<div class="rc-row"><span>Kode Unik</span><b>' + d.unique_code + '</b></div>' +
      '<div class="rc-row"><span>Status</span><b>' + (paid ? 'Lunas' : expired ? 'Kedaluwarsa' : 'Tertunda, berlaku sampai ' + jamExp) + '</b></div>' +
      '</div>' +
      (paid ? '<p class="rc-time" id="dmWaCount">Membuka WhatsApp dalam 15 detik...</p>' +
              '<div class="co-btn-row"><button type="button" class="co-place" id="dmResultWa">Kirim bukti ke WhatsApp</button>' +
              '<button type="button" class="co-cancel" id="dmResultClose">Tutup</button></div>' :
              '<button type="button" class="rc-close" id="dmResultClose">Tutup</button>') +
      (paid || expired ? '<br><button type="button" class="rc-new" id="dmResultNew">Buat pembayaran baru</button>' : '');
    dmResult.hidden = false;
    if (paid) { try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) { var ctx = new AC(); [[523,0],[659,.12],[784,.24],[1046,.36]].forEach(function (n) { var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = n[0]; g.gain.setValueAtTime(.0001, ctx.currentTime + n[1]); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + n[1] + .03); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + n[1] + .55); o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + n[1]); o.stop(ctx.currentTime + n[1] + .6); }); } } catch (e) {} }
    var qbox = $('.dm-qris'), list = $('.dm-list');
    if (paid || expired) { if (qbox) qbox.style.display = 'none'; if (list) list.style.display = 'none'; }
    else { if (qbox) qbox.style.display = ''; if (list) list.style.display = ''; }
    $('#dmResultClose').addEventListener('click', closeDonate);
    var waBtn = $('#dmResultWa');
    function dmOpenWa() {
      if (window.dmWaTimer) { clearInterval(window.dmWaTimer); window.dmWaTimer = null; }
      var num = String((window.FOLIO && window.FOLIO.wa) || '').replace(/\D/g, '');
      if (!num) { var f = $('.wa-float'); var mm = f && f.href.match(/wa\.me\/(\d+)/); num = mm ? mm[1] : ''; }
      var txt = 'Halo kak, pembayaran saya berhasil.\n' +
        'Nominal: ' + fmtRp(d.amount_total) + ' (termasuk kode unik ' + d.unique_code + ')\n' +
        'Metode: QRIS DANA\n' +
        'Waktu: ' + dmFmtTime(new Date()) + '\n' +
        'Detail order saya: ';
      var url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(txt);
      var win = window.open(url, '_blank', 'noopener');
      if (!win) window.location.href = url;
    }
    if (waBtn) {
      waBtn.addEventListener('click', dmOpenWa);
      var sisa = 15, countEl = $('#dmWaCount');
      if (window.dmWaTimer) clearInterval(window.dmWaTimer);
      window.dmWaTimer = setInterval(function () {
        sisa--;
        if (countEl) countEl.textContent = 'Membuka WhatsApp dalam ' + sisa + ' detik...';
        if (sisa <= 0) dmOpenWa();
      }, 1000);
    }
    var nb = $('#dmResultNew');
    if (nb) nb.addEventListener('click', function () {
      try { localStorage.removeItem('dmOrder'); } catch (e) {}
      dmHideReceipt();
      setQrisAmt(dmCurAmt);
    });
  }
  function dmHideReceipt() {
    if (window.dmWaTimer) { clearInterval(window.dmWaTimer); window.dmWaTimer = null; }
    if (dmResult) { dmResult.hidden = true; dmResult.innerHTML = ''; }
    var qbox = $('.dm-qris'), list = $('.dm-list');
    if (qbox) qbox.style.display = '';
    if (list) list.style.display = '';
  }
  function qrisCrc16(str) {
    var crc = 0xFFFF;
    for (var i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return ('000' + crc.toString(16).toUpperCase()).slice(-4);
  }
  function qrisDyn(amount) {
    var i = 0, out = '';
    while (i < QRIS_BASE.length) {
      var tag = QRIS_BASE.substr(i, 2), len = parseInt(QRIS_BASE.substr(i + 2, 2), 10);
      var val = QRIS_BASE.substr(i + 4, len); i += 4 + len;
      if (tag === '63') continue;
      if (tag === '01') val = '12';
      out += tag + ('0' + val.length).slice(-2) + val;
      if (tag === '53') { var a = String(amount); out += '54' + ('0' + a.length).slice(-2) + a; }
    }
    out += '6304';
    return out + qrisCrc16(out);
  }
  function fmtRp(n) { return 'Rp' + n.toLocaleString('id-ID'); }
  function setQrisAmt(n) {
    dmCurAmt = n;
    if (!dmKeepOrder) {
      dmStopPoll();
      try { localStorage.removeItem('dmOrder'); } catch (e) {}
      if (dmCancelBtn) dmCancelBtn.hidden = true;
      dmHideReceipt();
      if (dmPayStatus) { dmPayStatus.textContent = ''; dmPayStatus.className = 'dm-pay-status'; }
      if (dmPayBtn) { dmPayBtn.disabled = false; dmPayBtn.textContent = 'Bayar & cek otomatis'; }
    }
    $$('.dm-chip').forEach(function (c) { c.classList.toggle('on', parseInt(c.dataset.amt, 10) === n); });
    if (!dmImg || !dmNote) return;
    if (!dmStaticSrc) dmStaticSrc = dmImg.src;
    if (!n) {
      dmImg.src = dmStaticSrc;
      if (dmDl) { dmDl.href = dmStaticSrc; dmDl.download = 'QRIS-AabyGraphicDesigner.jpg'; }
      dmNote.textContent = 'Nominal bebas, ketik di aplikasi pembayar';
      return;
    }
    try {
      var qr = qrcode(0, 'M'); qr.addData(qrisDyn(n)); qr.make();
      var count = qr.getModuleCount(), scale = 10, quiet = 4, size = (count + quiet * 2) * scale;
      var cv = D.createElement('canvas'); cv.width = size; cv.height = size;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.fillStyle = '#000';
      for (var r = 0; r < count; r++) for (var c = 0; c < count; c++)
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      var url = cv.toDataURL('image/png');
      dmImg.src = url;
      if (dmDl) { dmDl.href = url; dmDl.download = 'QRIS-Aaby-' + n + '.png'; }
      dmNote.textContent = 'Nominal ' + fmtRp(n) + ' \u2014 scan pakai aplikasi pembayaran apa pun';
    } catch (e) { dmNote.textContent = 'Nominalnya kebesaran, coba nominal lain'; }
  }
  $$('.dm-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var n = parseInt(chip.dataset.amt, 10);
      if (dmAmt) dmAmt.value = n.toLocaleString('id-ID');
      setQrisAmt(n);
    });
  });
  if (dmAmt) dmAmt.addEventListener('input', function () {
    var digits = dmAmt.value.replace(/\D/g, '').slice(0, 8);
    var n = digits ? parseInt(digits, 10) : 0;
    if (n > 10000000) n = 10000000;
    dmAmt.value = n ? n.toLocaleString('id-ID') : '';
    setQrisAmt(n);
  });
  /* Checkout otomatis: server bikin tagihan nominal unik, halaman ini
     menanyakan statusnya sampai lunas/kedaluwarsa. */
  function dmShowOrder(d) {
    dmKeepOrder = true; setQrisAmt(d.amount_total); dmKeepOrder = false; dmCurAmt = d.amount_base;
    if (dmAmt) dmAmt.value = d.amount_base.toLocaleString('id-ID');
    var jam = new Date(d.expires_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    if (dmNote) dmNote.textContent = 'Bayar tepat ' + fmtRp(d.amount_total) + ' (termasuk kode unik ' + d.unique_code + '), jangan dibulatkan';
    dmPayBtn.disabled = true;
    dmPayBtn.textContent = 'Menunggu pembayaran...';
    dmPayStatus.className = 'dm-pay-status';
    dmPayStatus.textContent = 'Menunggu pembayaran, berlaku sampai ' + jam + '...';
    if (dmCancelBtn) { dmCancelBtn.hidden = false; dmCancelBtn.dataset.oid = d.id; }
    dmReceipt('pending', d);
    function cek() {
      fetch('/api/qris?id=' + encodeURIComponent(d.id)).then(function (r) { return r.json(); })
      .then(function (st) {
        if (st.status === 'paid') {
          dmStopPoll();
          dmPayStatus.className = 'dm-pay-status paid';
          dmPayStatus.textContent = '\u2713 Pembayaran diterima ' + fmtRp(d.amount_total) + ', makasih! Kirim detail ordernya ke WhatsApp ya';
          dmPayBtn.textContent = 'Sudah lunas \u2713';
          if (dmCancelBtn) dmCancelBtn.hidden = true;
          if (dmNote) dmNote.textContent = 'Pembayaran selesai, QR ini sudah tidak perlu di-scan lagi';
          dmReceipt('paid', d);
        } else if (st.status === 'expired') {
          dmStopPoll();
          dmPayStatus.textContent = 'Tagihannya kedaluwarsa, buat QR baru ya';
          dmPayBtn.disabled = false;
          dmPayBtn.textContent = 'Buat QR baru';
          if (dmCancelBtn) dmCancelBtn.hidden = true;
          dmReceipt('expired', d);
        }
      }).catch(function () {});
    }
    dmStopPoll(); cek(); dmPoll = setInterval(cek, 3000);
  }
  window.dmShowOrderRef = dmShowOrder;
  try {
    var dmSaved = JSON.parse(localStorage.getItem('dmOrder') || 'null');
    if (dmSaved && dmSaved.id && Date.parse(dmSaved.expires_at) + 86400000 > Date.now()) dmShowOrder(dmSaved);
  } catch (e) {}
  if (dmCancelBtn) dmCancelBtn.addEventListener('click', function () {
    var oid = dmCancelBtn.dataset.oid;
    dmCancelBtn.disabled = true;
    fetch('/api/qris', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cancel: oid }) })
    .then(function (r) { return r.json(); }).then(function (st) {
      dmCancelBtn.disabled = false;
      dmStopPoll();
      if (st.status === 'paid') { dmPayStatus.className = 'dm-pay-status paid'; dmPayStatus.textContent = '\u2713 Pembayaran diterima, makasih!'; dmPayBtn.textContent = 'Sudah lunas \u2713'; dmCancelBtn.hidden = true; return; }
      try { localStorage.removeItem('dmOrder'); } catch (e) {}
      dmCancelBtn.hidden = true;
      dmPayBtn.disabled = false;
      dmPayBtn.textContent = 'Bayar & cek otomatis';
      setQrisAmt(dmCurAmt);
      dmPayStatus.className = 'dm-pay-status';
      dmPayStatus.className = 'dm-pay-status dm-cancelled'; dmPayStatus.innerHTML = '<span class="dm-x" aria-hidden="true">\u2715</span> Pembayaran dibatalkan';
    }).catch(function () { dmCancelBtn.disabled = false; dmPayStatus.textContent = 'Gagal membatalkan, coba lagi ya'; });
  });
  if (dmPayBtn) dmPayBtn.addEventListener('click', function () {
    if (!dmPayStatus) return;
    dmPayBtn.disabled = true;
    dmPayStatus.className = 'dm-pay-status';
    dmPayStatus.textContent = 'Membuat tagihan...';
    fetch('/api/qris', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: dmCurAmt })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
    .then(function (x) {
      if (!x.ok) throw new Error(x.d.error || 'gagal');
      var d = x.d;
      try { localStorage.setItem('dmOrder', JSON.stringify(d)); } catch (e) {}
      dmShowOrder(d);
    }).catch(function () {
      dmPayBtn.disabled = false;
      dmPayStatus.textContent = 'Cek otomatis belum aktif, bayar nominal di QR lalu kirim buktinya ke WhatsApp ya';
    });
  });
  $$('.js-copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.dataset.copy || '';
      if (!val) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () { toast('Nomor berhasil disalin!'); }).catch(function () { toast('Salin: ' + val); });
      } else {
        var ta = D.createElement('textarea'); ta.value = val; D.body.appendChild(ta); ta.select();
        try { D.execCommand('copy'); toast('Nomor berhasil disalin!'); } catch (er) { toast('Salin: ' + val); }
        ta.remove();
      }
    });
  });

  /* ---------- Smooth scroll untuk tombol CTA "Lihat karya saya" ---------- */
  $$('[data-scroll]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var sel = a.getAttribute('data-scroll');
      var target = sel ? $(sel) : null;
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  });

  /* ---------- Galeri Folder Album 3D -> Klik buka poster 4:5 tanpa folder ---------- */
  var FolderGallery = (function () {
    var stage = $('#foldersStage'), albumsEl = $('#gfAlbums'), albumView = $('#gfAlbumView');
    if (!stage || !albumsEl) return;
    var albumItems = $$('.gf-album', albumsEl);
    var posterCards = albumView ? $$('.gp-card', albumView) : [];
    var backBtn = $('#gfBack'), titleEl = $('#gfAlbumTitle'), countEl = $('#gfAlbumCount'), priceEl = $('#gfAlbumPrice');
    var entered = false, lastMode = '', suppressClickUntil = 0;
    var dragState = { row: null, moved: false, sx: 0, sl: 0 };

    window.addEventListener('pointermove', function (e) {
      var row = dragState.row;
      if (!row) return;
      var dx = e.clientX - dragState.sx;
      if (!dragState.moved && Math.abs(dx) > 6) {
        dragState.moved = true;
        row.classList.add('is-dragging');
      }
      if (dragState.moved) {
        e.preventDefault();
        row.scrollLeft = dragState.sl - dx;
      }
    });
    function endRowDrag() {
      var row = dragState.row;
      if (!row) return;
      row.classList.remove('is-dragging');
      if (dragState.moved) suppressClickUntil = performance.now() + 140;
      dragState.row = null;
      dragState.moved = false;
    }
    window.addEventListener('pointerup', endRowDrag);
    window.addEventListener('pointercancel', endRowDrag);

    function bindRowDrag(row) {
      row.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        if (row.scrollWidth <= row.clientWidth + 2) return;
        dragState.row = row;
        dragState.moved = false;
        dragState.sx = e.clientX;
        dragState.sl = row.scrollLeft;
      });
    }

    /* Bagi album secara adil bergantian ke setiap baris (2 baris desktop, 3 baris HP) dan tiap baris geser mandiri */
    function layoutAlbumRows() {
      var mode = window.innerWidth >= 760 ? 'desktop' : 'mobile';
      if (mode === lastMode) return;
      lastMode = mode;
      var rowCount = mode === 'desktop' ? 2 : 3;
      var buckets = [];
      for (var r = 0; r < rowCount; r++) buckets.push([]);
      albumItems.forEach(function (item, idx) {
        buckets[idx % rowCount].push(item);
      });
      var frag = D.createDocumentFragment();
      buckets.forEach(function (items) {
        if (!items.length) return;
        var row = D.createElement('div');
        row.className = 'gf-row';
        items.forEach(function (item) { row.appendChild(item); });
        bindRowDrag(row);
        frag.appendChild(row);
      });
      albumsEl.innerHTML = '';
      albumsEl.appendChild(frag);
    }
    layoutAlbumRows();
    window.addEventListener('resize', layoutAlbumRows);

    function closeAllFolders(except) {
      albumItems.forEach(function (el) { if (el !== except) el.classList.remove('is-open'); });
    }
    function visiblePosters() {
      return posterCards.filter(function (c) { return !c.classList.contains('is-hidden'); });
    }
    function openAlbum(catName) {
      if (!albumView) return;
      var shown = 0;
      posterCards.forEach(function (c) {
        var hide = c.dataset.cat !== catName;
        c.classList.toggle('is-hidden', hide);
        if (!hide) { c.style.animationDelay = Math.min(shown * 55, 440) + 'ms'; shown++; }
      });
      if (titleEl) titleEl.textContent = catName;
      if (countEl) countEl.textContent = shown + ' Karya';
      if (priceEl) { var src = null; albumItems.forEach(function (el) { if (el.dataset.album === catName) src = $('.gf-price', el); }); priceEl.innerHTML = src ? src.innerHTML : ''; }
      albumsEl.hidden = true;
      albumView.hidden = false;
      stage.classList.add('is-album-open');
      closeAllFolders();
    }
    function closeAlbum() {
      if (!albumView) return;
      albumView.hidden = true;
      albumsEl.hidden = false;
      stage.classList.remove('is-album-open');
      closeAllFolders();
    }

    albumItems.forEach(function (el) {
      var folder = $('.gf-folder', el);
      if (folder) {
        el.addEventListener('pointermove', function (e) {
          if (touch || reduce) return;
          var r = el.getBoundingClientRect();
          var nx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
          var ny = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
          folder.style.setProperty('--ry', (nx * 18).toFixed(1) + 'deg');
          folder.style.setProperty('--rx', (-ny * 14).toFixed(1) + 'deg');
          folder.style.setProperty('--mx', ((nx + 0.5) * 100).toFixed(0) + '%');
          folder.style.setProperty('--my', ((ny + 0.5) * 100).toFixed(0) + '%');
        });
        el.addEventListener('pointerleave', function () {
          folder.style.setProperty('--ry', '-7deg');
          folder.style.setProperty('--rx', '5deg');
          folder.style.setProperty('--mx', '50%');
          folder.style.setProperty('--my', '50%');
        });
      }
      el.addEventListener('click', function (e) {
        if (performance.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); return; }
        if (touch && !el.classList.contains('is-open')) {
          e.preventDefault(); e.stopPropagation();
          closeAllFolders(el);
          el.classList.add('is-open');
          return;
        }
        openAlbum(el.dataset.album || '');
      });
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlbum(el.dataset.album || ''); }
      });
    });

    posterCards.forEach(function (card) {
      var priceBox = card.querySelector('.gp-price');
      if (priceBox && !priceBox.querySelector('.gp-order')) {
        var ob = D.createElement('button');
        ob.type = 'button'; ob.className = 'gp-order'; ob.textContent = 'Order Now';
        ob.setAttribute('aria-label', 'Order ' + (card.dataset.title || 'karya ini') + ' via WhatsApp');
        ob.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation();
          if (window.openCheckout) window.openCheckout(card); else orderWork({ title: card.dataset.title, cat: card.dataset.cat });
        });
        priceBox.appendChild(ob);
      }
      function openLb() {
        var vis = visiblePosters();
        var list = vis.map(function (c) {
          var d = c.dataset;
          return { src: d.img, title: d.title, desc: d.desc, cat: d.cat, year: d.year, id: d.id || '' };
        });
        openLightboxGallery(list, Math.max(0, vis.indexOf(card)));
      }
      card.addEventListener('click', openLb);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLb(); }
      });
    });

    if (backBtn) backBtn.addEventListener('click', closeAlbum);
    D.addEventListener('click', function (e) {
      if (!e.target.closest('.gf-album')) closeAllFolders();
    });

    function enterStage() {
      if (entered) return;
      entered = true;
      stage.classList.add('is-in');
      setTimeout(function () { stage.classList.add('is-ready'); }, reduce ? 40 : 850);
    }
    if ('IntersectionObserver' in window) {
      var gfIo = new IntersectionObserver(function (es) {
        if (es[0] && es[0].isIntersecting) { enterStage(); gfIo.disconnect(); }
      }, { threshold: 0.08 });
      gfIo.observe(stage);
    } else {
      enterStage();
    }
  })();

  /* ---------- AJAX forms (InfinityFree-safe) ---------- */
  var FRIENDLY = 'Coba muat ulang halaman lalu kirim lagi.';
  function post(url, fd) {
    return fetch(url, { method: 'POST', body: fd, credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      return r.text().then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { j = null; }
        if (!j || typeof j !== 'object' || !('ok' in j)) { var er = new Error('nojson'); er.nojson = true; throw er; }
        return j;
      });
    });
  }
  function send(fd) { return window.FolioAppwrite.submitForm(fd); } // Appwrite (lihat assets/appwrite.js)
  $$('form.ajax').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(f); fd.append('action', f.dataset.action);
      var btn = $('button.btn', f), note = $('.fnote', f);
      if (btn) btn.disabled = true;
      if (note) { note.textContent = 'Mengirim…'; note.classList.remove('ok'); }
      send(fd).then(function (j) {
        if (note) { note.textContent = j.msg; note.classList.toggle('ok', !!j.ok); if (j.ok) f.reset(); }
      }).catch(function () {
        if (note) note.textContent = FRIENDLY;
      }).then(function () { if (btn) btn.disabled = false; });
    });
  });

  /* ---------- ID card / lanyard: tali SVG interaktif (melengkung, melar, melintir saat balik) ---------- */
  var Lanyard = (function () {
    var stage = $('#idStage'), g = $('#lanyard'), card = $('#idcard');
    if (!stage || !g || !card) return { show: function () {}, kick: function () {} };
    var th = 0, om = 0, ext = 0, ev = 0, cr = 0, cv = 0, bd = 0, bv = 0, al = 0, omPrev = 0;
    var tw = 0, tv = 0, flipDir = 1;
    var dragging = false, raf = 0, last = 0, L = 210, sw = 38, ch = 300, stw = 40;
    var down = { x: 0, y: 0, t: 0 }, off = { x: 0, y: 0 }, prev = { a: 0, t: 0, y: 0 }, moved = 0;
    var rl = $$('.rl', g), rr = $$('.rr', g), tps = $$('textPath', g);
    function geo() {
      var cs = getComputedStyle(g);
      L = parseFloat(cs.getPropertyValue('--L')) || 210;
      sw = parseFloat(cs.getPropertyValue('--sw')) || 38;
      stw = parseFloat(cs.getPropertyValue('--stw')) || 40;
      ch = card.offsetHeight || 300;
      $$('.rb', g).forEach(function (e) { e.setAttribute('stroke-width', stw + 4); });
      $$('.rf, .rs', g).forEach(function (e) { e.setAttribute('stroke-width', stw); });
    }
    function paint() {
      var len = L + ext, ey = len + 5, my = ey * 0.5;
      var tension = clamp(1 - ext * 0.0024, 0.72, 1.18);
      var pinch = clamp(1 - Math.abs(tw) * 0.92, 0.08, 1);
      var slack = ext < 0 ? -ext * 0.65 : 0;
      var swTop = sw * tension;
      var swMid = swTop * 0.52 * pinch + slack;
      var c = bd * 2.5 + clamp(om * 6.5, -24, 24);
      var twOff = tw * 16;
      var dl = 'M' + (-swTop).toFixed(1) + ' 0Q' + (-swMid + c + twOff).toFixed(1) + ' ' + my.toFixed(1) + ' 0 ' + ey.toFixed(1);
      var dr = 'M' + swTop.toFixed(1) + ' 0Q' + (swMid + c - twOff).toFixed(1) + ' ' + my.toFixed(1) + ' 0 ' + ey.toFixed(1);
      rl.forEach(function (e) { e.setAttribute('d', dl); });
      rr.forEach(function (e) { e.setAttribute('d', dr); });
      var offTxt = (10 + Math.max(0, ext) * 0.25 + Math.abs(tw) * 14).toFixed(1);
      tps.forEach(function (tp) { tp.setAttribute('startOffset', offTxt); });
      g.style.setProperty('--ext', ext.toFixed(2) + 'px');
      g.style.setProperty('--cr', cr.toFixed(4) + 'rad');
      g.style.setProperty('--clipr', (cr * 0.45 + tw * 0.16).toFixed(4) + 'rad');
      g.style.setProperty('--cliptw', clamp(1 - Math.abs(tw) * 0.48, 0.52, 1).toFixed(3));
      g.style.transform = 'rotate(' + th.toFixed(4) + 'rad)';
    }
    function pivot() { var r = stage.getBoundingClientRect(); return { x: r.left + g.offsetLeft, y: r.top + g.offsetTop }; }
    function base() { return L + 14 + ch / 2; }
    function loop(t) {
      var dt = Math.min((t - last) / 1000 || 0.016, 0.033); last = t;
      if (!dragging) {
        al = -11 * Math.sin(th) - 0.68 * om;
        om += al * dt; th += om * dt;
        ev += (-62 * ext - 6.2 * ev) * dt; ext += ev * dt;
      } else {
        al = al * 0.72 + clamp((om - omPrev) / dt, -110, 110) * 0.28;
      }
      omPrev = om;
      cv += (-22 * cr - 1.35 * cv - 0.62 * al) * dt; cr = clamp(cr + cv * dt, -1.05, 1.05);
      bv += (-44 * bd - 3.2 * bv - 20 * al - (dragging ? om * 14 : 0)) * dt; bd = clamp(bd + bv * dt, -36, 36);
      tv += (-48 * tw - 5.2 * tv) * dt; tw = clamp(tw + tv * dt, -1.2, 1.2);
      if (!dragging && Math.abs(th) < 0.002 && Math.abs(om) < 0.01 && Math.abs(ext) < 0.1 && Math.abs(ev) < 0.1 &&
          Math.abs(cr) < 0.002 && Math.abs(cv) < 0.01 && Math.abs(bd) < 0.05 && Math.abs(bv) < 0.05 &&
          Math.abs(tw) < 0.004 && Math.abs(tv) < 0.01) {
        th = om = ext = ev = cr = cv = bd = bv = tw = tv = 0; paint(); raf = 0; return;
      }
      paint(); raf = requestAnimationFrame(loop);
    }
    function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
    function kick(v) { if (!dragging && !reduce) { om += v; cv -= v * 0.85; bv -= v * 8; run(); } }
    function flipCard() {
      card.classList.toggle('flip');
      if (reduce) return;
      flipDir = -flipDir;
      tv += flipDir * 9.2;
      ev -= 140;
      om += flipDir * 0.45;
      cv -= flipDir * 0.65;
      bv += flipDir * 24;
      run();
    }
    g.addEventListener('pointerdown', function (e) {
      if (!e.target.closest('.idwrap, .clip')) return;
      geo(); dragging = true; moved = 0; g.classList.add('drag');
      try { g.setPointerCapture(e.pointerId); } catch (er) {}
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      var p = pivot(), Hh = L + ext + 14;
      var cx = p.x - Math.sin(th) * Hh - Math.sin(th + cr) * ch / 2, cy = p.y + Math.cos(th) * Hh + Math.cos(th + cr) * ch / 2;
      off = { x: e.clientX - cx, y: e.clientY - cy }; prev = { a: th, t: performance.now(), y: ext }; om = 0; ev = 0; omPrev = 0; run();
    });
    g.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      moved = Math.max(moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      var p = pivot(), vx = e.clientX - off.x - p.x, vy = e.clientY - off.y - p.y, dist = Math.hypot(vx, vy) || 1;
      var a = Math.atan2(-vx, vy), now = performance.now();
      var nextExt = clamp(dist - base(), -28, 110);
      var dtm = (now - prev.t) / 1000;
      if (dtm > 0.012) {
        om = clamp((a - prev.a) / dtm, -9.5, 9.5);
        ev = clamp((nextExt - prev.y) / dtm, -380, 380);
        prev = { a: a, t: now, y: nextExt };
      }
      ext = nextExt;
      th = clamp(a, -1.35, 1.35);
      tw = clamp(tw + om * 0.008, -0.42, 0.42);
    });
    function end() {
      if (!dragging) return; dragging = false; g.classList.remove('drag');
      if (moved < 8 && performance.now() - down.t < 400) {
        om = 0;
        flipCard();
      } else {
        if (performance.now() - prev.t > 120) { om = 0; ev = 0; }
        run();
      }
    }
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flipCard(); } });
    $('.idwrap', g).tabIndex = 0; $('.idwrap', g).setAttribute('role', 'button'); $('.idwrap', g).setAttribute('aria-label', 'Kartu ID — tekan untuk membalik');
    window.addEventListener('resize', function () { geo(); paint(); });
    geo(); paint();
    return {
      show: function () { setTimeout(function () { geo(); paint(); kick(0.32); }, 340); },
      kick: function (v) { geo(); paint(); kick(typeof v === 'number' ? v : 2.6); }
    };
  })();

  /* ---------- About Desktop Studio Stamp Pad (khusus Windows / Mac) ---------- */
  (function initAboutDesk() {
    var desk = $('#aboutDesk');
    if (!desk) return;

    var clockEl = $('#deskClock');
    function tickClock() {
      if (!clockEl) return;
      var d = new Date();
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      clockEl.textContent = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    }
    tickClock();
    setInterval(tickClock, 1000);

    var kickBtn = $('#deskKick'), dir = 1;
    if (kickBtn) {
      kickBtn.addEventListener('click', function () {
        dir = -dir;
        if (Lanyard && Lanyard.kick) Lanyard.kick(3.4 * dir);
      });
    }

    var pad = $('#deskPad'), stampsWrap = $('#deskStamps'), xyEl = $('#deskXY'), countEl = $('#deskStampN'), clearBtn = $('#deskClear');
    var LABELS = ['APPROVED', 'ORIGINAL', '4:5 READY', 'VECTOR OK', 'STUDIO', 'PRINT OK'];
    var COLORS = ['var(--accent)', '#2563eb', '#10b981', '#d97706', '#8b5cf6', 'var(--ink)'];
    var stampIdx = 0;

    function updateStampCount() {
      var n = stampsWrap ? stampsWrap.children.length : 0;
      if (pad) pad.classList.toggle('has-stamps', n > 0);
      if (countEl) countEl.textContent = n + ' Stempel';
    }
    function dropStamp(xPct, yPct) {
      if (!stampsWrap) return;
      if (stampsWrap.children.length >= 12) stampsWrap.removeChild(stampsWrap.firstElementChild);
      var el = D.createElement('span');
      el.className = 'desk-stamp';
      el.textContent = LABELS[stampIdx % LABELS.length];
      var rot = Math.round((Math.random() * 26 - 13) * 10) / 10;
      el.style.left = clamp(xPct, 14, 86) + '%';
      el.style.top = clamp(yPct, 22, 74) + '%';
      el.style.setProperty('--sr', rot + 'deg');
      el.style.setProperty('--sc', COLORS[stampIdx % COLORS.length]);
      stampIdx++;
      stampsWrap.appendChild(el);
      updateStampCount();
    }
    if (pad) {
      pad.addEventListener('pointermove', function (e) {
        if (!xyEl) return;
        var r = pad.getBoundingClientRect();
        var px = Math.round(clamp(e.clientX - r.left, 0, r.width));
        var py = Math.round(clamp(e.clientY - r.top, 0, r.height));
        var z = function (n) { return String(n).padStart(3, '0'); };
        xyEl.textContent = 'X ' + z(px) + ' · Y ' + z(py);
      });
      pad.addEventListener('click', function (e) {
        var r = pad.getBoundingClientRect();
        var xPct = ((e.clientX - r.left) / (r.width || 1)) * 100;
        var yPct = ((e.clientY - r.top) / (r.height || 1)) * 100;
        dropStamp(xPct, yPct);
      });
      pad.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          dropStamp(22 + Math.random() * 56, 26 + Math.random() * 44);
        }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (stampsWrap) stampsWrap.innerHTML = '';
        updateStampCount();
      });
    }
  })();

  /* =====================================================================
     FOLIO ROOM ENGINE — buku 3D mengorbit, spring physics, 1 loop rAF
     ===================================================================== */
  var Folio = (function () {
    var hero = $('#hero'), stage = $('#stage');
    if (!hero || !stage) return { route: function () {}, openById: function () {} };
    var shadowsEl = $('#shadows'), tip = $('#tip'), ui = $('#focusUi');
    var has3D = !!(window.CSS && CSS.supports && CSS.supports('transform-style', 'preserve-3d'));
    var flat = reduce || !has3D;
    if (!has3D) stage.classList.add('flat');

    var TILT = [-16, 12, -8, 15, -13, 9, -18, 11, -6, 17, -12, 7];
    var KEYS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's', 'o', 'open'];
    var K = { x: 120, y: 120, z: 140, rx: 160, ry: 160, rz: 120, s: 170, o: 90, open: 110 };
    var C = { x: 17, y: 17, z: 20, rx: 18, ry: 18, rz: 15, s: 21, o: 19, open: 20 };
    var MAX_ORBIT_DESKTOP = 11;
    var MAX_ORBIT_MOBILE = 6;
    var speed = typeof F.speed === 'number' ? F.speed : 1;

    /* Urutan harian deterministik: setiap hari koleksi buku di orbit berganti */
    var todayD = new Date();
    var daySeed = todayD.getFullYear() * 10000 + (todayD.getMonth() + 1) * 100 + todayD.getDate();
    function dailyOrder(arr) {
      var out = arr.slice(), s = daySeed >>> 0;
      function rnd() { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
      for (var i = out.length - 1; i > 0; i--) {
        var j = Math.floor(rnd() * (i + 1));
        var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
      }
      return out;
    }

    var W = 1, H = 1, BW = 180, BH = 239, BD = 15, mobile = false, heroDocTop = 0;
    var items = [], active = [], orbit = [];
    var mode = 'orbit', userGrid = false;
    var focusIdx = -1, focusT = 0, coverClosed = false, lastFocusEl = null;
    var hoverIdx = -1, drag = null, emptyDrag = null;
    var phase = 0, phaseV = 0, T = 0, last = 0, raf = 0, introT = -1;
    var mx = 0.5, my = 0.5, px = -9999, py = -9999, pointerIn = false;
    var gridScroll = 0, gridV = 0, G = null;
    var query = '', cat = '', heroVisible = true, current = 'home';
    var zOrder = [];

    /* ---------- data -> buku ---------- */
    var list = BOOKS.length ? BOOKS : [{ id: 0, ph: true, title: 'Belum ada karya', cat: 'Segera hadir', desc: '', year: '', sort: 0, img: '', t: null, cover: '#e9e5db', spine: '#cfc9bb', paper: '#fbf8f1', tilt: -8, seed: 0.5 }];
    function norm(s) { s = String(s || ''); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s.toLowerCase(); }

    list.forEach(function (b, i) {
      var el = D.createElement('div');
      el.className = 'book'; el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', b.ph ? b.title : ('Buka ' + b.title + ' — ' + b.cat));
      el.style.setProperty('--cc', b.cover); el.style.setProperty('--sc', b.spine); el.style.setProperty('--pc', b.paper);
      var img = b.t && b.t['900'] ? '<img src="' + esc(b.t['900']) + '" alt="' + esc(b.title) + '" draggable="false" decoding="async" loading="' + (i < 6 ? 'eager' : 'lazy') + '">' : '<span class="ph-t">' + esc(b.title) + '</span>';
      el.innerHTML = '<div class="b3d"><div class="fr"><div class="cv">' + img + '</div><div class="inside"></div></div>' +
        '<div class="pg"><span class="pk">' + esc(b.cat) + '</span><span class="pt">' + esc(b.title) + '</span><span class="pd">' + esc(b.desc) + '</span><span class="pf"><span>' + esc(F.owner || '') + '</span><span>' + esc(b.year) + '</span></span></div>' +
        '<div class="bk"></div><div class="sp"></div><div class="fe"></div><div class="tp"></div><div class="bt"></div></div>';
      stage.appendChild(el);
      var shd = D.createElement('div'); shd.className = 'shd'; shadowsEl.appendChild(shd);
      var it = { i: i, b: b, el: el, shd: shd, p: {}, v: {}, tilt: typeof b.tilt === 'number' ? b.tilt : TILT[i % 12], seed: typeof b.seed === 'number' ? b.seed : (Math.sin(i * 91.7) * 0.5 + 0.5),
        slot: -1, gslot: -1, release: 0, fx: 0, fy: 0, last: {}, key: norm(b.title + ' ' + b.cat + ' ' + b.desc), catKey: b.cat };
      KEYS.forEach(function (k) { it.p[k] = 0; it.v[k] = 0; });
      it.p.s = 0.15; it.p.o = 0;
      items.push(it);
      el.addEventListener('pointerdown', function (e) { onBookDown(it, e); });
      el.addEventListener('pointerenter', function () { if (!touch && !drag && focusIdx < 0) setHover(it.i); });
      el.addEventListener('pointerleave', function () { if (hoverIdx === it.i) setHover(-1); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFocus(it); } });
      el.addEventListener('focus', function () { if (!touch && focusIdx < 0) setHover(it.i, true); });
      el.addEventListener('blur', function () { if (hoverIdx === it.i) setHover(-1); });
    });

    /* ---------- ukuran & ring ---------- */
    var ringPts = [], ringAcc = [], ringLen = 1;
    function measure() {
      W = hero.clientWidth || innerWidth; H = hero.clientHeight || innerHeight;
      var r = hero.getBoundingClientRect(); heroDocTop = r.top + (window.pageYOffset || 0);
      var prevMob = mobile;
      mobile = innerWidth < 760;
      BW = mobile ? Math.min(innerWidth * 0.30, 140) : clamp(innerWidth * 0.128, 130, 230);
      BW = Math.min(BW, H * 0.21);
      BH = BW * 1.327; BD = BW * 0.085;
      stage.style.setProperty('--bw', BW.toFixed(2) + 'px');
      stage.style.setProperty('--bh', BH.toFixed(2) + 'px');
      stage.style.setProperty('--bd', BD.toFixed(2) + 'px');
      buildRing();
      if (prevMob !== mobile && items.length) { applyFilter(false); } else { computeGrid(); }
    }
    function buildRing() {
      var cx = W / 2, cy = 0.53 * H, rx = (mobile ? 0.5 : 0.42) * W, ry = (mobile ? 0.42 : 0.43) * H, N = 720;
      ringPts = []; ringAcc = [0];
      for (var i = 0; i <= N; i++) {
        var t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        var x = cx + (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), 0.5) * rx;
        var y = cy + (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), 0.5) * ry;
        ringPts.push([x, y]);
        if (i > 0) { var pp = ringPts[i - 1]; ringAcc.push(ringAcc[i - 1] + Math.hypot(x - pp[0], y - pp[1])); }
      }
      ringLen = ringAcc[N] || 1;
    }
    function ringAt(u) {
      u = ((u % 1) + 1) % 1;
      var L = u * ringLen, lo = 0, hi = ringAcc.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (ringAcc[mid] < L) lo = mid; else hi = mid; }
      var seg = (ringAcc[hi] - ringAcc[lo]) || 1, f = (L - ringAcc[lo]) / seg, a = ringPts[lo], b = ringPts[hi];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    function computeGrid() {
      var n = Math.max(1, active.length), cols = mobile ? 3 : 6;
      var gs = Math.min(0.78, 0.24 * H / BH);
      var cellW = Math.min(BW * gs + (mobile ? 12 : 30), W * 0.94 / cols);
      var rowH = BH * gs + (mobile ? 18 : 34);
      var rows = Math.ceil(n / cols), totalH = rows * rowH;
      var visTop = (mobile ? 0.36 : 0.44) * H, avail = H - visTop - (mobile ? 70 : 30);
      var y0 = totalH <= avail ? Math.max(visTop + rowH / 2, 0.66 * H - totalH / 2 + rowH / 2) : visTop + rowH / 2;
      G = { cols: cols, gs: gs, cellW: cellW, rowH: rowH, y0: y0, visTop: visTop, max: Math.max(0, totalH - avail) };
      gridScroll = clamp(gridScroll, 0, G.max);
    }

    /* ---------- filter ---------- */
    function matches(it) {
      if (it.b.ph) return true;
      if (cat && it.catKey !== cat) return false;
      if (query) return it.key.indexOf(norm(query)) >= 0;
      return true;
    }
    function applyFilter(kick) {
      var prevActive = {}; active.forEach(function (it) { prevActive[it.i] = 1; });
      active = items.filter(matches);
      var limit = mobile ? MAX_ORBIT_MOBILE : MAX_ORBIT_DESKTOP;
      var orbPool = (!query && !cat) ? dailyOrder(active) : active;
      orbit = orbPool.slice(0, limit);
      items.forEach(function (it) { it.slot = -1; it.gslot = -1; });
      orbit.forEach(function (it, k) { it.slot = k; });
      active.forEach(function (it, k) { it.gslot = k; });
      computeGrid();
      if (kick) items.forEach(function (it) { if (!!prevActive[it.i] !== (it.gslot >= 0)) { it.v.rz += (it.seed - 0.5) * 500; it.v.z += 120; } });
    }

    /* ---------- target per buku ---------- */
    var tg = {};
    function target(it) {
      var i = it.i, depth = 0.6 + it.seed * 0.8, hov = hoverIdx === i && !drag && focusIdx < 0;
      tg.open = 0; tg.o = 1; tg.z = 0;
      // intro: masih di headline
      if (introT >= 0 && T - introT < it.release) {
        tg.x = W / 2; tg.y = 0.5 * H; tg.z = 0; tg.rx = 0; tg.ry = 0; tg.rz = 0; tg.s = 0.15; tg.o = 0; return tg;
      }
      // focus view
      if (focusIdx >= 0) {
        if (i === focusIdx) {
          var fs = mobile ? Math.min(1.25, 0.36 * H / BH, 0.46 * W / BW) : Math.min(1.6, 0.56 * H / BH);
          tg.s = fs;
          tg.x = mobile ? W / 2 + BW * fs * 0.5 : Math.max(BW * fs * 1.5 + 30, 0.53 * W - BW * fs / 2 - 24);
          tg.y = (mobile ? 0.34 : 0.5) * H;
          tg.z = 120; tg.rz = 0; tg.ry = -12 + (mx - 0.5) * 8; tg.rx = (my - 0.5) * -6;
          tg.open = (T - focusT > 0.65 && !coverClosed) ? 0.92 : 0;
          return tg;
        }
        tg.x = it.fx; tg.y = it.fy; tg.z = -40; tg.rx = 0; tg.ry = 0; tg.rz = it.tilt * 2; tg.s = 0.8; tg.o = 0; return tg;
      }
      var inSet = mode === 'grid' ? it.gslot >= 0 : it.slot >= 0;
      if (!inSet) { // jatuh keluar layar
        tg.x = it.p.x; tg.y = H + 1.2 * BH; tg.z = 0; tg.rx = 30; tg.ry = 0; tg.rz = it.tilt + (it.seed - 0.5) * 220; tg.s = 0.9; tg.o = 0; return tg;
      }
      if (mode === 'grid') {
        var col = it.gslot % G.cols, row = Math.floor(it.gslot / G.cols);
        var rowCount = Math.min(G.cols, active.length - row * G.cols);
        var left = W / 2 - (rowCount - 1) * G.cellW / 2;
        tg.x = left + col * G.cellW + (mx - 0.5) * -10 * depth;
        tg.y = G.y0 + row * G.rowH - gridScroll + (my - 0.5) * -8 * depth;
        tg.rx = (my - 0.5) * -8; tg.ry = (mx - 0.5) * 12; tg.rz = it.tilt * 0.15; tg.s = G.gs;
        tg.o = clamp((tg.y - (G.visTop - G.rowH * 0.25)) / (G.rowH * 0.45), 0, 1);
      } else {
        var pt = ringAt(phase / (Math.PI * 2) + it.slot / orbit.length);
        var x = pt[0], y = pt[1], s = 1;
        var dx = Math.abs(x - W / 2);
        if (y < 0.53 * H && dx < 0.2 * W) { // top clearance
          var f = 1 - dx / (0.2 * W); f = f * f * (3 - 2 * f);
          var yMin = 0.17 * H + 0.35 * BH;
          if (y < yMin) y += (yMin - y) * f;
          s *= 1 - 0.25 * f;
        }
        x += (mx - 0.5) * -38 * depth; y += (my - 0.5) * -26 * depth;
        if (!reduce) y += Math.sin(T * 0.7 + i * 1.7) * 5;
        tg.x = x; tg.y = y; tg.s = s;
        tg.rz = it.tilt + (reduce ? 0 : Math.sin(T * 0.5 + i * 1.3) * 2.5);
        tg.rx = (my - 0.5) * -16; tg.ry = (mx - 0.5) * 22;
      }
      if (pointerIn && !drag && !hov && !touch) { // cursor repel
        var ddx = tg.x - px, ddy = tg.y - py, d = Math.hypot(ddx, ddy), R = 1.25 * BW;
        if (d < R && d > 0.01) { var push = (1 - d / R) * 0.35 * BW; tg.x += ddx / d * push; tg.y += ddy / d * push; }
      }
      if (hov) { tg.z = 70; tg.s *= 1.07; tg.rz *= 0.45; tg.open = 0.06; }
      if (drag && drag.it === it && drag.moved >= 6) {
        tg.z = 110; tg.s = (mode === 'grid' ? G.gs : 1) * 1.1;
        tg.rz = it.tilt + drag.vx * 2.2; tg.ry = drag.vx * 3; tg.rx = -drag.vy * 3;
      }
      return tg;
    }

    /* ---------- loop ---------- */
    function frame(now) {
      raf = requestAnimationFrame(frame);
      var dt = Math.min((now - last) / 1000 || 0.016, 0.033); last = now; T += dt;
      var f60 = dt * 60;
      if (mode === 'orbit' && focusIdx < 0 && !reduce) phase += dt * 0.035 * speed;
      if (!emptyDrag) { phase += phaseV * f60; phaseV *= Math.pow(0.93, f60); }
      if (mode === 'grid' && G) {
        if (!emptyDrag) { gridScroll += gridV * dt; gridV *= Math.pow(0.92, f60); }
        if (gridScroll < 0) { gridScroll += (0 - gridScroll) * 0.2; gridV *= 0.5; }
        if (gridScroll > G.max) { gridScroll += (G.max - gridScroll) * 0.2; gridV *= 0.5; }
      }
      var steps = mobile ? 2 : 4, h = dt / steps;
      for (var n = 0; n < items.length; n++) {
        var it = items[n], t = target(it), p = it.p, v = it.v;
        if (reduce) { for (var q = 0; q < KEYS.length; q++) { var kk = KEYS[q]; p[kk] = t[kk]; v[kk] = 0; } }
        else {
          for (var sstep = 0; sstep < steps; sstep++) {
            for (var j = 0; j < KEYS.length; j++) {
              var k = KEYS[j];
              if (drag && drag.it === it && drag.moved >= 6 && (k === 'x' || k === 'y')) continue;
              v[k] += (K[k] * (t[k] - p[k]) - C[k] * v[k]) * h;
              p[k] += v[k] * h;
            }
          }
        }
        if (drag && drag.it === it && drag.moved >= 6) { p.x = drag.x; p.y = drag.y; v.x = 0; v.y = 0; }
        write(it);
      }
      sortZ();
    }
    function write(it) {
      var p = it.p, el = it.el, L = it.last, o = clamp(p.o, 0, 1);
      if (o < 0.02) { if (!L.off) { el.classList.add('off'); it.shd.style.opacity = '0'; L.off = true; } return; }
      if (L.off) { el.classList.remove('off'); L.off = false; }
      el.style.transform = 'translate3d(' + (p.x - BW / 2).toFixed(2) + 'px,' + (p.y - BH / 2).toFixed(2) + 'px,' + p.z.toFixed(2) + 'px) rotateZ(' + p.rz.toFixed(2) + 'deg) rotateX(' + p.rx.toFixed(2) + 'deg) rotateY(' + p.ry.toFixed(2) + 'deg) scale(' + Math.max(0.01, p.s).toFixed(4) + ')';
      var os = o > 0.995 ? '' : o.toFixed(3);
      if (L.o !== os) { el.style.opacity = os; L.o = os; }
      var op = clamp(p.open, 0, 1);
      if (L.open === undefined || Math.abs(L.open - op) > 0.002) { el.style.setProperty('--open', op.toFixed(3)); L.open = op; }
      var gx = clamp(p.ry * 1.6, -45, 45);
      if (L.gx === undefined || Math.abs(L.gx - gx) > 0.6) { el.style.setProperty('--gx', gx.toFixed(1)); L.gx = gx; }
      var lift = Math.max(0, p.z);
      it.shd.style.transform = 'translate3d(' + (p.x - BW / 2).toFixed(1) + 'px,' + (p.y + BH * p.s * 0.42 - BW * 0.15 + lift * 0.18).toFixed(1) + 'px,0) scale(' + (Math.max(0.05, p.s) * (1 + lift / 300)).toFixed(3) + ')';
      it.shd.style.opacity = (o * clamp(0.9 - lift / 260, 0.15, 0.9)).toFixed(3);
    }
    function sortZ() {
      var arr = items.slice().sort(function (a, b) { return (a.p.z + (a.i === hoverIdx ? 0.5 : 0)) - (b.p.z + (b.i === hoverIdx ? 0.5 : 0)) || a.p.y - b.p.y; });
      for (var i = 0; i < arr.length; i++) { if (arr[i].last.zi !== i) { arr[i].el.style.zIndex = String(i + 1); arr[i].last.zi = i; } }
    }
    function shouldRun() { return current === 'home' && !D.hidden && heroVisible; }
    function sync() {
      if (shouldRun()) { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    D.addEventListener('visibilitychange', sync);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { heroVisible = es[0].isIntersecting; sync(); }, { threshold: 0 }).observe(hero);
    }

    /* ---------- hover + tooltip ---------- */
    var tipB = tip ? $('b', tip) : null, tipS = tip ? $('small', tip) : null;
    function setHover(i, viaKey) {
      hoverIdx = i;
      if (!tip || touch) return;
      if (i < 0 || focusIdx >= 0) { tip.classList.remove('on'); return; }
      var b = items[i].b; tipB.textContent = b.title; tipS.textContent = b.cat;
      tip.classList.add('on');
      if (viaKey) { var r = items[i].el.getBoundingClientRect(); moveTip(r.left + r.width / 2, r.top); }
    }
    function moveTip(x, y) { if (tip) tip.style.transform = 'translate(' + x.toFixed(0) + 'px,' + (y - 14).toFixed(0) + 'px) translate(-50%,-100%)'; }

    /* ---------- pointer ---------- */
    function local(e) { return { x: e.clientX, y: e.clientY + (window.pageYOffset || 0) - heroDocTop }; }
    hero.addEventListener('pointermove', function (e) {
      var l = local(e); px = l.x; py = l.y; pointerIn = true;
      if (e.pointerType === 'mouse' || !touch) { mx = clamp(e.clientX / W, 0, 1); my = clamp(l.y / H, 0, 1); }
      if (hoverIdx >= 0) moveTip(e.clientX, e.clientY);
    }, { passive: true });
    hero.addEventListener('pointerleave', function () { pointerIn = false; px = py = -9999; mx += (0.5 - mx) * 0.5; my += (0.5 - my) * 0.5; });

    function onBookDown(it, e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.stopPropagation();
      if (focusIdx >= 0 && it.i !== focusIdx) return;
      var l = local(e);
      drag = { it: it, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: l.x, y: l.y, lt: performance.now(), vx: 0, vy: 0, moved: 0, inFocus: focusIdx >= 0 };
      try { it.el.setPointerCapture(e.pointerId); } catch (er) {}
      it.el.addEventListener('pointermove', onDragMove);
      it.el.addEventListener('pointerup', onDragEnd);
      it.el.addEventListener('pointercancel', onDragEnd);
    }
    function onDragMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var l = local(e), now = performance.now(), dtm = Math.max(1, now - drag.lt);
      var ivx = (l.x - drag.x) / (dtm / 16.67), ivy = (l.y - drag.y) / (dtm / 16.67);
      drag.vx = drag.vx * 0.5 + ivx * 0.5; drag.vy = drag.vy * 0.5 + ivy * 0.5;
      drag.x = l.x; drag.y = l.y; drag.lt = now;
      drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
      if (drag.inFocus) return;
      if (drag.moved >= 6) { drag.it.el.classList.add('drag'); if (tip) tip.classList.remove('on'); }
    }
    var THROW = ['Lemparan bagus.', 'Selalu kembali.', 'Gravitasi: opsional.'];
    function onDragEnd(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag, it = d.it; drag = null;
      it.el.removeEventListener('pointermove', onDragMove);
      it.el.removeEventListener('pointerup', onDragEnd);
      it.el.removeEventListener('pointercancel', onDragEnd);
      it.el.classList.remove('drag');
      if (e.type === 'pointercancel') return;
      if (d.moved < 6) {
        if (d.inFocus) { coverClosed = !coverClosed; focusT = T - 1; return; }
        openFocus(it); return;
      }
      if (d.inFocus) return;
      if (performance.now() - d.lt > 90) { d.vx = 0; d.vy = 0; }
      it.v.x = clamp(d.vx * 60, -4000, 4000); it.v.y = clamp(d.vy * 60, -4000, 4000);
      it.v.rz += d.vx * 30;
      if (Math.hypot(d.vx, d.vy) > 6) toast(THROW[Math.floor(Math.random() * THROW.length)]);
    }

    // drag di ruang kosong: putar ring (orbit) / gulir grid / tutup focus
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.book')) return;
      if (e.button !== undefined && e.button !== 0) return;
      emptyDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, lt: performance.now(), v: 0, moved: 0 };
    });
    window.addEventListener('pointermove', function (e) {
      if (!emptyDrag || e.pointerId !== emptyDrag.id) return;
      var dx = e.clientX - emptyDrag.x, dy = e.clientY - emptyDrag.y, now = performance.now(), dtm = Math.max(1, now - emptyDrag.lt);
      emptyDrag.moved = Math.max(emptyDrag.moved, Math.hypot(e.clientX - emptyDrag.sx, e.clientY - emptyDrag.sy));
      emptyDrag.x = e.clientX; emptyDrag.y = e.clientY; emptyDrag.lt = now;
      if (focusIdx >= 0) return;
      if (mode === 'grid') { gridScroll -= dy; emptyDrag.v = emptyDrag.v * 0.5 + (-dy / (dtm / 1000)) * 0.5; }
      else { var dp = dx * 0.0045; phase += dp; emptyDrag.v = emptyDrag.v * 0.5 + (dp / (dtm / 16.67)) * 0.5; }
    }, { passive: true });
    function endEmpty(e) {
      if (!emptyDrag || e.pointerId !== emptyDrag.id) return;
      var d = emptyDrag; emptyDrag = null;
      if (e.type === 'pointercancel') return;
      if (d.moved < 6) { if (focusIdx >= 0) closeFocus(); return; }
      if (performance.now() - d.lt > 90) d.v = 0;
      if (mode === 'grid') gridV = clamp(d.v, -3000, 3000); else phaseV = clamp(d.v, -0.15, 0.15);
    }
    window.addEventListener('pointerup', endEmpty);
    window.addEventListener('pointercancel', endEmpty);

    // wheel: ring berputar hanya untuk scroll horizontal / Shift / scroll ke atas saat di puncak halaman
    stage.addEventListener('wheel', function (e) {
      if (focusIdx >= 0) { e.preventDefault(); return; }
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
      if (mode === 'grid') {
        if (G && G.max > 0 && !((gridScroll >= G.max - 1 && dy > 0) || (gridScroll <= 1 && dy < 0))) { e.preventDefault(); gridScroll = clamp(gridScroll + dy * 0.9, 0, G.max); gridV = 0; }
        else if (userGrid) e.preventDefault();
        return;
      }
      var horiz = Math.abs(dx) > Math.abs(dy);
      var atTop = (window.pageYOffset || 0) <= 0 && dy < 0;
      if (horiz || e.shiftKey || atTop) {
        e.preventDefault();
        phaseV = clamp(phaseV + (horiz ? dx : dy) * 0.00009, -0.15, 0.15);
      }
    }, { passive: false });

    /* ---------- scroll lock ---------- */
    function updateLock() {
      var lock = current === 'home' && focusIdx >= 0;
      root.classList.toggle('lock', lock);
    }
    function toTop(cb) {
      if ((window.pageYOffset || 0) > 4) { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); setTimeout(cb, reduce ? 0 : 420); }
      else cb();
    }

    /* ---------- focus view ---------- */
    var fp = { k: $('#fpKicker'), t: $('#fpTitle'), by: $('#fpBy'), cat: $('#fpCat'), yr: $('#fpYear'), so: $('#fpSort'), d: $('#fpDesc'), save: $('#fpSave') };
    function flyTargets(except) {
      items.forEach(function (o) {
        if (o.i === except) return;
        var ang = Math.atan2(o.p.y - H / 2, o.p.x - W / 2);
        o.fx = o.p.x + Math.cos(ang) * 0.62 * W; o.fy = o.p.y + Math.sin(ang) * 0.62 * H;
      });
    }
    function fillPanel(b) {
      fp.k.textContent = b.cat + (b.year ? ' · ' + b.year : '');
      fp.t.textContent = b.title;
      fp.by.textContent = 'oleh ' + (F.owner || '');
      fp.cat.textContent = b.cat; fp.yr.textContent = b.year || '—'; fp.so.textContent = '#' + (b.sort || 0);
      fp.d.textContent = b.desc || '';
      fp.d.hidden = !b.desc;
      syncSave(b);
    }
    function openFocus(it) {
      if (!it) return;
      if (it.b.ph) { toast('Tambahkan karya lewat panel admin.'); return; }
      var first = focusIdx < 0;
      if (first) lastFocusEl = it.el;
      flyTargets(it.i);
      if (!first && focusIdx !== it.i) { var prev = items[focusIdx]; prev.v.rz += 260; }
      focusIdx = it.i; focusT = T; coverClosed = false;
      setHover(-1);
      fillPanel(it.b);
      body.classList.add('focus');
      ui.hidden = false;
      if (first) {
        requestAnimationFrame(function () { requestAnimationFrame(function () { body.classList.add('focus-in'); }); });
        setTimeout(function () { var c = $('#fClose'); if (c && focusIdx >= 0) c.focus({ preventScroll: true }); }, 80);
      } else {
        body.classList.remove('focus-in'); void ui.offsetWidth; body.classList.add('focus-in');
      }
      it.v.rz += it.p.rz > 0 ? -160 : 160; it.v.z += 200;
      updateLock(); sync();
    }
    function closeFocus(silent) {
      if (focusIdx < 0) return;
      var it = items[focusIdx];
      focusIdx = -1;
      body.classList.remove('focus', 'focus-in');
      setTimeout(function () { if (focusIdx < 0) ui.hidden = true; }, 320);
      items.forEach(function (o) { o.v.rz += (o.seed - 0.5) * 300; });
      updateLock();
      if (!silent && it && it.el) { try { it.el.focus({ preventScroll: true }); } catch (e) {} }
      if (!silent) setHover(-1);
    }
    function step(dir) {
      if (focusIdx < 0) return;
      var set = active.length ? active.filter(function (x) { return !x.b.ph; }) : items;
      var idx = set.indexOf(items[focusIdx]);
      if (idx < 0) { set = items.filter(function (x) { return !x.b.ph; }); idx = set.indexOf(items[focusIdx]); }
      if (!set.length) return;
      openFocus(set[(idx + dir + set.length) % set.length]);
    }
    $('#fClose').addEventListener('click', function () { closeFocus(); });
    $('#fPrev').addEventListener('click', function () { step(-1); });
    $('#fNext').addEventListener('click', function () { step(1); });
    (function () {
      var act = $('.fp-act', ui), contact = null;
      if (!act) return;
      var sb = D.createElement('button');
      sb.type = 'button'; sb.className = 'btn ghost'; sb.id = 'fpShare';
      sb.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg><span>Bagikan</span>';
      sb.addEventListener('click', function () {
        if (focusIdx < 0) return;
        var b = items[focusIdx].b;
        shareWork(b.title, b.id);
      });
      if (contact) act.insertBefore(sb, contact); else act.appendChild(sb);
    })();
    ui.addEventListener('keydown', function (e) { // kunci fokus di dalam dialog
      if (e.key !== 'Tab') return;
      var f = $$('button, a[href], [tabindex]:not([tabindex="-1"])', ui).filter(function (x) { return !x.hidden && x.offsetParent !== null; });
      if (!f.length) return;
      var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && D.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && D.activeElement === z) { e.preventDefault(); a.focus(); }
    });

    /* ---------- Rak Saya (localStorage) ---------- */
    var shelf = [];
    try { shelf = JSON.parse(store('folio_shelf') || '[]'); if (!Array.isArray(shelf)) shelf = []; } catch (e) { shelf = []; }
    var byId = {}; items.forEach(function (it) { if (!it.b.ph) byId[it.b.id] = it; });
    shelf = shelf.filter(function (id) { return !!byId[id]; });
    var shelfN = $('#shelfN'), shelfBtn = $('#shelfBtn');
    function saveShelf() { store('folio_shelf', JSON.stringify(shelf)); if (shelfN) shelfN.textContent = shelf.length; }
    saveShelf();
    function syncSave(b) {}
    fp.save.addEventListener('click', function () {
      if (focusIdx < 0) return;
      var b = items[focusIdx].b;
      var card = D.querySelector('.gp-card[data-id="' + b.id + '"]');
      if (card && window.openCheckout) window.openCheckout(card);
      else orderWork({ title: b.title, cat: b.cat });
    });
    function flyToShelf(it, done) {
      var cv = $('.cv', it.el), to = shelfBtn;
      if (!cv || !to || reduce) { done(); return; }
      var a = cv.getBoundingClientRect(), z = to.getBoundingClientRect();
      var w = Math.min(a.width, 220), h = w * 1.327;
      var el = D.createElement('div'); el.className = 'fly';
      el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.background = it.b.cover;
      if (it.b.t) { var im = D.createElement('img'); im.src = it.b.t['300']; im.alt = ''; el.appendChild(im); }
      D.body.appendChild(el);
      var x0 = a.left + a.width / 2 - w / 2, y0 = a.top + a.height / 2 - h / 2;
      var x1 = z.left + z.width / 2 - w / 2, y1 = z.top + z.height / 2 - h / 2;
      var cx = (x0 + x1) / 2 - 120, cy = Math.min(y0, y1) - 220, t0 = performance.now();
      (function anim(now) {
        var t = Math.min((now - t0) / 900, 1), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, u = 1 - e;
        var x = u * u * x0 + 2 * u * e * cx + e * e * x1, y = u * u * y0 + 2 * u * e * cy + e * e * y1;
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + (e * 400) + 'deg) scale(' + (1 - e * 0.92) + ')';
        el.style.opacity = t > 0.92 ? String((1 - t) / 0.08) : '1';
        if (t < 1) requestAnimationFrame(anim); else { el.remove(); done(); }
      })(t0);
    }
    function renderShelf() {
      var listEl = $('#shelfList'), empty = $('#shelfEmpty');
      if (!listEl) return;
      listEl.innerHTML = '';
      shelf.forEach(function (id) {
        var it = byId[id]; if (!it) return;
        var b = it.b, btn = D.createElement('button');
        btn.type = 'button'; btn.setAttribute('aria-label', 'Buka ' + b.title);
        btn.innerHTML = '<span class="sc" style="--c:' + esc(b.cover) + '">' + (b.t ? '<img src="' + esc(b.t['200']) + '" alt="" loading="lazy">' : '') + '</span><span>' + esc(b.title) + '</span>';
        btn.addEventListener('click', function () { closePops(); openById(id); });
        listEl.appendChild(btn);
      });
      if (empty) empty.hidden = shelf.length > 0;
    }
    function openById(id) {
      var it = byId[id]; if (!it) return;
      if (current !== 'home') { pendingOpen = id; history.pushState(null, '', '/'); route(); return; }
      toTop(function () { openFocus(it); });
    }
    var pendingOpen = null;
    Hooks.shelf = function () { renderShelf(); };
    Hooks.openWork = openById;
    Hooks.more = function () { renderMore(); };

    /* ---------- Search ---------- */
    var q = $('#q'), res = $('#sResults'), sel = -1, results = [];
    function hl(text, needle) {
      var frag = D.createDocumentFragment();
      text = String(text || '');
      if (!needle) { frag.appendChild(D.createTextNode(text)); return frag; }
      var ns = '', map = [];
      for (var i = 0; i < text.length; i++) { var c = norm(text[i]); for (var j = 0; j < c.length; j++) { ns += c[j]; map.push(i); } }
      var at = ns.indexOf(needle);
      if (at < 0) { frag.appendChild(D.createTextNode(text)); return frag; }
      var s = map[at], e = map[at + needle.length - 1] + 1;
      frag.appendChild(D.createTextNode(text.slice(0, s)));
      var m = D.createElement('mark'); m.textContent = text.slice(s, e); frag.appendChild(m);
      frag.appendChild(D.createTextNode(text.slice(e)));
      return frag;
    }
    function renderResults() {
      if (!res) return;
      var nq = norm(query.trim());
      res.innerHTML = '';
      if (!nq) { res.hidden = true; q.setAttribute('aria-expanded', 'false'); q.setAttribute('aria-activedescendant', ''); return; }
      results = items.filter(function (it) { return !it.b.ph && it.key.indexOf(nq) >= 0 && (!cat || it.catKey === cat); }).slice(0, 8);
      sel = results.length ? 0 : -1;
      if (!results.length) {
        var li0 = D.createElement('li'); li0.className = 'empty'; li0.setAttribute('role', 'option'); li0.setAttribute('aria-disabled', 'true');
        li0.textContent = 'Tidak ada karya yang cocok…'; res.appendChild(li0);
      }
      results.forEach(function (it, i) {
        var b = it.b, li = D.createElement('li');
        li.id = 'sr-' + b.id; li.setAttribute('role', 'option');
        var th = D.createElement('span'); th.className = 'st'; th.style.setProperty('--c', b.cover);
        if (b.t) { var im = D.createElement('img'); im.src = b.t['120']; im.alt = ''; im.loading = 'lazy'; th.appendChild(im); }
        var tx = D.createElement('span'), bt = D.createElement('b'), sm = D.createElement('small');
        bt.appendChild(hl(b.title, nq)); sm.appendChild(hl(b.cat, nq));
        tx.appendChild(bt); tx.appendChild(sm); li.appendChild(th); li.appendChild(tx);
        li.addEventListener('mousedown', function (e) { e.preventDefault(); });
        li.addEventListener('click', function () { pick(i); });
        li.addEventListener('mousemove', function () { if (sel !== i) { sel = i; markSel(); } });
        res.appendChild(li);
      });
      res.hidden = false; q.setAttribute('aria-expanded', 'true');
      markSel();
    }
    function markSel() {
      $$('li', res).forEach(function (li, i) { li.setAttribute('aria-selected', i === sel && results.length ? 'true' : 'false'); });
      var cur = results[sel];
      q.setAttribute('aria-activedescendant', cur ? 'sr-' + cur.b.id : '');
      var el = cur ? D.getElementById('sr-' + cur.b.id) : null; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
    function pick(i) {
      var it = results[i]; if (!it) return;
      closeResults(); q.blur();
      openFocus(it);
    }
    function closeResults() { if (res) { res.hidden = true; q.setAttribute('aria-expanded', 'false'); q.setAttribute('aria-activedescendant', ''); } }
    if (q) {
      q.addEventListener('input', function () { query = q.value; applyFilter(true); renderResults(); });
      q.addEventListener('focus', function () { if (query.trim()) renderResults(); });
      q.addEventListener('blur', function () { setTimeout(closeResults, 120); });
      q.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (res.hidden) renderResults(); else if (results.length) { sel = (sel + 1) % results.length; markSel(); } }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (results.length) { sel = (sel - 1 + results.length) % results.length; markSel(); } }
        else if (e.key === 'Enter') { e.preventDefault(); if (results.length) pick(Math.max(0, sel)); }
        else if (e.key === 'Escape') { if (q.value) { q.value = ''; query = ''; applyFilter(true); } closeResults(); e.stopPropagation(); }
      });
    }

    /* ---------- chips kategori ---------- */
    function setCat(c) {
      cat = cat === c ? '' : c;
      $$('.chip[data-cat]').forEach(function (b) { var on = b.dataset.cat === cat; b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      var more = $('#moreChip');
      if (more) { var ovf = $$('#chips .chip.ovf').some(function (b) { return b.dataset.cat === cat; }); more.setAttribute('aria-pressed', ovf ? 'true' : 'false'); }
      applyFilter(true);
      if (query.trim()) renderResults();
      if (cat && mode === 'orbit') phaseV += 0.02;
    }
    $$('#chips > .chip[data-cat]').forEach(function (b) { b.addEventListener('click', function () { setCat(b.dataset.cat); }); });
    function renderMore() {
      var md = $('#moreDrop'); if (!md) return;
      md.innerHTML = '';
      $$('#chips .chip.ovf').forEach(function (src) {
        var b = D.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.cat = src.dataset.cat;
        b.innerHTML = src.innerHTML; b.setAttribute('aria-pressed', src.dataset.cat === cat ? 'true' : 'false');
        b.addEventListener('click', function () { setCat(src.dataset.cat); closePops(); });
        md.appendChild(b);
      });
    }

    /* ---------- keyboard global ---------- */
    D.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (closeDonate()) return;
        if (closeLightbox()) return;
        if (anyPop()) { closePops(); return; }
        if (focusIdx >= 0 && current === 'home') { closeFocus(); return; }
        return;
      }
      if (lb && lb.classList.contains('on')) {
        if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
        return;
      }
      if (current !== 'home') return;
      if (focusIdx >= 0 && !typing()) {
        if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
        return;
      }
      if (e.key === '/' && !typing() && !e.ctrlKey && !e.metaKey && q) { e.preventDefault(); toTop(function () { q.focus(); }); }
    });

    /* ---------- resize ---------- */
    var rT = 0;
    window.addEventListener('resize', function () { clearTimeout(rT); rT = setTimeout(measure, 150); });

    /* ---------- init ---------- */
    measure();
    applyFilter(false);
    items.forEach(function (it, i) { it.p.x = W / 2; it.p.y = 0.5 * H; it.release = reduce ? 0 : 0.25 + i * 0.07; });
    updateLock();
    if (reduce) { introT = -1; } else { introT = 0; T = 0; }
    onReady.push(function () { if (!reduce) { T = 0; introT = 0; } sync(); });
    sync();

    return {
      route: function (h) {
        current = h;
        if (h !== 'home' && focusIdx >= 0) closeFocus(true);
        updateLock();
        if (h === 'home') { setTimeout(measure, 30); }
        sync();
        if (h === 'home' && pendingOpen != null) { var id = pendingOpen; pendingOpen = null; setTimeout(function () { var it = byId[id]; if (it) openFocus(it); }, 350); }
      },
      openById: openById,
      closeFocus: closeFocus
    };
  })();

  /* ---------- Dockbar Kapsul Liquid Glass (auto-hide desktop + geser iOS/HP) ---------- */
  var NavDock = (function () {
    var dock = $('#navDock'), track = $('#ndTrack'), pill = $('#ndPill');
    if (!dock || !track || !pill) return { sync: function () {} };
    var navEls = $$('.nd-item', track);

    function placePill(el) {
      if (!el) el = $('.nd-item.on', track) || navEls[0];
      if (!el) return;
      pill.style.setProperty('--px', el.offsetLeft + 'px');
      pill.style.setProperty('--pw', el.offsetWidth + 'px');
    }

    // Desktop: sembunyikan saat scroll turun, tampil lagi saat scroll naik
    var lastY = window.pageYOffset || 0;
    window.addEventListener('scroll', function () {
      var y = window.pageYOffset || 0;
      if (innerWidth < 760) { dock.classList.remove('is-hidden'); lastY = y; return; }
      if (y < 40) { dock.classList.remove('is-hidden'); }
      else if (y > lastY + 8) { dock.classList.add('is-hidden'); }
      else if (y < lastY - 6) { dock.classList.remove('is-hidden'); }
      lastY = y;
    }, { passive: true });

    // Liquid Glass geser / slide interaktif (HP/iOS & desktop)
    var slide = null;
    function itemAt(clientX) {
      var best = navEls[0], bestD = Infinity;
      navEls.forEach(function (a) {
        var r = a.getBoundingClientRect(), d = Math.abs(clientX - (r.left + r.width / 2));
        if (d < bestD) { bestD = d; best = a; }
      });
      return best;
    }
    track.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      slide = { id: e.pointerId, sx: e.clientX, moved: 0, cap: false, target: itemAt(e.clientX) };
    });
    track.addEventListener('pointermove', function (e) {
      if (!slide || e.pointerId !== slide.id) return;
      slide.moved = Math.max(slide.moved, Math.abs(e.clientX - slide.sx));
      if (slide.moved < 6) return;
      if (!slide.cap) { slide.cap = true; try { track.setPointerCapture(e.pointerId); } catch (er) {} }
      dock.classList.add('dragging');
      var tr = track.getBoundingClientRect();
      var over = itemAt(e.clientX);
      slide.target = over;
      navEls.forEach(function (a) { a.classList.toggle('hover-lens', a === over); });
      var pw = over ? over.offsetWidth : 64;
      var pad = 5;
      var pxVal = clamp(e.clientX - tr.left - pw / 2, pad, tr.width - pw - pad);
      pill.style.setProperty('--px', pxVal.toFixed(1) + 'px');
      pill.style.setProperty('--pw', pw + 'px');
    });
    function endSlide(e) {
      if (!slide || e.pointerId !== slide.id) return;
      var s = slide; slide = null;
      dock.classList.remove('dragging');
      navEls.forEach(function (a) { a.classList.remove('hover-lens'); });
      if (s.moved >= 5 && s.target) {
        placePill(s.target);
        var href = s.target.getAttribute('href');
        if (href && location.pathname !== href) { history.pushState(null, '', href); route(); }
      } else {
        placePill();
      }
    }
    track.addEventListener('pointerup', endSlide);
    track.addEventListener('pointercancel', endSlide);
    window.addEventListener('resize', function () {
      if (innerWidth < 760) dock.classList.remove('is-hidden');
      placePill();
    });

    return { sync: function () { dock.classList.remove('is-hidden'); requestAnimationFrame(function () { placePill(); }); } };
  })();

  /* ---------- Gambar project otomatis: cadangan bila layanan utama gagal ---------- */
  $$('img.pj-auto').forEach(function (im) {
    im.addEventListener('error', function () {
      var alt = im.getAttribute('data-alt-src');
      if (alt) { im.removeAttribute('data-alt-src'); im.src = alt; }
      else { im.classList.add('pj-fail'); }
    });
  });

  /* ---------- Hash router dengan transisi halaman smooth ---------- */
  var pages = $$('.page'), links = $$('[data-nav]'), curPage = null, routeT = 0;
  function showPage(h, scrollToWorks) {
    pages.forEach(function (p) { p.classList.remove('is-leaving'); p.classList.toggle('show', p.dataset.page === h); });
    links.forEach(function (a) { var on = a.dataset.nav === h; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    body.classList.toggle('r-home', h === 'home');
    window.scrollTo(0, 0);
    var page = $('[data-page="' + h + '"]');
    if (io && page) $$('.rv', page).forEach(function (el) { el.classList.remove('in'); el.style.transitionDelay = ''; io.unobserve(el); io.observe(el); });
    Folio.route(h);
    NavDock.sync();
    syncTopbar();
    if (h === 'home' && scrollToWorks) {
      setTimeout(function () {
        var sec = $('#hasil-desain');
        if (sec) sec.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }, 140);
    }
    if (h === 'about') Lanyard.show();
  }
  function route() {
    var raw = location.pathname.replace(/^\//, '').replace(/\/$/, '');
    if (!raw && location.hash) raw = location.hash.replace(/^#\/?/, '');
    if (!raw) raw = 'home';
    var openModal = null;
    if (raw === 'donasi') { openModal = 'donasi'; raw = 'home'; }
    if (raw === 'keranjang') { openModal = 'keranjang'; raw = 'home'; }
    if (openModal) setTimeout(function () {
      if (openModal === 'donasi') openDonate();
      else if (window.openCart) window.openCart();
    }, 60);
    var workMatch = raw.match(/^karya\/(\d+)$/);
    var scrollToWorks = (raw === 'work' || raw === 'hasil-desain');
    var h = (scrollToWorks || workMatch) ? 'home' : raw;
    if (workMatch && Hooks.openWork) {
      var wid = workMatch[1];
      setTimeout(function () { Hooks.openWork(wid); }, 350);
    }
    if (!$('[data-page="' + h + '"]')) h = 'home';
    closePops();
    if (openModal !== 'donasi') closeDonate();
    clearTimeout(routeT);
    if (curPage === null || curPage === h || reduce) {
      curPage = h;
      showPage(h, scrollToWorks);
      return;
    }
    var prev = $('[data-page="' + curPage + '"]');
    curPage = h;
    links.forEach(function (a) { var on = a.dataset.nav === h; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    NavDock.sync();
    if (prev && prev.classList.contains('show')) {
      prev.classList.remove('show');
      prev.classList.add('is-leaving');
      routeT = setTimeout(function () { showPage(h, scrollToWorks); }, 200);
    } else {
      showPage(h, scrollToWorks);
    }
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  D.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="/"]') : null;
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    var href = a.getAttribute('href');
    if (!/^\/(project|about|reviews|contact|karya|donasi|keranjang)?$/.test(href)) return;
    e.preventDefault();
    if (location.pathname !== href) history.pushState(null, '', href);
    route();
  });
  syncMusic();
  route();

  /* ---------- Loading klik kartu Project ---------- */
  D.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('.pj-card') : null;
    if (!a || reduce || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    if (D.querySelector('.pj-load')) return;
    var ov = D.createElement('div');
    ov.className = 'pj-load'; ov.setAttribute('role', 'status');
    ov.innerHTML = '<div class="spin"></div>';
    body.appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('on'); });
    setTimeout(function () {
      window.open(a.href, '_blank', 'noopener');
      ov.classList.remove('on');
      setTimeout(function () { ov.remove(); }, 300);
    }, 1000);
  });

  /* ---------- Checkout karya ---------- */
  var coModal = null, coState = null, coPoll = null;
  function coEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function coMethods() {
    var list = [{ name: 'QRIS', value: '', note: 'Scan, nominal otomatis terkunci' }];
    var ms = (window.FOLIO && Array.isArray(window.FOLIO.orderMethods) && window.FOLIO.orderMethods.length) ? window.FOLIO.orderMethods : ((window.FOLIO && Array.isArray(window.FOLIO.methods)) ? window.FOLIO.methods : []);
    ms.forEach(function (m) { if (m && m.name) list.push(m); });
    if (list.length === 1) list.push({ name: 'DANA', value: '085789505165', note: 'Albim Jesti' });
    return list;
  }
  function coTotal() { return coState.unit * coState.qty; }
  function coRender() {
    var methods = coMethods();
    /* e-wallet/bank ada minimal transfer Rp10.000: nominal kecil diarahkan QRIS */
    var kecil = coTotal() > 0 && coTotal() < 10000;
    if (kecil && coState.method !== 0) coState.method = 0;
    coModal.innerHTML =
      '<div class="co-card" role="dialog" aria-modal="true" aria-label="Checkout">' +
      '<div class="co-head"><button type="button" class="co-back" id="coClose" aria-label="Kembali">&larr;</button>' +
      '<h3>My Order</h3><span></span></div>' +
      (coState.cartItems ? coState.cartItems.map(function (it) {
        return '<div class="co-item"><img src="' + coEsc(it.img) + '" alt="">' +
          '<div class="co-item-info"><b>' + coEsc(it.title) + '</b><small>' + coEsc(it.cat) + '</small>' +
          '<strong>' + (it.unit === 0 ? 'Gratis' : fmtRp(it.unit)) + '</strong></div></div>';
      }).join('') :
      '<div class="co-item"><img src="' + coEsc(coState.img) + '" alt="">' +
      '<div class="co-item-info"><b>' + coEsc(coState.title) + '</b><small>' + coEsc(coState.cat) + '</small>' +
      '<strong>' + (coState.unit === 0 ? 'Gratis' : fmtRp(coState.unit)) + '</strong></div>' +
      '<div class="co-qty"><button type="button" id="coMinus" aria-label="Kurangi">&minus;</button>' +
      '<span>' + coState.qty + '</span><button type="button" id="coPlus" aria-label="Tambah">+</button></div></div>') +
      '<h4 class="co-sub">Data pembeli</h4>' +
      '<div class="co-buyer">' +
      '<label><span>Nomor WhatsApp</span><input id="coWa" type="tel" inputmode="tel" autocomplete="tel" placeholder="08xxxxxxxxxx" value="' + coEsc(coState.wa || '') + '"></label>' +
      '<label><span>Email</span><input id="coEmail" type="email" autocomplete="email" placeholder="nama@email.com" value="' + coEsc(coState.email || '') + '"></label>' +
      '</div>' +
      '<h4 class="co-sub">Order confirmation</h4>' +
      '<button type="button" class="co-method-toggle" id="coMethodToggle" aria-expanded="' + (coState.methodsOpen ? 'true' : 'false') + '">' +
      '<span><b>' + coEsc(methods[coState.method].name) + '</b><small>' + (coState.methodsOpen ? 'Tutup pilihan metode' : 'Ketuk untuk ganti metode pembayaran') + '</small></span>' +
      '<span class="co-chevron">' + (coState.methodsOpen ? '&#9650;' : '&#9660;') + '</span></button>' +
      '<div class="co-methods"' + (coState.methodsOpen ? '' : ' hidden') + '>' + methods.map(function (m, i) {
        var off = kecil && i !== 0;
        return '<button type="button" class="co-method' + (coState.method === i ? ' on' : '') + (off ? ' off' : '') + '" data-m="' + i + '"' + (off ? ' disabled' : '') + '>' +
          '<span class="co-method-info"><b>' + coEsc(m.name) + '</b><small>' +
          coEsc(off ? 'Minimal transfer Rp10.000, pakai QRIS ya' : (m.value ? m.value + (m.note ? ' · ' + m.note : '') : m.note)) + '</small></span>' +
          '<span class="co-radio"></span></button>';
      }).join('') + '</div>' +
      (kecil ? '<p class="co-status">Nominal di bawah Rp10.000 cuma bisa lewat QRIS, e-wallet ada minimal transfernya.</p>' : '') +
      '<div id="coPayArea"></div>' +
      '<div class="co-foot"><div><small>Total price</small><strong>' + (coTotal() === 0 ? 'Gratis' : fmtRp(coTotal())) + '</strong></div>' +
      '<button type="button" class="co-cart" id="coCart" aria-label="Masukkan ke keranjang" title="Masukkan ke keranjang"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.6"/><circle cx="17" cy="20" r="1.6"/><path d="M3 3h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20 7H6"/></svg></button>' +
      '<button type="button" class="co-place" id="coPlace">Place order</button></div></div>';
    $('#coClose').addEventListener('click', coClose);
    if ($('#coMinus')) $('#coMinus').addEventListener('click', function () { if (coState.qty > 1) { coState.qty--; coRender(); } });
    if ($('#coPlus')) $('#coPlus').addEventListener('click', function () { if (coState.qty < 99) { coState.qty++; coRender(); } });
    $('#coMethodToggle').addEventListener('click', function () { coState.methodsOpen = !coState.methodsOpen; coRender(); });
    $$('.co-method', coModal).forEach(function (b) {
      b.addEventListener('click', function () { coState.method = +b.dataset.m; coState.methodsOpen = false; coRender(); });
    });
    $('#coWa').addEventListener('input', function () { coState.wa = this.value; });
    $('#coEmail').addEventListener('input', function () { coState.email = this.value; });
    $('#coPlace').addEventListener('click', coPlace);
    $('#coCart').addEventListener('click', function () {
      var id = String(coState.workKey || '');
      try {
        var arr = JSON.parse(store('folio_shelf') || '[]'); if (!Array.isArray(arr)) arr = [];
        if (arr.indexOf(id) >= 0) { toast('Sudah ada di keranjang'); return; }
        arr.push(id); store('folio_shelf', JSON.stringify(arr));
        var n = $('#shelfN'); if (n) n.textContent = arr.length;
        var sb = $('#shelfBtn');
        var imgEl = coModal ? coModal.querySelector('.co-item img') : null;
        if (sb && imgEl && !reduce) {
          var a = imgEl.getBoundingClientRect(), z = sb.getBoundingClientRect();
          var fly = D.createElement('img'); fly.src = coState.img; fly.alt = ''; fly.className = 'fly-cart';
          fly.style.left = a.left + 'px'; fly.style.top = a.top + 'px';
          fly.style.width = a.width + 'px'; fly.style.height = a.height + 'px';
          D.body.appendChild(fly);
          var dx = (z.left + z.width / 2) - (a.left + a.width / 2);
          var dy = (z.top + z.height / 2) - (a.top + a.height / 2);
          requestAnimationFrame(function () {
            fly.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(.08) rotate(12deg)';
            fly.style.opacity = '.25';
          });
          setTimeout(function () {
            fly.remove();
            sb.classList.remove('shake'); void sb.offsetWidth; sb.classList.add('shake');
          }, 780);
        } else if (sb) { sb.classList.remove('shake'); void sb.offsetWidth; sb.classList.add('shake'); }
        toast('Masuk keranjang ✓');
      } catch (e) {}
    });
  }
  function coClose() {
    if (coPoll) { clearInterval(coPoll); coPoll = null; }
    if (window.coCountTimer) { clearInterval(window.coCountTimer); window.coCountTimer = null; }
    if (window.dmWaTimer) { clearInterval(window.dmWaTimer); window.dmWaTimer = null; }
    if (coModal) { coModal.remove(); coModal = null; }
  }
  function coQrUrl(amount) {
    var qr = qrcode(0, 'M'); qr.addData(qrisDyn(amount)); qr.make();
    var count = qr.getModuleCount(), scale = 10, quiet = 4, size = (count + quiet * 2) * scale;
    var cv = D.createElement('canvas'); cv.width = size; cv.height = size;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.fillStyle = '#000';
    for (var r = 0; r < count; r++) for (var c = 0; c < count; c++)
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    return cv.toDataURL('image/png');
  }
  function coWa(text) {
    var num = String((window.FOLIO && window.FOLIO.wa) || '').replace(/\D/g, '');
    if (!num) { var f = $('.wa-float'); var mm = f && f.href.match(/wa\.me\/(\d+)/); num = mm ? mm[1] : ''; }
    var url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
    if (!window.open(url, '_blank', 'noopener')) window.location.href = url;
  }
  function coPlace() {
    var area = $('#coPayArea'), btn = $('#coPlace'), m = coMethods()[coState.method];
    var waDigits = String(coState.wa || '').replace(/\D/g, '');
    if (waDigits.length < 9) { area.innerHTML = '<p class="co-status">Isi nomor WhatsApp yang benar dulu ya.</p>'; $('#coWa').focus(); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(coState.email || '').trim())) { area.innerHTML = '<p class="co-status">Isi email yang benar dulu ya.</p>'; $('#coEmail').focus(); return; }
    btn.disabled = true;
    area.innerHTML = '<p class="co-status">Membuat tagihan ' + coEsc(m.name) + '...</p>';
    fetch('/api/qris', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: coTotal(), free: coTotal() === 0, note: coState.title + ' x' + coState.qty, wa: coState.wa, email: coState.email, work: coState.workKey }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.id) throw new Error(d.error || 'gagal');
        /* tampilan pembayaran terpisah dari menu checkout */
        var desc = coState.method === 0
          ? 'Scan QRIS ini pakai aplikasi pembayaran apa pun. Nominal sudah terkunci, sesudah bayar statusnya berubah otomatis.'
          : 'Transfer ke tujuan di bawah ini pakai aplikasi ' + m.name + '. Nominal wajib persis termasuk kode unik biar terkonfirmasi otomatis.';
        coModal.innerHTML = '<div class="co-card co-payview" role="dialog" aria-modal="true" aria-label="Pembayaran ' + coEsc(m.name) + '">' +
          '<div class="co-head"><span></span><h3>Pembayaran ' + coEsc(m.name) + '</h3>' +
          '<button type="button" class="co-back" id="coPayClose" aria-label="Tutup">&times;</button></div>' +
          '<div class="co-proc"><svg class="co-proc-clock" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="24" cy="24" r="20"/><line class="co-hand-h" x1="24" y1="24" x2="24" y2="14"/><line class="co-hand-m" x1="24" y1="24" x2="31" y2="28"/></svg><b id="coCountdown">--:--</b><span>Selesaikan sebelum waktu habis</span></div>' +
          '<p class="co-status"><span class="co-pending-dot"></span>Menunggu pembayaran</p>' +
          '<div class="co-receipt">' +
          '<div class="co-row"><span>Pesanan</span><b>' + coEsc(coState.title) + ' x' + coState.qty + '</b></div>' +
          '<div class="co-row"><span>Metode</span><b>' + coEsc(m.name) + '</b></div>' +
          '<div class="co-row"><span>Nominal</span><b>' + fmtRp(d.amount_total) + '</b></div>' +
          '<div class="co-row"><span>Kode unik</span><b>' + d.unique_code + '</b></div></div>' +
          (coState.method === 0
            ? '<div class="co-qr"><img src="' + coQrUrl(d.amount_total) + '" alt="QRIS">' +
              '<p>Scan dan bayar persis <b>' + fmtRp(d.amount_total) + '</b> (termasuk kode unik ' + d.unique_code + '), jangan dibulatkan.</p></div>'
            : '<div class="co-receipt co-dest-rows">' +
              '<div class="co-row"><span>Nomor ' + coEsc(m.name) + '</span><b>' + coEsc(m.value) + '</b></div>' +
              (m.note ? '<div class="co-row"><span>Nama penerima</span><b>' + coEsc(m.note) + '</b></div>' : '') +
              '<div class="co-row"><span>Transfer persis</span><b>' + fmtRp(d.amount_total) + '</b></div></div>') +
          (coState.method === 0
            ? '<button type="button" class="co-cancel" id="coCancel">Batalkan transaksi</button>'
            : '<div class="co-btn-row"><button type="button" class="co-place" id="coCopyDest">Salin nomor</button>' +
              '<button type="button" class="co-cancel" id="coCancel">Batalkan transaksi</button></div>') + '</div>';
        $('#coPayClose').addEventListener('click', coClose);
        function tickCount() {
          var el = $('#coCountdown'); if (!el) return;
          var sisa = Math.max(0, Math.floor((Date.parse(d.expires_at) - Date.now()) / 1000));
          el.textContent = String(Math.floor(sisa / 60)).padStart(2, '0') + ':' + String(sisa % 60).padStart(2, '0');
        }
        tickCount();
        if (window.coCountTimer) clearInterval(window.coCountTimer);
        window.coCountTimer = setInterval(tickCount, 1000);
        if (coState.method !== 0) {
          function salin(txt, el) {
            function ok() { el.textContent = 'Tersalin'; }
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok).catch(function () {});
          }
          $('#coCopyDest').addEventListener('click', function () { salin(String(m.value || ''), this); });
        }
        $('#coCancel').addEventListener('click', function () {
          fetch('/api/qris', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cancel: d.id }) }).catch(function () {});
          if (coPoll) { clearInterval(coPoll); coPoll = null; }
          if (window.coCountTimer) { clearInterval(window.coCountTimer); window.coCountTimer = null; }
          coModal.innerHTML = '<div class="co-card co-success" role="dialog" aria-modal="true" aria-label="Pembayaran Dibatalkan">' +
            '<div class="co-done"><div class="co-cancel-anim" aria-hidden="true">' +
            '<svg viewBox="0 0 52 52"><circle class="cc-ring" cx="26" cy="26" r="24" fill="none"/><path class="cc-x" fill="none" d="M17 17l18 18M35 17L17 35"/></svg></div>' +
            '<h4>Pembayaran Dibatalkan</h4>' +
            '<p>Transaksi ini sudah dibatalkan, tidak ada pembayaran yang masuk. Silakan buat pesanan lagi ya.</p>' +
            '<div class="co-done-btns"><button type="button" class="co-place" id="coAgain">Kembali ke checkout</button>' +
            '<button type="button" class="co-cancel" id="coExpClose">Tutup</button></div></div></div>';
          $('#coAgain').addEventListener('click', coRender);
          $('#coExpClose').addEventListener('click', coClose);
        });
        function cek() {
          fetch('/api/qris?id=' + d.id).then(function (r) { return r.json(); }).then(function (st) {
            if (st.status === 'paid') {
              if (coPoll) { clearInterval(coPoll); coPoll = null; }
              if (window.coCountTimer) { clearInterval(window.coCountTimer); window.coCountTimer = null; }
              try{var AC=window.AudioContext||window.webkitAudioContext;if(AC){var ctx=new AC();[[523,0],[659,.12],[784,.24],[1046,.36]].forEach(function(n){var o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=n[0];g.gain.setValueAtTime(.0001,ctx.currentTime+n[1]);g.gain.exponentialRampToValueAtTime(.25,ctx.currentTime+n[1]+.03);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+n[1]+.55);o.connect(g);g.connect(ctx.destination);o.start(ctx.currentTime+n[1]);o.stop(ctx.currentTime+n[1]+.6);});}}catch(e){}
              /* tampilan sukses terpisah dari menu checkout */
              coModal.innerHTML = '<div class="co-card co-success" role="dialog" aria-modal="true" aria-label="Pembayaran Berhasil">' +
                '<div class="co-done"><div class="rc-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.5 7"/></svg></div>' +
                '<h4>Pembayaran Berhasil</h4>' +
                '<p class="co-big-amount">' + (d.amount_total === 0 ? 'Gratis' : fmtRp(d.amount_total)) + '</p>' +
                '<div class="co-receipt">' +
                '<div class="co-row"><span>Pesanan</span><b>' + coEsc(coState.title) + ' x' + coState.qty + '</b></div>' +
                '<div class="co-row"><span>Metode</span><b>' + coEsc(m.name) + '</b></div>' +
                '<div class="co-row"><span>Kode unik</span><b>' + d.unique_code + '</b></div>' +
                '<div class="co-row"><span>Status</span><b class="co-ok-text">Lunas</b></div></div>' +
                (st.delivery_link ? '<p>Link file pesananmu:</p><p class="co-link"><a href="' + coEsc(st.delivery_link) + '" target="_blank" rel="noopener">' + coEsc(st.delivery_link) + '</a></p>' : '') +
                (d.amount_total === 0 ? '' : '<p class="co-status" id="coWaCount">Membuka WhatsApp dalam 15 detik...</p>') +
                '<div class="co-btn-row"><button type="button" class="co-place" id="coWaNow">Kirim bukti ke WhatsApp</button>' +
                '<button type="button" class="co-cancel" id="coDoneClose">Tutup</button></div></div></div>';
              var sisa = 15;
              function buka() {
                if (window.dmWaTimer) { clearInterval(window.dmWaTimer); window.dmWaTimer = null; }
                coWa('Halo kak, pembayaran saya berhasil.\nOrder: "' + coState.title + '" (' + coState.cat + ') x' + coState.qty +
                  '\nNominal: ' + fmtRp(d.amount_total) + ' (termasuk kode unik ' + d.unique_code + ')\nMetode: ' + m.name +
                  '\nWA saya: ' + coState.wa + '\nEmail saya: ' + coState.email +
                  (st.delivery_link ? '\nLink file saya: ' + st.delivery_link : '') + '\nDetail order saya: ');
              }
              $('#coWaNow').addEventListener('click', buka);
              $('#coDoneClose').addEventListener('click', coClose);
              if (window.dmWaTimer) clearInterval(window.dmWaTimer);
              if (d.amount_total !== 0) window.dmWaTimer = setInterval(function () {
                sisa--;
                var el = $('#coWaCount');
                if (el) el.textContent = 'Membuka WhatsApp dalam ' + sisa + ' detik...';
                if (sisa <= 0) buka();
              }, 1000);
            } else if (st.status === 'expired' || st.status === 'cancelled') {
              if (coPoll) { clearInterval(coPoll); coPoll = null; }
              if (window.coCountTimer) { clearInterval(window.coCountTimer); window.coCountTimer = null; }
              var batal = st.status === 'cancelled';
              coModal.innerHTML = '<div class="co-card co-success" role="dialog" aria-modal="true" aria-label="' + (batal ? 'Pembayaran Dibatalkan' : 'Tagihan Kedaluwarsa') + '">' +
                '<div class="co-done"><div class="co-cancel-anim" aria-hidden="true">' +
                '<svg viewBox="0 0 52 52"><circle class="cc-ring" cx="26" cy="26" r="24" fill="none"/><path class="cc-x" fill="none" d="M17 17l18 18M35 17L17 35"/></svg></div>' +
                '<h4>' + (batal ? 'Pembayaran Dibatalkan' : 'Tagihan Kedaluwarsa') + '</h4>' +
                '<p>' + (batal ? 'Transaksi ini sudah dibatalkan, tidak ada pembayaran yang masuk. Silakan buat pesanan lagi ya.' : 'Waktu pembayaran habis, silakan buat pesanan lagi ya.') + '</p>' +
                '<div class="co-done-btns"><button type="button" class="co-place" id="coAgain">Kembali ke checkout</button>' +
                '<button type="button" class="co-cancel" id="coExpClose">Tutup</button></div></div></div>';
              $('#coAgain').addEventListener('click', coRender);
              $('#coExpClose').addEventListener('click', coClose);
            }
          }).catch(function () {});
        }
        cek();
        coPoll = setInterval(cek, 3000);
      })
      .catch(function () {
        area.innerHTML = '<p class="co-status">Pembayaran otomatis lagi gangguan, coba lagi atau pilih metode lain.</p>';
        btn.disabled = false;
      });
  }

  /* ---------- Keranjang Saya: tampilan sendiri ---------- */
  function cartItems() {
    var arr = [];
    try { arr = JSON.parse(store('folio_shelf') || '[]'); if (!Array.isArray(arr)) arr = []; } catch (e) { arr = []; }
    return arr.map(function (id) {
      var card = D.querySelector('.gp-card[data-id="' + id + '"]');
      if (!card) return null;
      var unit = card.dataset.price !== undefined ? (parseInt(card.dataset.price, 10) || 0) : 0;
      if (card.dataset.price === undefined) {
        var promo = card.querySelector('.pl-promo');
        var mm = promo && promo.textContent.match(/Rp\s?([\d.]+)/);
        unit = mm ? parseInt(mm[1].replace(/\./g, ''), 10) : 0;
      }
      return { id: String(id), title: card.dataset.title || 'Karya', cat: card.dataset.cat || '', img: card.dataset.img || '', unit: unit };
    }).filter(Boolean);
  }
  function cartSave(items) {
    store('folio_shelf', JSON.stringify(items.map(function (i) { return i.id; })));
    var n = $('#shelfN'); if (n) n.textContent = items.length;
  }
  var cartModal = null;
  function cartClose() { if (cartModal) { cartModal.remove(); cartModal = null; if (location.pathname === '/keranjang') window.__setPath('/'); } }
  var cartSel = null;
  function cartRender() {
    var items = cartItems();
    if (!cartSel) cartSel = {};
    items.forEach(function (i) { if (cartSel[i.id] === undefined) cartSel[i.id] = true; });
    var chosen = items.filter(function (i) { return cartSel[i.id]; });
    var total = chosen.reduce(function (a, i) { return a + i.unit; }, 0);
    var allOn = items.length && chosen.length === items.length;
    cartModal.innerHTML =
      '<div class="co-card" role="dialog" aria-modal="true" aria-label="Keranjang Saya">' +
      '<div class="co-head"><button type="button" class="co-back" id="cartClose" aria-label="Kembali">&larr;</button>' +
      '<h3>Keranjang Saya</h3><span></span></div>' +
      (items.length ?
      '<label class="cart-all"><input type="checkbox" id="cartAll"' + (allOn ? ' checked' : '') + '><span>Pilih semua</span><small>' + chosen.length + ' dari ' + items.length + ' barang dipilih</small></label>' +
      items.map(function (it) {
        return '<div class="co-item' + (cartSel[it.id] ? '' : ' cart-off') + '">' +
          '<label class="cart-check" aria-label="Pilih ' + coEsc(it.title) + '"><input type="checkbox" data-sel="' + coEsc(it.id) + '"' + (cartSel[it.id] ? ' checked' : '') + '></label>' +
          '<img src="' + coEsc(it.img) + '" alt="">' +
          '<div class="co-item-info"><b>' + coEsc(it.title) + '</b><small>' + coEsc(it.cat) + '</small>' +
          '<strong>' + (it.unit === 0 ? 'Gratis' : fmtRp(it.unit)) + '</strong></div>' +
          '<button type="button" class="cart-del" data-del="' + coEsc(it.id) + '" aria-label="Hapus ' + coEsc(it.title) + ' dari keranjang">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7"/></svg></button></div>';
      }).join('') +
      '<div class="co-foot"><div><small>Total price</small><strong>' + (total === 0 ? 'Gratis' : fmtRp(total)) + '</strong></div>' +
      '<button type="button" class="co-place" id="cartOrder"' + (chosen.length ? '' : ' disabled') + '>Order Sekarang</button></div>'
      : '<p class="co-status">Keranjangmu masih kosong. Buka sebuah karya lalu masukkan ke keranjang ya.</p>') +
      '</div>';
    $('#cartClose').addEventListener('click', cartClose);
    var all = $('#cartAll');
    if (all) all.addEventListener('change', function () {
      cartItems().forEach(function (i) { cartSel[i.id] = all.checked; });
      cartRender();
    });
    $$('[data-sel]', cartModal).forEach(function (c) {
      c.addEventListener('change', function () { cartSel[c.dataset.sel] = c.checked; cartRender(); });
    });
    $$('.cart-del', cartModal).forEach(function (b) {
      b.addEventListener('click', function () {
        delete cartSel[b.dataset.del];
        cartSave(cartItems().filter(function (i) { return i.id !== b.dataset.del; }));
        toast('Dihapus dari keranjang');
        cartRender();
      });
    });
    var ob = $('#cartOrder');
    if (ob) ob.addEventListener('click', function () {
      var its = cartItems().filter(function (i) { return cartSel[i.id]; }); if (!its.length) return;
      var tot = its.reduce(function (a, i) { return a + i.unit; }, 0);
      cartClose();
      coState = { title: its.map(function (i) { return i.title; }).join(' + '), cat: 'Keranjang',
        img: its[0].img, unit: tot, qty: 1, method: 0, wa: '', email: '',
        workKey: its.map(function (i) { return i.id; }).join(','), cartItems: its };
      coModal = D.createElement('div'); coModal.className = 'co-modal';
      D.body.appendChild(coModal);
      coModal.addEventListener('click', function (e) { if (e.target === coModal) coClose(); });
      coRender();
    });
  }
  window.openCart = function () {
    cartClose();
    window.__setPath('/keranjang');
    cartModal = D.createElement('div'); cartModal.className = 'co-modal';
    D.body.appendChild(cartModal);
    cartModal.addEventListener('click', function (e) { if (e.target === cartModal) cartClose(); });
    cartRender();
  };
  var shelfBtnEl = $('#shelfBtn');
  if (shelfBtnEl) shelfBtnEl.addEventListener('click', function (e) { e.stopPropagation(); closePops(); window.openCart(); });

  window.openCheckout = function (card) {
    var unit = card.dataset.price !== undefined ? (parseInt(card.dataset.price, 10) || 0) : 0;
    if (card.dataset.price === undefined) {
      var promo = card.querySelector('.pl-promo');
      var mm = promo && promo.textContent.match(/Rp\s?([\d.]+)/);
      unit = mm ? parseInt(mm[1].replace(/\./g, ''), 10) : 0;
    }
    coState = { title: card.dataset.title || 'Karya', cat: card.dataset.cat || '',
      img: card.dataset.img || '', unit: unit, qty: 1, method: 0, wa: '', email: '', workKey: card.dataset.id || card.dataset.title || '' };
    coModal = D.createElement('div');
    coModal.className = 'co-modal';
    D.body.appendChild(coModal);
    coModal.addEventListener('click', function (e) { if (e.target === coModal) coClose(); });
    coRender();
  };
})();
