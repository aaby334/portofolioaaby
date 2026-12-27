/* Panel admin portofolioaaby — login Appwrite Auth + CRUD via assets/appwrite.js.
   Kalau Appwrite belum disambungkan: tampilkan pratinjau read-only dari data/seed.json. */
(function () {
  "use strict";
  var A = window.FolioAppwrite;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var state = { works: [], projects: [], reviews: [], messages: [], settings: [], seedMode: false };
  var editing = { works: null, projects: null };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 3200);
  }
  function alertBox(msg, ok) {
    var b = $("#panelAlert"); b.hidden = !msg; b.textContent = msg || "";
    b.className = "alert " + (ok ? "o" : "e");
  }
  function imgSrc(image) {
    if (!image) return "";
    if (/^https?:\/\//.test(image)) return image;
    if (image.indexOf("appwrite:") === 0) return A.fileUrl(image.slice(9));
    return window.mediaUrl ? window.mediaUrl(image) : image;
  }
  function docId(d) { return d.$id || ("seed-" + d.id); }

  /* ---------- render ---------- */
  function renderStats() {
    var stats = [["Karya", state.works.length], ["Project", state.projects.length],
                 ["Ulasan", state.reviews.length], ["Pesan", state.messages.length]];
    $("#dashStats").innerHTML = stats.map(function (s) {
      return '<div class="dstat"><div class="ds-top"><span>' + s[0] + '</span></div><b>' + s[1] + "</b></div>";
    }).join("");
    var cats = {};
    state.works.forEach(function (w) { if (w.category) cats[w.category] = 1; });
    $("#catList").innerHTML = Object.keys(cats).map(function (c) {
      return '<option value="' + esc(c) + '">';
    }).join("");
  }
  function itemCard(inner, actions) {
    return '<article class="card adm-item">' + inner +
      (state.seedMode ? "" : '<div class="adm-row">' + actions + "</div>") + "</article>";
  }
  function renderWorks() {
    $("#worksGrid").innerHTML = state.works.map(function (w) {
      return itemCard(
        (w.image ? '<img src="' + esc(imgSrc(w.image)) + '" alt="" loading="lazy">' : "") +
        "<h3>" + esc(w.title) + "</h3><small>" + esc(w.category || "Lainnya") +
        " · sort " + esc(w.sort) + "</small>",
        '<button class="btn sm ghost" data-edit-work="' + esc(docId(w)) + '">Edit</button>' +
        '<button class="btn sm d" data-del-work="' + esc(docId(w)) + '">Hapus</button>');
    }).join("") || '<div class="card empty-state">Belum ada karya.</div>';
  }
  function renderProjects() {
    $("#projectsGrid").innerHTML = state.projects.map(function (p) {
      return itemCard(
        (p.image ? '<img src="' + esc(imgSrc(p.image)) + '" alt="" loading="lazy">' : "") +
        "<h3>" + esc(p.title) + "</h3><small>" + esc(p.url) +
        (p.visible ? "" : " · tersembunyi") + "</small>",
        '<button class="btn sm ghost" data-edit-project="' + esc(docId(p)) + '">Edit</button>' +
        '<button class="btn sm d" data-del-project="' + esc(docId(p)) + '">Hapus</button>');
    }).join("") || '<div class="card empty-state">Belum ada project.</div>';
  }
  function renderReviews() {
    $("#reviewsGrid").innerHTML = state.reviews.map(function (r) {
      return itemCard(
        '<span class="badge ' + (r.approved ? "ok" : "wait") + '">' +
        (r.approved ? "Tampil" : "Menunggu") + "</span>" +
        "<h3>" + "★".repeat(r.rating || 5) + "</h3><p>" + esc(r.message) + "</p><small>— " +
        esc(r.name) + "</small>",
        '<button class="btn sm ' + (r.approved ? "ghost" : "primary") + '" data-toggle-review="' +
        esc(docId(r)) + '">' + (r.approved ? "Sembunyikan" : "Setujui") + "</button>" +
        '<button class="btn sm d" data-del-review="' + esc(docId(r)) + '">Hapus</button>');
    }).join("") || '<div class="card empty-state">Belum ada ulasan.</div>';
  }
  function renderMessages() {
    $("#messagesGrid").innerHTML = state.messages.map(function (m) {
      return itemCard("<h3>" + esc(m.name) + "</h3><small>" + esc(m.email || "") +
        "</small><p>" + esc(m.message) + "</p>",
        '<button class="btn sm d" data-del-message="' + esc(docId(m)) + '">Hapus</button>');
    }).join("") || '<div class="card empty-state">Belum ada pesan.</div>';
  }
  var SETTING_FIELDS = ["site_name", "owner", "tagline", "hero_l1", "hero_l2", "tag_a", "tag_b",
    "album_title", "about_title", "about", "skills", "role_words", "id_handle", "id_role",
    "id_status", "location", "instagram", "tiktok", "telegram", "whatsapp", "email",
    "accent", "layout_default", "orbit_speed", "panel_tag", "project_intro",
    "donate_title", "donate_subtitle"];
  function settingsMap() {
    var m = {};
    if (Array.isArray(state.settings)) state.settings.forEach(function (s) { m[s.k] = s; });
    else Object.keys(state.settings || {}).forEach(function (k) { m[k] = { k: k, v: state.settings[k] }; });
    return m;
  }
  function renderSettings() {
    var m = settingsMap();
    $("#settingsFields").innerHTML = SETTING_FIELDS.map(function (k) {
      var v = m[k] ? m[k].v : "";
      var long = String(v).length > 80 || k === "about";
      return '<label class="fld' + (long ? " wide" : "") + '"><span>' + esc(k) + "</span>" +
        (long
          ? '<textarea class="inp" name="' + esc(k) + '" rows="4">' + esc(v) + "</textarea>"
          : '<input class="inp" name="' + esc(k) + '" value="' + esc(v) + '">') + "</label>";
    }).join("");
  }
  function renderAll() {
    renderStats(); renderWorks(); renderProjects(); renderReviews(); renderMessages(); renderSettings();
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
    return Promise.all([
      A.list("works", q), A.list("projects", q),
      A.list("reviews", ["limit(200)"]), A.list("messages", ["limit(200)"]),
      A.list("settings", ["limit(200)"])
    ]).then(function (r) {
      state.seedMode = false;
      state.works = r[0]; state.projects = r[1]; state.reviews = r[2];
      state.messages = r[3]; state.settings = r[4];
      renderAll();
    });
  }
  function showPanel() {
    $("#loginStage").hidden = true; $("#panel").hidden = false;
    document.body.className = "is-admin";
    switchSec("works");
  }
  function switchSec(name) {
    document.querySelectorAll(".adm-sec").forEach(function (s) {
      s.classList.toggle("on", s.id === "sec-" + name);
    });
  }
  document.querySelectorAll(".adm-tab").forEach(function (b) {
    b.addEventListener("click", function () { switchSec(b.dataset.sec); });
  });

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
  function bindCrud(formId, col, fields, msgId, cancelId, titleId) {
    var form = $(formId);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (state.seedMode) { toast("Mode pratinjau — sambungkan Appwrite dulu."); return; }
      var fd = new FormData(form), data = {};
      fields.forEach(function (f) {
        var v = fd.get(f);
        if (f === "sort") v = parseInt(v, 10) || 0;
        if (f === "visible") v = !!form.querySelector("[name=visible]").checked;
        data[f] = v;
      });
      var msg = $(msgId); msg.textContent = "Menyimpan…";
      maybeUpload(form.querySelector("[name=imageFile]")).then(function (img) {
        if (img) data.image = img;
        return editing[col]
          ? A.update(col, editing[col], data)
          : A.create(col, data);
      }).then(function () {
        msg.textContent = ""; form.reset(); editing[col] = null;
        $(cancelId).hidden = true; toast("Tersimpan."); return loadAppwrite();
      }).catch(function (err) { msg.textContent = "Gagal: " + err.message; });
    });
    $(cancelId).addEventListener("click", function () {
      form.reset(); editing[col] = null; $(cancelId).hidden = true;
      $(titleId).textContent = col === "works" ? "Tambah karya" : "Tambah project";
    });
  }
  bindCrud("#workForm", "works",
    ["title", "category", "description", "sort", "cover_color", "spine_color", "paper_color"],
    "#workMsg", "#workCancel", "#workFormTitle");
  bindCrud("#projectForm", "projects",
    ["title", "url", "description", "sort", "visible"],
    "#projectMsg", "#projectCancel", "#projectFormTitle");

  function fillForm(formId, item, fields) {
    var form = $(formId);
    fields.forEach(function (f) {
      var input = form.querySelector("[name=" + f + "]");
      if (!input) return;
      if (input.type === "checkbox") input.checked = !!item[f];
      else input.value = item[f] == null ? "" : item[f];
    });
    form.scrollIntoView({ behavior: "smooth" });
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("button"); if (!b || state.seedMode) return;
    function find(list, id) { return list.filter(function (x) { return docId(x) === id; })[0]; }
    function del(col, id, label) {
      if (!confirm("Hapus " + label + " ini?")) return;
      A.remove(col, id).then(loadAppwrite).then(function () { toast("Terhapus."); })
        .catch(function (e) { alertBox("Gagal hapus: " + e.message); });
    }
    if (b.dataset.editWork) {
      var w = find(state.works, b.dataset.editWork); editing.works = b.dataset.editWork;
      $("#workFormTitle").textContent = "Edit karya"; $("#workCancel").hidden = false;
      fillForm("#workForm", w, ["title", "category", "description", "sort", "cover_color", "spine_color", "paper_color"]);
    } else if (b.dataset.delWork) del("works", b.dataset.delWork, "karya");
    else if (b.dataset.editProject) {
      var p = find(state.projects, b.dataset.editProject); editing.projects = b.dataset.editProject;
      $("#projectFormTitle").textContent = "Edit project"; $("#projectCancel").hidden = false;
      fillForm("#projectForm", p, ["title", "url", "description", "sort", "visible"]);
    } else if (b.dataset.delProject) del("projects", b.dataset.delProject, "project");
    else if (b.dataset.toggleReview) {
      var r = find(state.reviews, b.dataset.toggleReview);
      A.update("reviews", b.dataset.toggleReview, { approved: !r.approved })
        .then(loadAppwrite).catch(function (e) { alertBox("Gagal: " + e.message); });
    } else if (b.dataset.delReview) del("reviews", b.dataset.delReview, "ulasan");
    else if (b.dataset.delMessage) del("messages", b.dataset.delMessage, "pesan");
  });

  $("#settingsForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (state.seedMode) { toast("Mode pratinjau — sambungkan Appwrite dulu."); return; }
    var fd = new FormData(ev.target), m = settingsMap(), jobs = [];
    SETTING_FIELDS.forEach(function (k) {
      var v = String(fd.get(k) || "");
      if (m[k] && m[k].$id) { if (m[k].v !== v) jobs.push(A.update("settings", m[k].$id, { v: v })); }
      else if (v) jobs.push(A.create("settings", { k: k, v: v }));
    });
    var msg = $("#settingsMsg"); msg.textContent = "Menyimpan…";
    Promise.all(jobs).then(function () {
      msg.textContent = ""; toast("Pengaturan tersimpan."); return loadAppwrite();
    }).catch(function (e) { msg.textContent = "Gagal: " + e.message; });
  });
})();
