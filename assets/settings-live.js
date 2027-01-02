/* Pengaturan live dari Appwrite untuk situs publik statis.
   File yang diunggah lewat panel admin (logo, foto profil, banner, QRIS,
   musik latar) disimpan sebagai "appwrite:<fileId>" di tabel settings;
   skrip ini menukar aset bawaan hasil build dengan file terbaru itu,
   jadi situs publik ikut berubah tanpa rebuild. */
(function () {
  "use strict";
  var A = window.FolioAppwrite;
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function url(v) {
    if (!v) return "";
    if (/^https?:\/\//.test(v)) return v;
    if (v.indexOf("appwrite:") === 0) return A.fileUrl(v.slice(9).split(".")[0]);
    return ""; /* nama file lama: sudah tertanam hasil build */
  }
  function ext(v) {
    var m = String(v || "").match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : "";
  }

  /* ---------- promo + harga ----------
     price_list = harga NORMAL. Promo aktif selama now < promo_end:
     harga tampil coret normal + promo.
     Lewat promo_end: harga otomatis kembali normal
     (tanpa coret), teks WA ikut normal. Semua dari setting admin. */
  var promo = { text: "Promo Spesial 2027", end: "2027-01-31T23:59:59+07:00", design: 40, web: 30 };
  if (window.FOLIO && window.FOLIO.promo) {
    var fp = window.FOLIO.promo;
    if (fp.text) promo.text = fp.text;
    if (fp.end) promo.end = fp.end;
    if (fp.design != null) promo.design = +fp.design || 0;
    if (fp.web != null) promo.web = +fp.web || 0;
  }
  var normalServices = (window.FOLIO && Array.isArray(window.FOLIO.services))
    ? window.FOLIO.services.slice() : [];
  function promoEndMs() { var t = Date.parse(promo.end); return isNaN(t) ? 0 : t; }
  function promoActive() {
    var t = String(promo.text || "").trim();
    return !!t && t !== "-" && t.toLowerCase() !== "off" && Date.now() < promoEndMs();
  }
  function rp(n) { return "Rp" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function pctFor(name) { return /website/i.test(name || "") ? promo.web : promo.design; }
  function normalOf(price) {
    var m = String(price || "").match(/^~([^~]+)~/);
    return (m ? m[1] : String(price || "")).trim();
  }
  function displayPrice(name, price) {
    var normal = normalOf(price);
    if (!promoActive() || !normal) return normal;
    var pct = pctFor(name);
    var nums = (normal.match(/[\d.]+/g) || []).map(function (x) { return +x.replace(/\./g, ""); });
    if (!pct || !nums.length) return normal;
    var disc = nums.map(function (n) { return rp(n * (100 - pct) / 100); });
    return "~" + normal + "~ " + disc[0] + (disc[1] ? "\u2013" + disc[1].slice(2) : "");
  }
  function endLabel() {
    try {
      return new Date(promoEndMs()).toLocaleDateString("id-ID",
        { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
    } catch (e) { return ""; }
  }
  function applyPrices() {
    var svc = {};
    normalServices.forEach(function (r) { if (r[0]) svc[String(r[0]).toLowerCase()] = r; });
    $$("[data-service]").forEach(function (el) {
      var card = el.closest ? el.closest(".gp-card") : null;
      if (card && card.dataset.price) return; /* harga per karya dari admin menang */
      var r = svc[String(el.getAttribute("data-service") || "").toLowerCase()];
      if (!r) return;
      var pr = el.querySelector(".pl-price");
      if (pr) {
        var esc = document.createElement("div");
        esc.textContent = displayPrice(r[0], r[1]) || "Tanya harga";
        var mm = esc.innerHTML.match(/^~([^~]+)~\s*(.*)$/);
        pr.innerHTML = mm ? "<s>" + mm[1] + "</s><span class=\"pl-promo\">" + mm[2] + "</span>"
                          : "<span class=\"pl-promo\">" + esc.innerHTML + "</span>";
      }
      var nt = el.querySelector(".pl-note");
      if (nt) {
        var base = String(r[3] || "").replace(/\s*\u00b7[^\u00b7]*\u2212\d+%[^\u00b7]*$/, "");
        nt.textContent = promoActive() && pctFor(r[0])
          ? base + " \u00b7 " + promo.text + " \u2212" + pctFor(r[0]) + "% s.d. " + endLabel()
          : base;
      }
    });
    /* harga untuk tombol Order Sekarang (WA) ikut promo/normal */
    if (window.FOLIO) {
      window.FOLIO.promo = promo;
      window.FOLIO.services = normalServices.map(function (r) {
        return [r[0], displayPrice(r[0], r[1]), r[2] || "", r[3] || ""];
      });
    }
    /* header folder yang sedang dibuka ikut segar */
    var openPrice = $("#gfAlbumPrice"), openTitle = $("#gfAlbumTitle");
    if (openPrice && openTitle && openTitle.textContent) {
      var src = null;
      $$(".gf-album").forEach(function (el) {
        if (el.getAttribute("data-album") === openTitle.textContent) src = el.querySelector(".gf-price");
      });
      if (src) openPrice.innerHTML = src.innerHTML;
    }
  }
  var wasActive = null;
  function refreshPromo() {
    var active = promoActive();
    if (wasActive !== active) { wasActive = active; applyPrices(); }
  }
  refreshPromo();
  setInterval(refreshPromo, 30000);

  if (!A || !A.ready || !A.ready()) return;
  A.list("settings", ["limit(200)"]).then(function (rows) {
    var m = {};
    (rows || []).forEach(function (r) { m[r.k] = r.v; });
    function has(k) { return Object.prototype.hasOwnProperty.call(m, k); }

    if (m.site_name) document.title = m.site_name + " — Portofolio";

    /* badge status order di hero */
    if (has("order_status")) {
      var badge = $(".open-badge"), os = String(m.order_status || "").trim();
      if (badge) {
        if (!os || os === "-" || os.toLowerCase() === "off") badge.style.display = "none";
        else {
          badge.style.display = "";
          var obt = badge.querySelector(".ob-txt");
          if (obt) obt.textContent = os;
        }
      }
    }

    /* promo + harga normal dari admin: hitung ulang tampilan live */
    if (has("promo_text")) promo.text = String(m.promo_text || "");
    if (has("promo_end") && String(m.promo_end || "").trim()) promo.end = String(m.promo_end).trim();
    if (has("promo_design_percent")) promo.design = parseInt(m.promo_design_percent, 10) || 0;
    if (has("promo_web_percent")) promo.web = parseInt(m.promo_web_percent, 10) || 0;
    if (has("price_list") && String(m.price_list || "").trim()) {
      var rows = [];
      String(m.price_list).split(/\r?\n/).forEach(function (line) {
        var p = line.split("|").map(function (x) { return x.trim(); });
        if (p[0]) rows.push([p[0], normalOf(p[1] || ""), p[2] || "", p[3] || ""]);
      });
      if (rows.length) normalServices = rows;
    }
    if (window.FOLIO && has("whatsapp") && String(m.whatsapp || "").replace(/\D/g, ""))
      window.FOLIO.wa = String(m.whatsapp).replace(/\D/g, "");
    wasActive = null; /* paksa applyPrices dengan setting terbaru */
    refreshPromo();

    /* teks estimasi di marquee berjalan */
    if (has("eta_text")) {
      var eta = String(m.eta_text || "").trim();
      $$(".eta-txt").forEach(function (el) {
        if (!eta || eta === "-" || eta.toLowerCase() === "off") el.style.display = "none";
        else { el.style.display = ""; el.textContent = eta.toUpperCase(); }
      });
    }

    /* logo */
    if (has("logo_image")) {
      var lu = url(m.logo_image);
      if (lu) {
        $$(".lg.has-img img, .logo.has-img img").forEach(function (im) { im.src = lu; });
        $$('link[rel="icon"], link[rel="apple-touch-icon"]').forEach(function (l) { l.href = lu; });
      } else if (!m.logo_image) {
        var letter = (m.logo_text || m.site_name || "A").trim().charAt(0).toUpperCase() || "A";
        $$(".lg.has-img, .logo.has-img").forEach(function (s) {
          s.classList.remove("has-img"); s.textContent = letter;
        });
      }
    }

    /* foto profil */
    if (has("owner_photo")) {
      var pu = url(m.owner_photo);
      $$('[data-setting="owner_photo"]').forEach(function (im) {
        if (pu) im.src = pu; else if (!m.owner_photo) im.style.display = "none";
      });
    }

    /* banner contact (foto/video) */
    if (has("contact_banner")) {
      var bu = url(m.contact_banner), bel = $('[data-setting="contact_banner"]');
      if (bel && bu) {
        var isVid = ext(m.contact_banner) === "mp4" || ext(m.contact_banner) === "webm";
        if (isVid && bel.tagName !== "VIDEO") {
          var vid = document.createElement("video");
          vid.setAttribute("data-setting", "contact_banner");
          vid.autoplay = true; vid.loop = true; vid.muted = true;
          vid.setAttribute("playsinline", ""); vid.src = bu;
          bel.parentNode.replaceChild(vid, bel);
        } else if (!isVid && bel.tagName === "VIDEO") {
          var im2 = document.createElement("img");
          im2.className = "ct-live-img"; im2.alt = "Banner";
          im2.setAttribute("data-setting", "contact_banner"); im2.src = bu;
          bel.parentNode.replaceChild(im2, bel);
        } else {
          bel.removeAttribute("poster"); bel.src = bu;
        }
      } else if (bel && !m.contact_banner) bel.style.display = "none";
    }

    /* QRIS donasi */
    if (has("donate_qris")) {
      var qu = url(m.donate_qris), qbox = $(".dm-qris");
      if (qbox && qu) {
        var qimg = qbox.querySelector("img"); if (qimg) qimg.src = qu;
        var qlink = qbox.querySelector("a[download]"); if (qlink) qlink.href = qu;
      } else if (qbox && !m.donate_qris) qbox.style.display = "none";
    }

    /* metode pembayaran di modal QRIS: tambah/hapus dari panel admin */
    if (has("donate_methods")) {
      var methods = [];
      try { methods = JSON.parse(m.donate_methods || "[]"); } catch (e) { methods = []; }
      if (window.FOLIO) window.FOLIO.methods = methods;
      var dmList = $(".dm-list");
      var esc = function (x) { var d = document.createElement("div"); d.textContent = String(x == null ? "" : x); return d.innerHTML.replace(/"/g, "&quot;"); };
      if (dmList && Array.isArray(methods)) {
        dmList.innerHTML = methods.filter(function (dm) { return dm && (dm.name || dm.value); }).map(function (dm) {
          var isUrl = /^https?:\/\//i.test(dm.value || "");
          var shown = isUrl ? String(dm.value).replace(/^https?:\/\//i, "") : (dm.value || "");
          return '<div class="dm-item"><div class="dm-info"><b>' + esc(dm.name || "Pembayaran") + "</b>" +
            (dm.value ? "<span>" + esc(shown) + "</span>" : "") +
            (dm.note ? "<small>" + esc(dm.note) + "</small>" : "") + "</div>" +
            (isUrl ? '<a class="btn sm" target="_blank" rel="noopener" href="' + esc(dm.value) + '">Buka</a>'
                   : dm.value ? '<button type="button" class="pill sm js-copy" data-copy="' + esc(dm.value) + '"><span>Salin</span></button>' : "") +
            "</div>";
        }).join("");
        dmList.querySelectorAll(".js-copy").forEach(function (btn) {
          btn.addEventListener("click", function () {
            if (navigator.clipboard) navigator.clipboard.writeText(btn.dataset.copy || "");
            btn.querySelector("span").textContent = "Tersalin";
            setTimeout(function () { btn.querySelector("span").textContent = "Salin"; }, 1500);
          });
        });
      }
    }
    if (has("order_methods")) {
      var om = [];
      try { om = JSON.parse(m.order_methods || "[]"); } catch (e) { om = []; }
      if (window.FOLIO) window.FOLIO.orderMethods = Array.isArray(om) ? om : [];
    }

    /* musik latar: pemutar dibuat runtime karena hasil build tanpa musik */
    var mu = url(m.music_url);
    if (mu && !$("#bgm")) {
      var au = document.createElement("audio");
      au.id = "bgm"; au.src = mu; au.loop = true; au.preload = "none";
      var btn = document.createElement("button");
      btn.id = "pPlay"; btn.type = "button"; btn.className = "round music-btn";
      btn.setAttribute("aria-label", "Putar musik");
      btn.title = m.music_title || "Musik latar";
      btn.innerHTML = window.PLAY_ICON || "▶";
      function sync() {
        var playing = !au.paused;
        btn.innerHTML = playing ? (window.PAUSE_ICON || "❚❚") : (window.PLAY_ICON || "▶");
        btn.setAttribute("aria-label", playing ? "Jeda musik" : "Putar musik");
        btn.classList.toggle("playing", playing);
      }
      btn.addEventListener("click", function () {
        if (au.paused) { var p = au.play(); if (p && p.then) p.then(sync).catch(sync); else sync(); }
        else { au.pause(); sync(); }
      });
      au.addEventListener("play", sync); au.addEventListener("pause", sync);
      var tb = $(".tb-r");
      if (tb) tb.insertBefore(btn, tb.firstChild);
      document.body.appendChild(au);
    }
  }).catch(function () { /* situs statis tetap tampil apa adanya */ });

  /* harga per karya dari panel admin (works.price) */
  if (A && A.list) {
    A.list("works", ["limit(200)"]).then(function (rows) {
      var byId = {}, byTitle = {};
      (rows || []).forEach(function (w) {
        if (w.price == null) return;
        var info = { normal: w.price, discount: w.discount || 0,
          final: Math.round(w.price * (100 - (w.discount || 0)) / 100) };
        if (w.legacy_id != null) byId[String(w.legacy_id)] = info;
        if (w.title) byTitle[String(w.title).toLowerCase()] = info;
      });
      $$(".gp-card").forEach(function (card) {
        var info = byId[card.dataset.id] || byTitle[String(card.dataset.title || "").toLowerCase()];
        if (!info) return;
        card.dataset.price = info.final;
        var promo = card.querySelector(".pl-promo");
        if (promo) promo.textContent = info.final === 0 ? "Gratis" : rp(info.final);
        var strike = card.querySelector(".pl-price s");
        if (strike) {
          if (info.discount) { strike.textContent = rp(info.normal); strike.style.display = ""; }
          else strike.style.display = "none";
        }
      });
      /* harga folder otomatis ngikutin isi foldernya (min-maks sesudah diskon) */
      var perFolder = {};
      (rows || []).forEach(function (w) {
        if (w.price == null || !w.category) return;
        var fin = Math.round(w.price * (100 - (w.discount || 0)) / 100);
        var f = perFolder[w.category] || (perFolder[w.category] = { nMin: 1e12, nMax: 0, fMin: 1e12, fMax: 0, disc: 0 });
        f.nMin = Math.min(f.nMin, w.price); f.nMax = Math.max(f.nMax, w.price);
        f.fMin = Math.min(f.fMin, fin); f.fMax = Math.max(f.fMax, fin);
        if (w.discount) f.disc = w.discount;
      });
      $$(".gf-album").forEach(function (album) {
        var f = perFolder[album.getAttribute("data-album")];
        if (!f) return;
        var pr = album.querySelector(".gf-price .pl-price");
        if (pr) {
          var range = function (a, b) { return a === b ? rp(a) : rp(a) + "\u2013" + rp(b).slice(2); };
          pr.innerHTML = (f.disc ? "<s>" + range(f.nMin, f.nMax) + "</s>" : "") +
            '<span class="pl-promo">' + (f.fMax === 0 ? "Gratis" : range(f.fMin, f.fMax)) + "</span>";
        }
        var nt = album.querySelector(".gf-price .pl-note");
        if (nt && f.disc) nt.textContent = "Diskon " + f.disc + "%";
      });
    }).catch(function () {});
  }
})();
