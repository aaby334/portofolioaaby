/* Lapisan data Appwrite (REST, tanpa SDK) untuk portofolioaaby.
   Dipakai form publik (folio.js) dan panel admin (admin-app.js).
   Konfigurasi di assets/config.js. */
(function () {
  "use strict";
  var C = window.APPWRITE_CONFIG || {};
  function ready() { return !!(C.enabled && C.endpoint && C.projectId && C.databaseId); }

  function req(method, path, body, isForm) {
    var opt = {
      method: method,
      credentials: "include",
      headers: { "X-Appwrite-Project": C.projectId }
    };
    if (body !== undefined) {
      if (isForm) { opt.body = body; }
      else { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    }
    return fetch(C.endpoint + path, opt).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* bukan JSON */ }
        if (!r.ok) {
          var err = new Error((j && j.message) || ("HTTP " + r.status));
          err.status = r.status; err.body = j; throw err;
        }
        return j;
      });
    });
  }
  /* Database-nya TablesDB: endpoint rows, bukan collections/documents.
     Query lama gaya string ("limit(200)", 'orderAsc("sort")') diterjemahkan
     ke format JSON yang diterima server TablesDB. */
  function docsPath(col, id) {
    return "/tablesdb/" + C.databaseId + "/tables/" + C.collections[col] +
      "/rows" + (id ? "/" + encodeURIComponent(id) : "");
  }
  function queryJson(x) {
    if (typeof x !== "string") return JSON.stringify(x);
    var m = x.match(/^(\w+)\((.*)\)$/);
    if (!m) return x;
    var inner = m[2].trim(), values = [];
    if (inner) {
      values = inner.split(",").map(function (v) {
        v = v.trim();
        if (/^".*"$/.test(v) || /^'.*'$/.test(v)) return v.slice(1, -1);
        var n = Number(v);
        return isNaN(n) ? v : n;
      });
    }
    return JSON.stringify({ method: m[1], values: values });
  }

  var api = {
    ready: ready,
    config: C,
    /* --- publik --- */
    submitForm: function (fd) {
      var action = fd.get("action");
      var name = String(fd.get("name") || "").trim().slice(0, 80);
      var email = String(fd.get("email") || "").trim().slice(0, 120);
      var message = String(fd.get("message") || "").trim().slice(0, 2000);
      if (fd.get("website")) return Promise.resolve({ ok: true, msg: "Terkirim." }); // honeypot
      if (!name || !message) return Promise.resolve({ ok: false, msg: "Nama dan pesan wajib diisi." });
      if (!ready()) {
        return Promise.resolve({ ok: false,
          msg: "Formulir sedang disiapkan. Sementara ini hubungi saya lewat media sosial di halaman Contact ya." });
      }
      var col, data, okMsg;
      if (action === "review") {
        col = "reviews"; okMsg = "Terima kasih! Ulasan akan tampil setelah disetujui admin.";
        data = { name: name, rating: Math.max(1, Math.min(5, parseInt(fd.get("rating"), 10) || 5)),
                 message: message, approved: false };
      } else {
        col = "messages"; okMsg = "Pesan terkirim. Terima kasih!";
        data = { kind: "contact", name: name, email: email, message: message };
      }
      return req("POST", docsPath(col), { rowId: "unique()", data: data })
        .then(function () { return { ok: true, msg: okMsg }; })
        .catch(function () { return { ok: false, msg: "Coba muat ulang halaman lalu kirim lagi." }; });
    },
    /* --- auth admin --- */
    login: function (email, password) {
      return req("POST", "/account/sessions/email", { email: email, password: password })
        .catch(function (e) {
          if (e && /session is active/i.test(e.message || "")) return api.me();
          throw e;
        });
    },
    logout: function () { return req("DELETE", "/account/sessions/current"); },
    me: function () { return req("GET", "/account"); },
    /* --- CRUD dokumen --- */
    list: function (col, queries) {
      var q = (queries || []).map(function (x) { return "queries[]=" + encodeURIComponent(queryJson(x)); }).join("&");
      return req("GET", docsPath(col) + (q ? "?" + q : ""))
        .then(function (j) { return (j && j.rows) || []; });
    },
    create: function (col, data) {
      return req("POST", docsPath(col), { rowId: "unique()", data: data });
    },
    update: function (col, id, data) {
      return req("PATCH", docsPath(col, id), { data: data });
    },
    remove: function (col, id) { return req("DELETE", docsPath(col, id)); },
    /* --- storage --- */
    upload: function (file) {
      var fd = new FormData();
      fd.append("fileId", "unique()");
      fd.append("file", file);
      return req("POST", "/storage/buckets/" + C.bucketId + "/files", fd, true);
    },
    fileUrl: function (fileId) {
      return C.endpoint + "/storage/buckets/" + C.bucketId + "/files/" +
        encodeURIComponent(fileId) + "/view?project=" + C.projectId;
    }
  };
  window.FolioAppwrite = api;
})();
