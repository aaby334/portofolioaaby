/* Pengaturan live dari Appwrite untuk situs publik statis.
   File yang diunggah lewat panel admin (logo, foto profil, banner, QRIS,
   musik latar) disimpan sebagai "appwrite:<fileId>" di tabel settings;
   skrip ini menukar aset bawaan hasil build dengan file terbaru itu,
   jadi situs publik ikut berubah tanpa rebuild. */
(function () {
  "use strict";
  var A = window.FolioAppwrite;
  if (!A || !A.ready || !A.ready()) return;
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

    /* harga jasa di folder/kartu karya: "Nama | Harga | Estimasi | Keterangan" */
    if (has("price_list") && String(m.price_list || "").trim()) {
      var svc = {};
      String(m.price_list).split(/\r?\n/).forEach(function (line) {
        var p = line.split("|").map(function (x) { return x.trim(); });
        if (p[0]) svc[p[0].toLowerCase()] = p;
      });
      $$("[data-service]").forEach(function (el) {
        var p = svc[String(el.getAttribute("data-service") || "").toLowerCase()];
        if (!p) return;
        var pr = el.querySelector(".pl-price");
        if (pr) { /* "~normal~ promo" -> coret + promo, teks di-escape dulu */
          var esc = document.createElement("div");
          esc.textContent = p[1] || "Tanya harga";
          var mm = esc.innerHTML.match(/^~([^~]+)~\s*(.*)$/);
          pr.innerHTML = mm ? "<s>" + mm[1] + "</s><span class=\"pl-promo\">" + mm[2] + "</span>"
                            : "<span class=\"pl-promo\">" + esc.innerHTML + "</span>";
        }
        var nt = el.querySelector(".pl-note");
        if (nt && p[3]) nt.textContent = p[3];
      });
    }

    /* nomor WA + harga live untuk tombol Order Sekarang di lightbox */
    if (window.FOLIO) {
      if (has("whatsapp") && String(m.whatsapp || "").replace(/\D/g, ""))
        window.FOLIO.wa = String(m.whatsapp).replace(/\D/g, "");
      if (has("price_list") && String(m.price_list || "").trim()) {
        var rows = [];
        String(m.price_list).split(/\r?\n/).forEach(function (line) {
          var p = line.split("|").map(function (x) { return x.trim(); });
          if (p[0]) rows.push([p[0], p[1] || "", p[2] || "", p[3] || ""]);
        });
        if (rows.length) window.FOLIO.services = rows;
      }
    }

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
})();
