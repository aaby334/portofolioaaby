/* Panel admin portofolioaaby — login Appwrite Auth + CRUD via assets/appwrite.js.
   Tampilan meniru panel lama PHP (hero dashboard, rak karya, dock kapsul).
   Kalau Appwrite belum disambungkan: tampilkan pratinjau read-only dari data/seed.json. */
(function () {
  "use strict";
  var A = window.FolioAppwrite;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var state = { works: [], delivery: [], projects: [], reviews: [], messages: [], orders: [], settings: [], seedMode: false };
  var editingWorkId = null;
  var curCat = "*", curQ = "";
  document.body.classList.add("has-js");

  var ICONS = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4.2l2 2.2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'
  };
  function icon(n) {
    return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + "</svg>";
  }
  function safeUrl(u) {
    try { var x = new URL(String(u || "").trim()); return (x.protocol === "http:" || x.protocol === "https:") ? x.href : ""; }
    catch (e) { return ""; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var toastT = 0;
  function toast(msg, isErr) {
    var t = $("#toast"); if (!t || !msg) return;
    t.textContent = msg; t.classList.toggle("err", !!isErr); t.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove("on"); }, 4000);
  }
  function alertBox(msg, ok) {
    var b = $("#panelAlert"); b.hidden = !msg; b.textContent = msg || "";
    b.className = "alert " + (ok ? "o" : "e");
    if (msg) toast(msg, !ok);
  }
  function imgSrc(image) {
    if (!image) return "";
    if (/^https?:\/\//.test(image)) return image;
    if (image.indexOf("appwrite:") === 0) return A.fileUrl(image.slice(9).split(".")[0]);
    return window.mediaUrl ? window.mediaUrl(image) : image;
  }
  function docId(d) { return d.$id || ("seed-" + d.id); }
  function hex(v, fb) { return /^#[0-9a-fA-F]{6}$/.test(v || "") ? v : fb; }
  function fmtDate(d) {
    var raw = d.$createdAt || d.created || "";
    if (!raw) return "";
    var t = new Date(raw);
    return isNaN(t) ? String(raw) : t.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

  /* ---------- tema (auto/light/dark, sama seperti panel lama) ---------- */
  var themeBtn = $("#themeToggle");
  var modes = ["auto", "light", "dark"];
  var labels = { auto: "Tema: Auto", light: "Tema: Light", dark: "Tema: Dark" };
  function getTheme() { try { return localStorage.getItem("theme") || "auto"; } catch (e) { return "auto"; } }
  function applyTheme(t) {
    if (modes.indexOf(t) < 0) t = "auto";
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("theme", t); } catch (e) {}
    if (themeBtn) themeBtn.title = labels[t];
  }
  applyTheme(getTheme());
  if (themeBtn) themeBtn.addEventListener("click", function () {
    var next = modes[(modes.indexOf(getTheme()) + 1) % modes.length];
    applyTheme(next); toast(labels[next]);
  });

  /* ---------- lihat/sembunyikan kata sandi (login) ---------- */
  var pwInput = $("#l_pass"), pwToggle = $("#pwToggle");
  if (pwInput && pwToggle) {
    var eyeOpen = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
    var eyeOff = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 4.6A10.8 10.8 0 0 1 12 4.5c6.5 0 10 7.5 10 7.5a17.6 17.6 0 0 1-2.9 3.7M6.6 6.9C3.8 8.7 2 12 2 12s3.5 7.5 10 7.5c1.5 0 2.9-.4 4.1-1"/><path d="m3 3 18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    pwToggle.addEventListener("click", function () {
      var show = pwInput.type === "password";
      pwInput.type = show ? "text" : "password";
      pwToggle.innerHTML = show ? eyeOff : eyeOpen;
      pwToggle.setAttribute("aria-pressed", show ? "true" : "false");
      pwToggle.setAttribute("aria-label", show ? "Sembunyikan kata sandi" : "Lihat kata sandi");
      pwToggle.title = show ? "Sembunyikan kata sandi" : "Lihat kata sandi";
      pwInput.focus();
    });
  }

  /* ---------- navigasi dock kapsul ---------- */
  function placePill() {
    var pill = $("#ndPill"), on = $(".nd-item.on");
    if (!pill || !on) return;
    pill.style.setProperty("--px", on.offsetLeft + "px");
    pill.style.setProperty("--pw", on.offsetWidth + "px");
  }
  var SEC_PATH = { works: "karya", projects: "project", reviews: "ulasan", messages: "orderan", settings: "pengaturan" };
  function switchSec(name) {
    try {
      var pth = "/admin/" + (SEC_PATH[name] || name);
      if (location.pathname !== pth) history.pushState(null, "", pth);
    } catch (e) {}
    $$(".adm-sec").forEach(function (s) { s.classList.toggle("on", s.id === "sec-" + name); });
    $$(".adm-tab").forEach(function (b) {
      var on = b.dataset.sec === name;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    requestAnimationFrame(placePill);
  }
  /* Tap/klik dock harus SELALU berpindah tab. Geser lensa hanya bonus:
     pointerup (tap maupun akhir drag) yang memutuskan tab tujuan, lalu
     click susulan ditekan supaya tidak berpindah dua kali / balik lagi. */
  var suppressClickUntil = 0;
  $$(".adm-tab").forEach(function (b) {
    b.addEventListener("click", function () {
      if (Date.now() < suppressClickUntil) return;
      switchSec(b.dataset.sec); window.scrollTo(0, 0);
    });
  });
  $$("[data-goto]").forEach(function (el) {
    el.addEventListener("click", function (ev) {
      ev.preventDefault(); switchSec(el.dataset.goto); window.scrollTo(0, 0);
      if (el.dataset.open) {
        var d = document.getElementById(el.dataset.open);
        if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth" }); }
      }
    });
  });
  window.addEventListener("resize", placePill);
  window.addEventListener("load", placePill);
  requestAnimationFrame(placePill);
  /* geser lensa kaca di dock — sama persis dengan web publik & panel lama */
  (function () {
    var dock = $("#navDock"), track = $("#ndTrack"), pill = $("#ndPill");
    if (!dock || !track || !pill) return;
    var navEls = $$(".nd-item", track);
    var slide = null;
    function itemAt(clientX, clientY) {
      var vertical = window.innerWidth >= 900;
      var best = navEls[0], bestD = Infinity;
      navEls.forEach(function (a) {
        var r = a.getBoundingClientRect();
        var d = vertical && clientY !== undefined
          ? Math.abs(clientY - (r.top + r.height / 2))
          : Math.abs(clientX - (r.left + r.width / 2));
        if (d < bestD) { bestD = d; best = a; }
      });
      return best;
    }
    track.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      slide = { id: e.pointerId, sx: e.clientX, moved: 0, cap: false, target: itemAt(e.clientX, e.clientY) };
    });
    track.addEventListener("pointermove", function (e) {
      if (!slide || e.pointerId !== slide.id) return;
      slide.moved = Math.max(slide.moved, Math.abs(e.clientX - slide.sx));
      if (slide.moved < 6) return;
      if (!slide.cap) { slide.cap = true; try { track.setPointerCapture(e.pointerId); } catch (er) {} }
      dock.classList.add("dragging");
      var tr = track.getBoundingClientRect();
      var over = itemAt(e.clientX, e.clientY);
      slide.target = over;
      navEls.forEach(function (a) { a.classList.toggle("hover-lens", a === over); });
      var pw = over ? over.offsetWidth : 64;
      var pxVal = Math.max(5, Math.min(e.clientX - tr.left - pw / 2, tr.width - pw - 5));
      pill.style.setProperty("--px", pxVal.toFixed(1) + "px");
      pill.style.setProperty("--pw", pw + "px");
    });
    function endSlide(e, commit) {
      if (!slide || e.pointerId !== slide.id) return;
      var s = slide; slide = null;
      dock.classList.remove("dragging");
      navEls.forEach(function (a) { a.classList.remove("hover-lens"); });
      /* Tap (moved kecil) maupun akhir drag sama-sama memilih tab terdekat
         dari titik lepas jari — klik tidak boleh tertelan pointer capture.
         pointercancel (gestur diambil alih browser) tidak memilih apa-apa. */
      var target = commit ? (itemAt(e.clientX, e.clientY) || s.target) : null;
      if (target && target.dataset.sec) {
        suppressClickUntil = Date.now() + 450;
        switchSec(target.dataset.sec); window.scrollTo(0, 0);
      } else {
        placePill();
      }
    }
    track.addEventListener("pointerup", function (e) { endSlide(e, true); });
    track.addEventListener("pointercancel", function (e) { endSlide(e, false); });
  })();
  var lastY = window.pageYOffset || 0;
  window.addEventListener("scroll", function () {
    var dock = $("#navDock"); if (!dock) return;
    var y = window.pageYOffset || 0;
    if (window.innerWidth < 760) { dock.classList.remove("is-hidden"); lastY = y; return; }
    if (y < 40) dock.classList.remove("is-hidden");
    else if (y > lastY + 8) dock.classList.add("is-hidden");
    else if (y < lastY - 6) dock.classList.remove("is-hidden");
    lastY = y;
  }, { passive: true });
  /* Handler dock utama terpasang — fallback inline di admin.html tidak perlu jalan. */
  /* tombol buka/tutup menu kiri */
  (function () {
    var dock = $("#navDock"); if (!dock) return;
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "adm-menu-toggle"; btn.setAttribute("aria-label", "Buka tutup menu");
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m14 6-6 6 6 6"/></svg>';
    dock.appendChild(btn);
    try { if (localStorage.getItem("admMenu") === "tutup") document.body.classList.add("adm-collapsed"); } catch (e) {}
    btn.addEventListener("click", function () {
      var tutup = document.body.classList.toggle("adm-collapsed");
      try { localStorage.setItem("admMenu", tutup ? "tutup" : "buka"); } catch (e) {}
    });
  })();
  window.__admReady = true;

  /* ---------- konfirmasi hapus (dialog, fallback confirm) ---------- */
  var confirmResolve = null;
  function askConfirm(msg) {
    var dlg = $("#confirmDialog");
    if (!dlg || typeof dlg.showModal !== "function") return Promise.resolve(window.confirm(msg));
    $("#confirmMsg").textContent = msg;
    dlg.showModal();
    return new Promise(function (res) { confirmResolve = res; });
  }
  $("#confirmNo").addEventListener("click", function () {
    $("#confirmDialog").close(); if (confirmResolve) confirmResolve(false);
  });
  $("#confirmYes").addEventListener("click", function () {
    $("#confirmDialog").close(); if (confirmResolve) confirmResolve(true);
  });

  /* ---------- render ---------- */
  function pendingCount() {
    return state.reviews.filter(function (r) { return !r.approved; }).length;
  }
  function renderStats() {
    var cats = {};
    state.works.forEach(function (w) { cats[(w.category || "").trim() || "Lainnya"] = 1; });
    var pending = pendingCount();
    $("#dashStats").innerHTML =
      '<div class="dstat"><div class="ds-top"><small>Total karya</small><span class="ds-ic">' + icon("folder") + "</span></div><b>" + state.works.length + "</b></div>" +
      '<div class="dstat"><div class="ds-top"><small>Total album</small><span class="ds-ic">' + icon("book") + "</span></div><b>" + Object.keys(cats).length + "</b></div>" +
      '<button type="button" class="dstat' + (pending ? " has-dot" : "") + '" data-goto-reviews style="text-align:left;cursor:pointer;font:inherit;color:inherit">' +
        '<div class="ds-top"><small>Ulasan menunggu</small><span class="ds-ic">' + icon("star") + "</span></div><b>" + pending + "</b></button>";
    var rb = $("[data-goto-reviews]");
    if (rb) rb.addEventListener("click", function () { switchSec("reviews"); window.scrollTo(0, 0); });
    $("#worksCnt").textContent = state.works.length;
    $("#projectsCnt").textContent = state.projects.length + " project";
    $("#messagesCnt").textContent = state.orders.length + " orderan";
    var pb = $("#pendingBadge");
    pb.hidden = !pending;
    pb.textContent = pending + " menunggu persetujuan";
    var dp = $("#dockPending");
    dp.hidden = !pending; dp.textContent = pending;
    requestAnimationFrame(placePill);
    /* datalist + chips kategori */
    var counts = {};
    state.works.forEach(function (w) {
      var c = (w.category || "").trim() || "Lainnya";
      counts[c] = (counts[c] || 0) + 1;
    });
    $("#catList").innerHTML = Object.keys(counts).map(function (c) {
      return '<option value="' + esc(c) + '">';
    }).join("");
    $("#catChips").innerHTML =
      '<button type="button" class="chip' + (curCat === "*" ? " on" : "") + '" data-f="*">Semua</button>' +
      Object.keys(counts).map(function (c) {
        return '<button type="button" class="chip' + (curCat === c ? " on" : "") + '" data-f="' + esc(c) + '">' +
          esc(c) + " <small>" + counts[c] + "</small></button>";
      }).join("");
    $$("#catChips .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        curCat = b.dataset.f;
        $$("#catChips .chip").forEach(function (x) { x.classList.toggle("on", x === b); });
        filterWorks();
      });
    });
  }
  function filterWorks() {
    var shown = 0;
    $$("#worksGrid .folder-head").forEach(function (h) {
      h.hidden = !(curCat === "*" || h.dataset.cat === curCat);
    });
    $$("#worksGrid .wcard").forEach(function (c) {
      var ok = (curCat === "*" || c.dataset.cat === curCat) &&
               (!curQ || (c.dataset.q || "").indexOf(curQ) >= 0);
      c.hidden = !ok; if (ok) shown++;
    });
    $("#emptyFilter").hidden = shown > 0 || !state.works.length;
  }
  $("#workSearch").addEventListener("input", function () {
    curQ = this.value.trim().toLowerCase(); filterWorks();
  });

  var adminFolder = null;
  function renderWorks() {
    if (!state.works.length) {
      $("#worksGrid").innerHTML = '<div class="card empty-state"><p>Belum ada karya di rak. Unggah karya pertamamu lewat form di atas.</p></div>';
      return;
    }
    if (!adminFolder && !curQ) {
      var cats = {};
      state.works.forEach(function (w) {
        var c = (w.category || "").trim() || "Lainnya";
        (cats[c] = cats[c] || []).push(w);
      });
      $("#worksGrid").innerHTML = Object.keys(cats).sort().map(function (c) {
        var list = cats[c], first = list[0];
        var prices = list.filter(function (w) { return w.price != null; }).map(function (w) { return Math.round(w.price * (100 - (w.discount || 0)) / 100); });
        var range = prices.length ? "Rp" + Math.min.apply(null, prices).toLocaleString("id-ID") + (Math.max.apply(null, prices) !== Math.min.apply(null, prices) ? "\u2013" + Math.max.apply(null, prices).toLocaleString("id-ID") : "") : "harga belum diatur";
        var imgs = list.slice(0, 3).map(function (w, i) {
          return '<div class="gf-poster' + (i === 1 ? " fan-r" : i === 2 ? " fan-l" : "") + '">' +
            (w.image ? '<img src="' + esc(imgSrc(w.image)) + '" alt="" loading="lazy">' : "") + '</div>';
        }).join("");
        return '<article class="admin-folder" data-open-folder="' + esc(c) + '" tabindex="0" role="button" aria-label="Buka folder ' + esc(c) + '">' +
          '<div class="gf-folder"><div class="gf-back"><span class="gf-tab">' + String(Object.keys(cats).sort().indexOf(c) + 1).padStart(2, "0") + '</span></div>' +
          '<div class="gf-stack">' + imgs + '</div>' +
          '<div class="gf-front"><div class="gf-label"><strong class="gf-title">' + esc(c) + '</strong>' +
          '<small class="gf-count">' + list.length + ' desain</small>' +
          '<span class="gf-price-row"><b>' + range + '</b>' +
          '<button type="button" class="gf-edit-price" data-edit-folder-price="' + esc(c) + '" title="Edit harga folder" aria-label="Edit harga folder ' + esc(c) + '">\u270e</button></span>' +
          '</div></div></div></article>';
      }).join("");
      return;
    }
    var sorted = state.works.filter(function (w) {
      return !adminFolder || ((w.category || "").trim() || "Lainnya") === adminFolder;
    }).slice().sort(function (a, b) {
      var ca = (a.category || "").trim() || "Lainnya", cb = (b.category || "").trim() || "Lainnya";
      return ca < cb ? -1 : ca > cb ? 1 : (a.sort || 0) - (b.sort || 0);
    });
    var lastCat = null;
    $("#worksGrid").innerHTML = sorted.map(function (w) {
      var cat = (w.category || "").trim() || "Lainnya";
      var cc = hex(w.cover_color, "#e9e5db"), sc = hex(w.spine_color, "#cfc9bb");
      var head = "";
      if (cat !== lastCat) {
        lastCat = cat;
        var inCat = state.works.filter(function (x) { return ((x.category || "").trim() || "Lainnya") === cat; });
        head = '<div class="folder-head" data-cat="' + esc(cat) + '"><button type="button" class="btn sm ghost" data-close-folder="1">\u2190 Semua folder</button><b>' + esc(cat) + ' <small>(' + inCat.length + ' karya)</small></b>' +
          '<label>Harga folder (Rp)<input type="number" min="0" step="1000" class="fp-price" value="' + (w.price == null ? "" : w.price) + '"></label>' +
          '<label>Diskon %<input type="number" min="0" max="99" class="fp-disc" value="' + (w.discount || 0) + '"></label>' +
          '<button type="button" class="btn sm" data-folder-price="' + esc(cat) + '">Terapkan ke semua karya folder ini</button></div>';
      }
      return head + '<article class="card wcard" data-cat="' + esc(cat) + '" data-q="' +
        esc((w.title + " " + cat + " " + (w.description || "")).toLowerCase()) + '">' +
        '<div class="wbook" style="--cc:' + cc + ";--sc:" + sc + '">' +
          (w.image ? '<img src="' + esc(imgSrc(w.image)) + '" alt="' + esc(w.title) + '" loading="lazy" decoding="async">' : "") +
          '<span class="wsort" title="Urutan">#' + esc(w.sort == null ? 0 : w.sort) + "</span></div>" +
        '<div class="winfo"><b>' + esc(w.title) + "</b><small>" + esc(cat) +
          (w.price === 0 ? " · Gratis" : w.price ? " · Rp" + Number(w.price).toLocaleString("id-ID") + (w.discount ? " diskon " + w.discount + "% jadi Rp" + Math.round(w.price * (100 - w.discount) / 100).toLocaleString("id-ID") : "") : " · harga belum diatur") + "</small></div>" +
        (state.seedMode ? "" :
          '<div class="wacts">' +
            '<button type="button" class="icon-b" data-sort-work="' + esc(docId(w)) + '" data-delta="-1" title="Geser lebih awal (urutan -1)" aria-label="Urutan minus">−</button>' +
            '<button type="button" class="icon-b" data-sort-work="' + esc(docId(w)) + '" data-delta="1" title="Geser lebih akhir (urutan +1)" aria-label="Urutan plus">+</button>' +
            '<button type="button" class="btn sm ghost js-edit" data-edit-work="' + esc(docId(w)) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>Edit</button>' +
            '<button type="button" class="btn sm d" data-del-work="' + esc(docId(w)) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>Hapus</button>' +
          "</div>") +
        "</article>";
    }).join("");
    filterWorks();
  }

  function renderProjects() {
    if (!state.projects.length) {
      $("#projectsGrid").innerHTML = '<div class="card empty-state"><p>Belum ada project. Tambahkan tautan pertama di atas.</p></div>';
      return;
    }
    $("#projectsGrid").innerHTML = state.projects.map(function (p) {
      var id = esc(docId(p));
      return '<details class="card pj-admin"><summary>' +
        (p.image ? '<img class="pj-thumb" src="' + esc(imgSrc(p.image)) + '" alt="" loading="lazy">' : "") +
        '<span class="pj-sum"><b>' + esc(p.title) + "</b><small>" + esc(p.url) + "</small></span>" +
        (p.visible ? "" : '<span class="badge wait">Disembunyikan</span>') +
        "</summary>" +
        (state.seedMode ? "" :
          '<form class="pj-edit" data-project-form="' + id + '">' +
            '<div class="row2">' +
              '<label class="fld"><span>Judul</span><input name="title" value="' + esc(p.title) + '" required maxlength="150"></label>' +
              '<label class="fld"><span>Tautan</span><input name="url" value="' + esc(p.url) + '" required maxlength="500"></label>' +
            "</div>" +
            '<label class="fld"><span>Deskripsi</span><textarea name="description" rows="3" maxlength="5000">' + esc(p.description || "") + "</textarea></label>" +
            '<div class="row2">' +
              '<label class="fld"><span>Urutan</span><input name="sort" type="number" value="' + esc(p.sort == null ? 0 : p.sort) + '"></label>' +
              '<label class="fld"><span>Ganti gambar manual</span><input type="file" name="imageFile" accept="image/jpeg,image/png,image/webp,image/gif"></label>' +
            "</div>" +
            '<label class="chk"><input type="checkbox" name="visible"' + (p.visible ? " checked" : "") + "> Tampil di situs</label>" +
            '<div class="rc-acts pj-acts">' +
              '<button class="btn sm primary" type="submit">Simpan</button>' +
              '<a class="btn sm ghost" href="' + esc(safeUrl(p.url) || "#") + '" target="_blank" rel="noopener">Buka tautan</a>' +
              '<button type="button" class="btn sm d" data-del-project="' + id + '">Hapus</button>' +
              '<span class="upload-msg" data-project-msg></span>' +
            "</div></form>") +
        "</details>";
    }).join("");
    $$("[data-project-form]").forEach(function (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var fd = new FormData(form);
        var data = {
          title: fd.get("title"), url: fd.get("url"), description: fd.get("description"),
          sort: parseInt(fd.get("sort"), 10) || 0,
          visible: !!form.querySelector("[name=visible]").checked
        };
        if (!safeUrl(data.url)) { toast("Tautan project harus http/https.", true); return; }
        data.url = safeUrl(data.url);
        var msg = form.querySelector("[data-project-msg]"); msg.textContent = "Menyimpan…";
        maybeUpload(form.querySelector("[name=imageFile]")).then(function (img) {
          if (img) data.image = img;
          return A.update("projects", form.dataset.projectForm, data);
        }).then(function () { toast("Project tersimpan."); return loadAppwrite(); })
          .catch(function (e) { msg.textContent = "Gagal: " + e.message; });
      });
    });
  }

  function renderReviews() {
    if (!state.reviews.length) {
      $("#reviewsGrid").innerHTML = '<div class="card empty-state"><p>Belum ada ulasan masuk.</p></div>';
      return;
    }
    $("#reviewsGrid").innerHTML = state.reviews.map(function (r) {
      var rating = Math.max(0, Math.min(5, r.rating || 5));
      return '<article class="card rcard' + (r.approved ? "" : " is-wait") + '">' +
        '<div class="rc-top"><div><b>' + esc(r.name) + '</b> ' +
          '<span class="stars" aria-label="' + rating + ' dari 5">' + "★".repeat(rating) + "☆".repeat(5 - rating) + "</span></div>" +
          '<div class="rc-meta"><span class="badge ' + (r.approved ? "ok" : "wait") + '">' +
            (r.approved ? "Tampil" : "Menunggu") + "</span>" +
            (fmtDate(r) ? "<small>" + esc(fmtDate(r)) + "</small>" : "") + "</div></div>" +
        '<p class="rc-msg">' + esc(r.message).replace(/\n/g, "<br>") + "</p>" +
        (state.seedMode ? "" :
          '<div class="rc-acts">' +
            '<button type="button" class="btn sm ' + (r.approved ? "ghost" : "primary") + '" data-toggle-review="' + esc(docId(r)) + '">' +
              (r.approved ? "Sembunyikan" : "Setujui") + "</button>" +
            '<button type="button" class="btn sm d" data-del-review="' + esc(docId(r)) + '">Hapus</button>' +
          "</div>") +
        "</article>";
    }).join("");
  }

  function renderMessages() {
    var grid = $("#messagesGrid"); if (!grid) return;
    var paid = state.orders.filter(function (o) { return o.status === "paid"; });
    var pending = state.orders.filter(function (o) { return o.status === "pending"; });
    var revenue = paid.reduce(function (a, o) { return a + (Number(o.amount_total) || 0); }, 0);
    function rp(n) { return "Rp" + Number(n || 0).toLocaleString("id-ID"); }
    var head = '<div class="dash ord-dash">' +
      '<div class="dstat"><small>Total orderan</small><b>' + state.orders.length + '</b></div>' +
      '<div class="dstat"><small>Lunas</small><b>' + paid.length + '</b></div>' +
      '<div class="dstat"><small>Pendapatan lunas</small><b>' + rp(revenue) + '</b></div></div>';
    if (!state.orders.length) {
      grid.innerHTML = head + '<div class="card empty-state"><p>Belum ada orderan masuk.</p></div>';
      return;
    }
    grid.innerHTML = head + state.orders.map(function (o) {
      var st = o.status === "paid" ? ["Lunas", "ok"] : o.status === "cancelled" ? ["Dibatalkan", ""] :
        o.status === "expired" ? ["Kedaluwarsa", ""] : ["Menunggu", "wait"];
      var wa = String(o.buyer_wa || "").replace(/[^0-9]/g, "");
      return '<article class="card rcard">' +
        '<div class="rc-top"><div><b>' + esc(o.note || "Orderan") + '</b></div>' +
        '<div class="rc-meta"><span class="badge ' + st[1] + '">' + st[0] + '</span>' +
        (fmtDate(o) ? "<small>" + esc(fmtDate(o)) + "</small>" : "") + "</div></div>" +
        '<p class="rc-msg"><b>' + (Number(o.amount_total) === 0 ? "Gratis" : rp(o.amount_total)) + '</b>' +
        (o.unique_code ? ' <small>(kode unik ' + esc(o.unique_code) + ')</small>' : '') + '</p>' +
        '<p class="mc-email">' +
        (o.buyer_email ? 'Email: <a href="mailto:' + esc(o.buyer_email) + '">' + esc(o.buyer_email) + '</a>' : 'Email: -') +
        '<br>No HP/WA: ' + (wa ? '<a href="https://wa.me/' + wa + '" target="_blank" rel="noopener">' + esc(o.buyer_wa) + '</a>' : '-') +
        '</p><div class="rc-acts"><button type="button" class="btn sm d" data-del-order="' + esc(docId(o)) + '">Hapus orderan</button></div></article>';
    }).join("");
  }

  /* ---------- pengaturan: grup accordion seperti panel lama ---------- */
  var SETTING_GROUPS = [
    ["Identitas & Logo", [
      ["logo_image", "Unggah logo baru", "upload"],
      ["logo_text", "Huruf logo (jika tanpa gambar)"], ["site_name", "Nama situs / studio"],
      ["owner", "Nama Anda"], ["tagline", "Tagline", "area"]]],
    ["Hero & Teks Beranda", [
      ["hero_l1", "Headline baris 1 bagian 1 (mis. Porto)"],
      ["hero_l2", "Headline baris 1 bagian 2 (mis. Folio menjadi Portofolio)"],
      ["tag_a", "Headline baris 2 bagian 1 (mis. Graphic)"],
      ["tag_b", "Headline baris 2 bagian 2 (mis. Designer)"],
      ["panel_tag", "Tag kecil di atas headline (mis. #Portfolio)"],
      ["location", "Lokasi (mis. Indonesia)"],
      ["album_title", "Judul bagian Album (mis. Hasil desain.)"],
      ["about_title", "Judul bagian Tentang (mis. Halo Semuanya!)"],
      ["project_intro", "Teks pengantar halaman Project", "area"],
      ["order_status", "Badge status order di hero (mis. Open order; isi - untuk menyembunyikan)"],
      ["price_list", "Harga NORMAL jasa (tampil di folder karya; promo dihitung otomatis), satu jasa per baris: Nama | Harga normal | Estimasi | Catatan (mis. Poster Film | Rp35.000-100.000 | 1-5 hari | Basic/Standard/Premium)", "area"],
      ["promo_text", "Teks promo di atas Album Karya (mis. Promo Spesial 2027; isi - untuk mematikan promo)"],
      ["promo_end", "Promo berakhir (format 2027-01-31T23:59:59+07:00); lewat tanggal ini countdown hilang & harga otomatis kembali normal"],
      ["promo_design_percent", "Diskon promo desain % (mis. 40)"],
      ["promo_web_percent", "Diskon promo website % (mis. 30)"],
      ["eta_text", "Teks estimasi pengerjaan di teks berjalan (mis. Estimasi pengerjaan 1-3 hari)"],
      ["role_words", "Kata peran / role (pisahkan koma)"]]],
    ["Tentang & Skill (Logo + Persentase)", [
      ["about", "Tentang saya", "area"],
      ["skills", "Skill & persentase (pisahkan koma, mis. Photoshop:95, Illustrator:90)"]]],
    ["Kontak & Media Sosial", [
      ["email", "Email"], ["whatsapp", "WhatsApp (format 628xxx)"],
      ["instagram", "Username Instagram (tanpa @)"], ["tiktok", "Username TikTok (tanpa @)"],
      ["telegram", "Username Telegram (tanpa @)"]]],
    ["Musik Latar (File Audio)", [
      ["music_url", "Unggah file audio (MP3, WAV, OGG, M4A, AAC, FLAC, WEBM · maks 15 MB)", "upload"],
      ["music_title", "Judul lagu di pemutar"]], "audioSection"],
    ["ID Card, Foto Profil & Banner Contact", [
      ["owner_photo", "Foto profil kartu & Contact (JPG/PNG/WEBP, maks 4 MB)", "upload"],
      ["contact_banner", "Banner Live Foto halaman Contact (JPG, PNG, WEBP, GIF, MP4, WEBM · maks 10 MB)", "upload"],
      ["id_handle", "Handle di kartu (tanpa @)"],
      ["id_role", "Jabatan di kartu & Contact (mis. Graphic Designer)"],
      ["id_status", "Status (ticker & strip kartu, mis. SIAP MENERIMA PROYEK)"]]],
    ["Tampilan Folio Room", [
      ["accent", "Warna aksen (ikut mengubah warna folder karya)", "accent"],
      ["layout_default", "Tata letak bawaan beranda", "layout"],
      ["orbit_speed", "Kecepatan orbit (0 = diam, 1 = normal, maks 5)"]]],
    ["Donasi / Traktir Kopi", [
      ["donate_qris", "Gambar QRIS (JPG/PNG/WEBP, maks 4 MB)", "upload"],
      ["donate_title", "Judul tombol donasi (mis. Traktir kopi)"],
      ["donate_subtitle", "Keterangan singkat tombol donasi"],
      ["donate_methods", "Metode pembayaran donasi (tampil di modal QRIS donasi)", "methods"]], "donateSection"],
    ["Metode Pembayaran Pesanan", [
      ["order_methods", "Metode pembayaran pesanan (tampil di checkout karya, selain QRIS otomatis)", "methods"]], "orderSection"]
  ];
  /* grup upload pengaturan seperti panel lama PHP: file naik ke bucket
     Appwrite, settings menyimpan "appwrite:<fileId>" (banner + ekstensi
     agar ketahuan foto/video). */
  var UPLOAD_FIELDS = {
    logo_image: { accept: "image/jpeg,image/png,image/webp,image/gif", maxMB: 2, kind: "logo",
      remove: "Hapus logo gambar (kembali ke huruf logo)" },
    music_url: { accept: "audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm", maxMB: 15, kind: "audio",
      remove: "Hapus musik latar (nonaktifkan pemutar musik)" },
    owner_photo: { accept: "image/jpeg,image/png,image/webp", maxMB: 4, kind: "photo" },
    contact_banner: { accept: "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm", maxMB: 10, kind: "banner",
      remove: "Hapus banner Contact" },
    donate_qris: { accept: "image/jpeg,image/png,image/webp", maxMB: 4, kind: "photo",
      remove: "Hapus gambar QRIS" }
  };
  var SETTING_FIELDS = [];
  SETTING_GROUPS.forEach(function (g) { g[1].forEach(function (f) {
    if (f[2] !== "upload" && f[2] !== "methods") SETTING_FIELDS.push(f[0]);
  }); });

  function settingsMap() {
    var m = {};
    if (Array.isArray(state.settings)) state.settings.forEach(function (s) { m[s.k] = s; });
    else Object.keys(state.settings || {}).forEach(function (k) { m[k] = { k: k, v: state.settings[k] }; });
    return m;
  }
  function renderSettings() {
    var m = settingsMap();
    function val(k) { return m[k] ? m[k].v : ""; }
    $("#settingsFields").innerHTML = SETTING_GROUPS.map(function (g, gi) {
      var fields = g[1].map(function (f) {
        var k = f[0], label = f[1], kind = f[2], v = val(k);
        if (kind === "upload") {
          var up = UPLOAD_FIELDS[k], src = imgSrc(v), prev = "";
          if (up.kind === "logo") {
            prev = '<div class="logoprev"><span class="lg' + (src ? " has-img" : "") + '">' +
              (src ? '<img src="' + esc(src) + '" alt="">' : esc((val("logo_text") || val("site_name") || "A").charAt(0).toUpperCase())) +
              "</span><span><b>" + (src ? "Logo gambar aktif" : "Memakai huruf logo") +
              "</b><small>Disarankan persegi atau PNG transparan, maks 2 MB.</small></span></div>";
          } else if (up.kind === "audio") {
            prev = src
              ? '<div class="audioprev"><div class="ap-head"><span><b>Audio aktif</b>' +
                "<small>Unggah file baru untuk mengganti</small></span></div>" +
                '<audio controls preload="metadata" src="' + esc(src) + '"></audio></div>'
              : '<div class="audioprev"><div class="ap-head"><span><b>Belum ada musik latar</b>' +
                "<small>Unggah file audio agar pemutar musik tampil di situs</small></span></div></div>";
          } else if (up.kind === "banner") {
            var isVid = /\.(mp4|webm)$/i.test(v || "");
            prev = src
              ? '<div class="bannerprev"><div class="bp-media">' +
                (isVid
                  ? '<video src="' + esc(src) + '" autoplay loop muted playsinline></video>'
                  : '<img src="' + esc(src) + '" alt="Banner Contact">') +
                "</div></div>"
              : "";
          } else {
            prev = src
              ? '<div class="photoprev" style="margin-bottom:14px"><img src="' + esc(src) + '" alt=""></div>'
              : "";
          }
          return prev +
            '<label class="fld"><span>' + esc(label) + "</span>" +
            '<input type="file" name="up_' + esc(k) + '" accept="' + up.accept + '"></label>' +
            (src && up.remove
              ? '<label class="chk"><input type="checkbox" name="rm_' + esc(k) + '" value="1"> ' + esc(up.remove) + "</label>"
              : "");
        }
        if (kind === "accent") {
          var acc = hex(v, "#ff2a2d");
          return '<div class="fld"><span>' + esc(label) + '</span><div class="accent-pick">' +
            '<input type="color" id="accColor" value="' + acc + '" aria-label="Pilih warna aksen">' +
            '<input type="text" id="accHex" name="accent" value="' + esc(v || acc) + '" pattern="^#[0-9a-fA-F]{6}$" maxlength="7" aria-label="Kode hex warna aksen">' +
            "</div></div>";
        }
        if (kind === "layout") {
          return '<label class="fld"><span>' + esc(label) + '</span><select name="layout_default">' +
            '<option value="orbit"' + (v !== "grid" ? " selected" : "") + ">Orbit 3D (bawaan)</option>" +
            '<option value="grid"' + (v === "grid" ? " selected" : "") + ">Grid</option></select></label>";
        }
        if (kind === "methods") {
          var methods = [];
          try { methods = JSON.parse(v || "[]"); } catch (e) { methods = []; }
          if (!Array.isArray(methods)) methods = [];
          var rows = methods.map(function (dm) {
            return '<div class="method-row">' +
              '<input class="dm-name" placeholder="Nama (mis. DANA)" value="' + esc(dm.name || "") + '">' +
              '<input class="dm-value" placeholder="Nomor / link" value="' + esc(dm.value || "") + '">' +
              '<input class="dm-note" placeholder="Catatan (mis. nama pemilik)" value="' + esc(dm.note || "") + '">' +
              '<button type="button" class="btn sm danger" data-del-method>Hapus</button></div>';
          }).join("");
          return '<div class="fld"><span>' + esc(label) + '</span><div class="method-rows" data-methods-key="' + esc(k) + '">' + rows + "</div>" +
            '<button type="button" class="btn sm add-method" data-methods-key="' + esc(k) + '">+ Tambah metode pembayaran</button></div>';
        }
        var long = kind === "area" || String(v).length > 80;
        return '<label class="fld"><span>' + esc(label) + "</span>" +
          (long
            ? '<textarea name="' + esc(k) + '" rows="4">' + esc(v) + "</textarea>"
            : '<input name="' + esc(k) + '" value="' + esc(v) + '">') + "</label>";
      }).join("");
      return '<details class="card sect"' + (gi === 0 ? " open" : "") + (g[2] ? ' id="' + g[2] + '"' : "") + ">" +
        "<summary><span>" + ("0" + (gi + 1)).slice(-2) + "</span><b>" + esc(g[0]) + "</b></summary>" +
        '<div class="sect-body">' + fields + "</div></details>";
    }).join("");
    var accColor = $("#accColor"), accHex = $("#accHex");
    if (accColor && accHex) {
      accColor.addEventListener("input", function () {
        accHex.value = accColor.value;
        document.documentElement.style.setProperty("--accent", accColor.value);
      });
      accHex.addEventListener("input", function () {
        if (/^#[0-9a-fA-F]{6}$/.test(accHex.value)) {
          accColor.value = accHex.value;
          document.documentElement.style.setProperty("--accent", accHex.value);
        }
      });
    }
    /* identitas + aksen mengikuti pengaturan, seperti panel lama */
    var site = val("site_name"), owner = val("owner"), logoTxt = (val("logo_text") || "").trim();
    if (site) { $("#brandName").textContent = site; document.title = "Admin — " + site; }
    $("#brandLogo").textContent = logoTxt || (site ? site.charAt(0).toUpperCase() : "A");
    if (owner) $("#heroOwner").textContent = owner;
    var acc = hex(val("accent"), "");
    if (acc) document.documentElement.style.setProperty("--accent", acc);
  }
  $("#settingsFields").addEventListener("click", function (ev) {
    if (ev.target.classList.contains("add-method")) {
      var wrap = document.querySelector('.method-rows[data-methods-key="' + ev.target.dataset.methodsKey + '"]');
      var div = document.createElement("div");
      div.className = "method-row";
      div.innerHTML = '<input class="dm-name" placeholder="Nama (mis. DANA)">' +
        '<input class="dm-value" placeholder="Nomor / link">' +
        '<input class="dm-note" placeholder="Catatan (mis. nama pemilik)">' +
        '<button type="button" class="btn sm danger" data-del-method>Hapus</button>';
      wrap.appendChild(div);
      div.querySelector(".dm-name").focus();
    } else if (ev.target.hasAttribute("data-del-method")) {
      ev.target.closest(".method-row").remove();
    }
  });
  $("#accOpenAll").addEventListener("click", function () {
    $$("#settingsForm details").forEach(function (d) { d.open = true; });
  });
  $("#accCloseAll").addEventListener("click", function () {
    $$("#settingsForm details").forEach(function (d) { d.open = false; });
  });

  function renderAll() {
    [renderStats, renderWorks, renderProjects, renderReviews, renderMessages, renderSettings]
      .forEach(function (fn) { try { fn(); } catch (e) { /* panel lain tetap tampil */ } });
  }

  /* ---------- data ---------- */
  function loadSeed() {
    return fetch("data/seed.json").then(function (r) { return r.json(); }).then(function (seed) {
      state.seedMode = true;
      state.works = seed.works; state.projects = seed.projects;
      state.reviews = seed.reviews; state.messages = seed.messages;
      state.settings = seed.settings;
      renderAll();
    });
  }
  function loadAppwrite() {
    var q = ['orderAsc("sort")', "limit(200)"];
    /* per koleksi: satu gagal tidak boleh mengosongkan semua panel */
    function safe(p) { return p.then(function (r) { return r; }, function () { return null; }); }
    return Promise.all([
      safe(A.list("works", q)), safe(A.list("projects", q)),
      safe(A.list("reviews", ["limit(200)"])), safe(A.list("qrisOrders", ["limit(200)"])),
      safe(A.list("reviewsInbox", ["limit(200)"])),
      safe(A.list("settings", ["limit(200)"])), safe(A.list("workDelivery", ["limit(200)"]))
    ]).then(function (r) {
      var names = ["Karya", "Project", "Ulasan", "Pesan", "Ulasan masuk", "Pengaturan"];
      var failed = names.filter(function (n, i) { return r[i] === null; });
      state.seedMode = false;
      state.works = r[0] || []; state.projects = r[1] || []; state.reviews = r[2] || [];
      state.orders = (r[3] || []).slice().sort(function(a,b){return String(b.$createdAt||"").localeCompare(String(a.$createdAt||""));}); state.settings = r[5] || [];
      state.delivery = r[6] || [];
      (r[4] || []).forEach(function (x) { x._inbox = true; x.approved = false; });
      state.reviews = (r[4] || []).concat(state.reviews);
      renderAll();
      if (failed.length) {
        alertBox("Sebagian data gagal dimuat (" + failed.join(", ") +
          "). Panel tetap bisa dibuka; coba muat ulang halaman.");
      }
    });
  }
  function showPanel() {
    /* Stage login hilang sepenuhnya (CSS [hidden] menang atas display:grid),
       langsung masuk tab Karya dari paling atas — bukan scroll ke bawah. */
    $("#loginStage").hidden = true; $("#panel").hidden = false;
    document.body.className = "is-admin has-js";
    var _m = location.pathname.match(/^\/admin\/(karya|project|ulasan|orderan|pengaturan)/);
    var _rev = { karya: "works", project: "projects", ulasan: "reviews", orderan: "messages", pengaturan: "settings" };
    switchSec(_m ? _rev[_m[1]] : "works");
    window.scrollTo(0, 0);
    requestAnimationFrame(placePill);
    setTimeout(placePill, 350);
  }

  /* ---------- auth ---------- */
  if (!A.ready()) {
    $("#setupNote").hidden = false;
    $("#loginForm").querySelector("button[type=submit]").disabled = true;
    loadSeed().then(showPanel).catch(function () { /* seed tidak terbaca */ });
  } else {
    A.me().then(function () { return loadAppwrite(); }).then(showPanel)
      .catch(function () { /* belum login */ });
  }
  $("#loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var fd = new FormData(ev.target);
    var btn = ev.target.querySelector("button[type=submit]"); btn.disabled = true;
    A.login(fd.get("email"), fd.get("password"))
      .then(loadAppwrite).then(showPanel)
      .catch(function (err) {
        var b = $("#loginAlert"); b.hidden = false;
        b.textContent = "Gagal masuk: " + err.message;
      })
      .then(function () { btn.disabled = false; });
  });
  $("#logoutBtn").addEventListener("click", function () {
    if (state.seedMode) { location.reload(); return; }
    A.logout().then(function () { location.reload(); });
  });

  /* ---------- CRUD ---------- */
  function maybeUpload(fileInput) {
    var f = fileInput && fileInput.files && fileInput.files[0];
    if (!f) return Promise.resolve(null);
    return A.upload(f).then(function (res) { return "appwrite:" + res.$id; });
  }
  function formData(form, fields) {
    var fd = new FormData(form), data = {};
    fields.forEach(function (f) {
      var v = fd.get(f);
      if (f === "sort") v = parseInt(v, 10) || 0;
      if (f === "price") v = v === "" || v == null ? null : Math.max(0, parseInt(v, 10) || 0);
      if (f === "discount") v = v === "" || v == null ? null : Math.min(99, Math.max(0, parseInt(v, 10) || 0));
      if (f === "visible") v = !!form.querySelector("[name=visible]").checked;
      data[f] = v;
    });
    return data;
  }
  function bindAdd(formId, col, fields, msgId, onDone) {
    var form = $(formId);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (state.seedMode) { toast("Mode pratinjau — sambungkan Appwrite dulu.", true); return; }
      var data = formData(form, fields);
      if (col === "projects") {
        if (!safeUrl(data.url)) { toast("Tautan project harus http/https.", true); return; }
        data.url = safeUrl(data.url);
      }
      var msg = $(msgId); msg.textContent = "Menyimpan…";
      maybeUpload(form.querySelector("[name=imageFile]")).then(function (img) {
        if (img) data.image = img;
        return A.create(col, data);
      }).then(function () {
        msg.textContent = ""; form.reset(); toast("Tersimpan.");
        if (onDone) onDone();
        return loadAppwrite();
      }).catch(function (err) { msg.textContent = "Gagal: " + err.message; });
    });
  }
  bindAdd("#workForm", "works",
    ["title", "category", "description", "sort", "price", "discount", "cover_color", "spine_color", "paper_color"],
    "#workMsg", resetWorkPreview);
  bindAdd("#projectForm", "projects",
    ["title", "url", "description", "sort", "visible"], "#projectMsg");

  /* dialog edit karya */
  var editDlg = $("#editDialog");
  function openEditWork(w) {
    editingWorkId = docId(w);
    $("#e_title").value = w.title || "";
    $("#e_cat").value = w.category || "";
    $("#e_desc").value = w.description || "";
    $("#e_sort").value = w.sort == null ? 0 : w.sort;
    $("#e_price").value = w.price == null ? "" : w.price;
    $("#e_discount").value = w.discount == null ? "" : w.discount;
    var dk = String(w.legacy_id != null ? w.legacy_id : w.title);
    var drow = (state.delivery || []).filter(function (x) { return x.work_key === dk; })[0];
    $("#e_delivery").value = drow ? drow.link : "";
    $("#e_cc").value = hex(w.cover_color, "#e9e5db");
    $("#e_sc").value = hex(w.spine_color, "#cfc9bb");
    $("#e_pc").value = hex(w.paper_color, "#fbf8f1");
    $("#e_img").value = "";
    $("#e_imgprev").src = imgSrc(w.image);
    $("#editMsg").textContent = "";
    if (typeof editDlg.showModal === "function") editDlg.showModal();
  }
  $("#editClose").addEventListener("click", function () { editDlg.close(); });
  $("#editCancel").addEventListener("click", function () { editDlg.close(); });
  $("#e_img").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (f) $("#e_imgprev").src = URL.createObjectURL(f);
  });
  $("#editWorkForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (state.seedMode || !editingWorkId) return;
    var form = ev.target;
    var data = formData(form, ["title", "category", "description", "sort", "price", "discount", "cover_color", "spine_color", "paper_color"]);
    var msg = $("#editMsg"); msg.textContent = "Menyimpan…";
    maybeUpload(form.querySelector("[name=imageFile]")).then(function (img) {
      if (img) data.image = img;
      var dlink = String(form.querySelector("[name=delivery_link]").value || "").trim();
      return A.update("works", editingWorkId, data).then(function () {
        var w = state.works.filter(function (x) { return docId(x) === editingWorkId; })[0] || {};
        var dk = String(w.legacy_id != null ? w.legacy_id : (data.title || w.title || ""));
        var drow = (state.delivery || []).filter(function (x) { return x.work_key === dk; })[0];
        if (dlink && drow) return A.update("workDelivery", docId(drow), { link: dlink });
        if (dlink) return A.create("workDelivery", { work_key: dk, link: dlink });
        if (!dlink && drow) return A.remove("workDelivery", docId(drow));
      });
    }).then(function () {
      msg.textContent = ""; editDlg.close(); toast("Karya tersimpan.");
      return loadAppwrite();
    }).catch(function (err) { msg.textContent = "Gagal: " + err.message; });
  });

  document.addEventListener("click", function (ev) {
    var ef = ev.target.closest("[data-edit-folder-price]");
    if (ef) { adminFolder = ef.dataset.editFolderPrice; renderWorks();
      setTimeout(function () { var i = document.querySelector(".folder-head .fp-price"); if (i) { i.focus(); i.select(); } }, 50);
      return; }
    var of = ev.target.closest("[data-open-folder]");
    if (of) { adminFolder = of.dataset.openFolder; renderWorks(); return; }
    var b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.closeFolder) { adminFolder = null; renderWorks(); return; }
    if (state.seedMode) return;
    function find(list, id) { return list.filter(function (x) { return docId(x) === id; })[0]; }
    function del(col, id, label) {
      askConfirm("Hapus " + label + " ini? Tindakan ini tidak dapat dibatalkan.").then(function (ok) {
        if (!ok) return;
        A.remove(col, id).then(loadAppwrite).then(function () { toast("Terhapus."); })
          .catch(function (e) { alertBox("Gagal hapus: " + e.message); });
      });
    }
    if (b.dataset.folderPrice) {
      var headEl = b.closest(".folder-head");
      var fp = Math.max(0, parseInt(headEl.querySelector(".fp-price").value, 10) || 0);
      var fd = Math.min(99, Math.max(0, parseInt(headEl.querySelector(".fp-disc").value, 10) || 0));
      var targets = state.works.filter(function (x) { return ((x.category || "").trim() || "Lainnya") === b.dataset.folderPrice; });
      b.disabled = true; b.textContent = "Menerapkan...";
      Promise.all(targets.map(function (x) { return A.update("works", docId(x), { price: fp, discount: fd }); }))
        .then(loadAppwrite).then(function () { toast("Harga folder " + b.dataset.folderPrice + " diterapkan ke " + targets.length + " karya."); })
        .catch(function (e) { alertBox("Gagal: " + e.message); });
    } else if (b.dataset.editWork) {
      var w = find(state.works, b.dataset.editWork);
      if (w) openEditWork(w);
    } else if (b.dataset.delWork) {
      var dw = find(state.works, b.dataset.delWork);
      del("works", b.dataset.delWork, "karya “" + (dw ? dw.title : "") + "”");
    } else if (b.dataset.sortWork) {
      var sw = find(state.works, b.dataset.sortWork);
      if (sw) A.update("works", b.dataset.sortWork,
        { sort: (parseInt(sw.sort, 10) || 0) + parseInt(b.dataset.delta, 10) })
        .then(loadAppwrite).catch(function (e) { alertBox("Gagal: " + e.message); });
    } else if (b.dataset.delProject) {
      var dp = find(state.projects, b.dataset.delProject);
      del("projects", b.dataset.delProject, "project “" + (dp ? dp.title : "") + "”");
    } else if (b.dataset.toggleReview) {
      var r = find(state.reviews, b.dataset.toggleReview);
      (r && r._inbox
        ? A.create("reviews", { name: r.name, rating: r.rating, message: r.message, approved: true })
            .then(function () { return A.remove("reviewsInbox", b.dataset.toggleReview); })
        : A.update("reviews", b.dataset.toggleReview, { approved: !r.approved }))
        .then(loadAppwrite).then(function () { toast(r.approved ? "Ulasan disembunyikan." : "Ulasan disetujui."); })
        .catch(function (e) { alertBox("Gagal: " + e.message); });
    } else if (b.dataset.delReview) {
      var dr = find(state.reviews, b.dataset.delReview);
      del(dr && dr._inbox ? "reviewsInbox" : "reviews", b.dataset.delReview, "ulasan");
    }
    else if (b.dataset.delOrder) del("qrisOrders", b.dataset.delOrder, "orderan");
    else if (b.dataset.delMessage) del("messages", b.dataset.delMessage, "pesan");
  });

  function deleteBucketFile(value) {
    /* best-effort: hapus file lama di bucket setelah diganti/dihapus */
    if (!value || value.indexOf("appwrite:") !== 0) return Promise.resolve();
    var C = A.config || {};
    return fetch(C.endpoint + "/storage/buckets/" + C.bucketId + "/files/" +
      encodeURIComponent(value.slice(9).split(".")[0]), {
      method: "DELETE", credentials: "include",
      headers: { "X-Appwrite-Project": C.projectId }
    }).catch(function () {});
  }
  $("#settingsForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (state.seedMode) { toast("Mode pratinjau — sambungkan Appwrite dulu.", true); return; }
    var fd = new FormData(ev.target), m = settingsMap(), jobs = [];
    SETTING_FIELDS.forEach(function (k) {
      var v = String(fd.get(k) || "");
      if (m[k] && m[k].$id) { if (m[k].v !== v) jobs.push(A.update("settings", m[k].$id, { v: v })); }
      else if (v) jobs.push(A.create("settings", { k: k, v: v }));
    });
    ["donate_methods", "order_methods"].forEach(function (key) {
      var rows = $$('.method-rows[data-methods-key="' + key + '"] .method-row').map(function (r) {
        return { name: r.querySelector(".dm-name").value.trim(),
                 value: r.querySelector(".dm-value").value.trim(),
                 note: r.querySelector(".dm-note").value.trim() };
      }).filter(function (dm) { return dm.name || dm.value; });
      var json = JSON.stringify(rows);
      if (m[key] && m[key].$id) {
        if (m[key].v !== json) jobs.push(A.update("settings", m[key].$id, { v: json }));
      } else if (rows.length) jobs.push(A.create("settings", { k: key, v: json }));
    });
    var msg = $("#settingsMsg"); msg.textContent = "Menyimpan…";
    /* upload pengaturan: satu per satu agar pesan gagalnya jelas */
    var chain = Promise.resolve();
    Object.keys(UPLOAD_FIELDS).forEach(function (k) {
      var up = UPLOAD_FIELDS[k];
      var input = ev.target.querySelector('[name="up_' + k + '"]');
      var file = input && input.files && input.files[0];
      var remove = !!fd.get("rm_" + k);
      if (!file && !remove) return;
      chain = chain.then(function () {
        var old = m[k] ? m[k].v : "";
        function save(v) {
          var p = (m[k] && m[k].$id)
            ? A.update("settings", m[k].$id, { v: v })
            : A.create("settings", { k: k, v: v });
          return p.then(function () { return deleteBucketFile(old); });
        }
        if (remove && !file) return save("");
        if (file.size > up.maxMB * 1024 * 1024)
          throw new Error("File " + k + " maksimal " + up.maxMB + " MB.");
        msg.textContent = "Mengunggah " + file.name + "…";
        return A.upload(file).then(function (res) {
          var ext = (file.name.match(/\.([a-z0-9]+)$/i) || [])[1] || "";
          var v = "appwrite:" + res.$id + (k === "contact_banner" && ext ? "." + ext.toLowerCase() : "");
          return save(v);
        });
      });
    });
    chain.then(function () { return Promise.all(jobs); }).then(function () {
      msg.textContent = ""; toast("Pengaturan tersimpan."); return loadAppwrite();
    }).catch(function (e) { msg.textContent = "Gagal: " + e.message; });
  });

  /* ---------- form tambah karya: preview folder + dropzone (seperti panel lama) ---------- */
  var pBook = $("#prevBook"), pImg = $("#prevImg"), pPh = $("#prevPh"),
      pTitle = $("#prevTitle"), pCat = $("#prevCat");
  var fTitle = $("#w_title"), fCat = $("#w_cat"), fImg = $("#w_img"),
      dz = $("#dropzone"), dzFile = $("#dzFile");
  var fAuto = $("#w_auto"), fPicks = $("#w_picks"),
      fCC = $("#w_cc"), fSC = $("#w_sc"), fPC = $("#w_pc");
  function syncBookText() {
    pTitle.textContent = fTitle.value.trim() || "Judul Karya";
    pCat.textContent = (fCat.value.trim() || "Kategori") + " · " + new Date().getFullYear();
  }
  fTitle.addEventListener("input", syncBookText);
  fCat.addEventListener("input", syncBookText);
  syncBookText();
  function syncColors() {
    fPicks.hidden = !!fAuto.checked;
    if (!fAuto.checked) {
      pBook.style.setProperty("--cc", fCC.value);
      pBook.style.setProperty("--sc", fSC.value);
      pBook.style.setProperty("--pc", fPC.value);
    }
  }
  fAuto.addEventListener("change", syncColors);
  [fCC, fSC, fPC].forEach(function (el) { el.addEventListener("input", syncColors); });
  syncColors();
  function handleFile(file) {
    if (!file) return;
    dzFile.textContent = file.name + " (" + (file.size / 1024 / 1024).toFixed(2) + " MB)";
    var url = URL.createObjectURL(file);
    pImg.onload = function () {
      if (fAuto.checked) {
        try {
          var cv = document.createElement("canvas"); cv.width = 16; cv.height = 16;
          var ctx = cv.getContext("2d"); ctx.drawImage(pImg, 0, 0, 16, 16);
          var d = ctx.getImageData(0, 0, 16, 16).data, r = 0, g = 0, b = 0, n = 0;
          for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] > 120) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
          }
          if (n > 0) {
            r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
            var hexC = "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
            var dark = "#" + ((1 << 24) + (Math.round(r * 0.82) << 16) +
              (Math.round(g * 0.82) << 8) + Math.round(b * 0.82)).toString(16).slice(1);
            pBook.style.setProperty("--cc", hexC); pBook.style.setProperty("--sc", dark);
            fCC.value = hexC; fSC.value = dark;
          }
        } catch (e) {}
      }
      URL.revokeObjectURL(url);
    };
    pImg.src = url; pImg.hidden = false; pPh.hidden = true;
  }
  fImg.addEventListener("change", function () { handleFile(fImg.files && fImg.files[0]); });
  ["dragenter", "dragover"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("over"); });
  });
  dz.addEventListener("drop", function (e) {
    var files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) {
      try { var dt = new DataTransfer(); dt.items.add(files[0]); fImg.files = dt.files; } catch (er) {}
      handleFile(files[0]);
    }
  });
  function resetWorkPreview() {
    pImg.hidden = true; pImg.removeAttribute("src"); pPh.hidden = false;
    dzFile.textContent = "Belum ada file dipilih";
    fAuto.checked = true; syncColors(); syncBookText();
  }
})();
