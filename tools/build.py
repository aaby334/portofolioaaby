#!/usr/bin/env python3
"""Render versi statis portofolioaaby dari kode PHP + export SQL asli.
Tidak menyentuh tabel admins/ai_usage dan membuang setting sensitif.
Jalankan: python3 tools/build.py
"""
import html, json, math, os, re, shutil, subprocess, sys
from pathlib import Path
from urllib.parse import urlparse, quote

ROOT = Path.home() / "workspace"
SRC = ROOT / "portofolioaaby/htdocs"
SQL = ROOT / "portofolioaaby-db/if0_43181568_portofolioaaby4.sql"
OUT = ROOT / "portofolioaaby-web"
YEAR = 2026

# ---------- parse SQL ----------
def parse_values(s):
    rows, i, n = [], 0, len(s)
    while i < n:
        while i < n and s[i] in " \t\r\n,": i += 1
        if i >= n or s[i] == ";": break
        assert s[i] == "(", s[i:i+40]
        i += 1; row = []
        while True:
            while i < n and s[i] in " \t\r\n": i += 1
            if s[i] == "'":
                i += 1; buf = []
                while i < n:
                    c = s[i]
                    if c == "\\":
                        buf.append({"n":"\n","r":"\r","t":"\t","0":"\0","b":"\b","Z":"\x1a"}.get(s[i+1], s[i+1])); i += 2
                    elif c == "'":
                        if i+1 < n and s[i+1] == "'": buf.append("'"); i += 2
                        else: i += 1; break
                    else: buf.append(c); i += 1
                row.append("".join(buf))
            elif s.startswith("NULL", i): row.append(None); i += 4
            else:
                m = re.match(r"-?\d+(\.\d+)?", s[i:])
                row.append(float(m.group()) if "." in m.group() else int(m.group())); i += len(m.group())
            while i < n and s[i] in " \t\r\n": i += 1
            if s[i] == ",": i += 1; continue
            if s[i] == ")": i += 1; break
            raise ValueError("unexpected " + s[i:i+30])
        rows.append(row)
    return rows

sql = SQL.read_text(encoding="utf-8", errors="replace")
tables = {}
for m in re.finditer(r"INSERT INTO `(\w+)` \(([^)]*)\) VALUES\s*", sql):
    if m.group(1) in ("admins", "ai_usage"):  # tidak pernah dimigrasi ke frontend
        continue
    cols = [c.strip(" `") for c in m.group(2).split(",")]
    tables.setdefault(m.group(1), []).extend(dict(zip(cols, r)) for r in parse_values(sql[m.end():]))

PUBLIC_SETTING_PREFIXES_SKIP = ("ai_key_", "ai_manual_", "ai_models_", "ai_")
settings_all = {r["k"]: (r["v"] or "") for r in tables.get("settings", [])}
settings = {k: v for k, v in settings_all.items()
            if not k.startswith(PUBLIC_SETTING_PREFIXES_SKIP) and k != "google_client_id"}
def S(k, d=""): return settings.get(k, d) or d

works = sorted(tables.get("works", []), key=lambda w: (w["sort"], -w["id"]))
projects = sorted([p for p in tables.get("projects", []) if p["visible"] == 1],
                  key=lambda p: (p["sort"], -p["id"]))
# Project dikelola lewat panel admin (Appwrite): ambil baris terbaru saat build
# supaya edit admin tampil setelah rebuild. Gagal jaringan -> pakai data SQL.
try:
    import urllib.request as _uq
    _req = _uq.Request(
        "https://tor.cloud.appwrite.io/v1/tablesdb/6b30733b00301ea4a69d/tables/projects/rows",
        headers={"X-Appwrite-Project": "6b30710500153c579f77"})
    with _uq.urlopen(_req, timeout=30) as _r:
        _rows = json.loads(_r.read().decode())["rows"]
    _norm = [{"id": r.get("legacy_id") or 0, "title": r["title"], "url": r["url"],
              "description": r.get("description") or "", "image": r.get("image") or "",
              "sort": r.get("sort") or 0, "visible": 1 if r.get("visible") else 0}
             for r in _rows]
    if _norm:
        tables["projects"] = _norm
        projects = sorted([p for p in _norm if p["visible"] == 1],
                          key=lambda p: (p["sort"], -p["id"]))
        print(f"projects dari Appwrite: {len(projects)} tampil")
except Exception as _ex:
    print("projects Appwrite gagal, pakai SQL:", _ex)
# Karya juga dikelola lewat panel admin (Appwrite): ambil baris terbaru saat
# build supaya karya baru tampil setelah rebuild. Gagal jaringan -> SQL.
try:
    import urllib.request as _uq2, urllib.parse as _up2
    _q = _up2.quote('{"method":"limit","values":[200]}')
    _req = _uq2.Request(
        "https://tor.cloud.appwrite.io/v1/tablesdb/6b30733b00301ea4a69d/tables/works/rows?queries[]=" + _q,
        headers={"X-Appwrite-Project": "6b30710500153c579f77"})
    with _uq2.urlopen(_req, timeout=30) as _r:
        _rows = json.loads(_r.read().decode())["rows"]
    _norm = [{"id": r.get("legacy_id") or 0, "title": r["title"],
              "category": r.get("category") or "", "description": r.get("description") or "",
              "image": r.get("image") or "", "sort": r.get("sort") or 0,
              "created": str(r.get("$createdAt") or "") or "2026-01-01",
              "cover_color": r.get("cover_color") or "", "spine_color": r.get("spine_color") or "",
              "paper_color": r.get("paper_color") or "#fbf8f1"}
             for r in _rows]
    if _norm:
        tables["works"] = _norm
        works = sorted(_norm, key=lambda w: (w["sort"], -w["id"]))
        print(f"works dari Appwrite: {len(works)}")
except Exception as _ex:
    print("works Appwrite gagal, pakai SQL:", _ex)
# Aturan permanen: karya baru otomatis tampil paling awal. Urutan karya =
# terbaru dulu (tanggal dibuat, lalu id); folder yang baru diupdate naik ke
# posisi pertama Album Karya karena album dibangun mengikuti urutan ini, dan
# karya terbaru di dalam folder juga pertama. Badge "Baru" untuk batch upload
# terakhir (karya yang dibuat <=1 jam dari karya paling baru) + foldernya.
from datetime import datetime as _dt, timedelta as _td
def _work_ts(w):
    t = str(w.get("created") or "").replace("Z", "+00:00")
    try: return _dt.fromisoformat(t)
    except ValueError:
        try: return _dt.strptime(t[:10], "%Y-%m-%d")
        except ValueError: return _dt.min
works = sorted(works, key=lambda w: (_work_ts(w), w["id"]), reverse=True)
_latest = _work_ts(works[0]) if works else _dt.min
new_ids = {w["id"] for w in works if _latest - _work_ts(w) <= _td(hours=1)}
print("karya terbaru:", [w["title"] for w in works[:3]], "| badge Baru:", len(new_ids))
reviews_all = sorted(tables.get("reviews", []), key=lambda r: -r["id"])
reviews = [r for r in reviews_all if r["approved"] == 1][:30]

# ---------- helper ala PHP ----------
def e(s): return html.escape("" if s is None else str(s), quote=True)
def basename(p): return os.path.basename(str(p or ""))
def folio_hex(c, fb=""):
    c = str(c or "").strip()
    m = re.match(r"^#?([0-9a-fA-F]{6})$", c)
    if m: return "#" + m.group(1).lower()
    m = re.match(r"^#?([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$", c)
    if m: return ("#" + "".join(x*2 for x in m.groups())).lower()
    return fb
def folio_darken(hexv, amt=0.18):
    hexv = folio_hex(hexv, "#e9e5db"); f = 1 - amt
    return "#%02x%02x%02x" % tuple(round(int(hexv[i:i+2], 16) * f) for i in (1, 3, 5))
def thumb(file, w):
    file = basename(file); orig = "uploads/" + file
    if not file or not (SRC / orig).exists(): return orig
    for x in ("webp", "jpg", "png"):
        cand = f"uploads/t/{w}-{file}.{x}"
        if (SRC / cand).exists(): return cand
    return f"uploads/t/{w}-{file}.webp"  # akan dibuat build ini
def two_tone(s):
    p = str(s).strip().split(None, 1)
    return "<span>%s</span>%s" % (e(p[0]), f" <em>{e(p[1])}</em>" if len(p) > 1 else "")

php = (SRC / "index.php").read_text(encoding="utf-8")
# ikon ic()
icons = {}
for m in re.finditer(r"'(\w+)' => '((?:[^'\\]|\\.)*)'", php.split("function ic")[1].split("function twoTone")[0]):
    icons[m.group(1)] = m.group(2).replace("\\'", "'")
def ic(n):
    return ('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" '
            'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + icons.get(n, "") + "</svg>")

site, owner = S("site_name"), S("owner")
photo = basename(S("owner_photo"))
handle = S("id_handle", S("instagram")).lstrip("@")
roles = [r.strip() for r in S("role_words").split(",") if r.strip()]
skills = [r.strip() for r in S("skills").split(",") if r.strip()]
id_role = S("id_role", roles[0] if roles else "Creative")
status, loc = S("id_status", "SIAP MENERIMA PROYEK"), S("location", "Indonesia")
accent = S("accent", "#ff2a2d")
if not re.match(r"^#[0-9a-fA-F]{6}$", accent): accent = "#ff2a2d"
if accent.lower() == "#7c5cff": accent = "#ff2a2d"
wa = re.sub(r"\D", "", S("whatsapp")); ig = S("instagram").lstrip("@")
tt = S("tiktok").lstrip("@"); tg = S("telegram").lstrip("@")
banner = basename(S("contact_banner"))
has_banner = bool(banner) and (SRC / "uploads" / banner).exists()
banner_video = has_banner and banner.rsplit(".", 1)[-1].lower() in ("mp4", "webm")
qris = basename(S("donate_qris")); has_qris = bool(qris) and (SRC / "uploads" / qris).exists()
donate_title = S("donate_title", "Traktir kopi").strip() or "Traktir kopi"
donate_sub = S("donate_subtitle", "Dukung admin dengan nominal berapa pun").strip() or "Dukung admin dengan nominal berapa pun"
try: donate_methods = json.loads(S("donate_methods", "[]"))
except Exception: donate_methods = []
made_by = "@" + handle if handle else owner
site_w = site.split(); half = math.ceil(len(site_w) / 2)
wm1, wm2 = " ".join(site_w[:max(1, half)]), " ".join(site_w[max(1, half):])
owner_w = owner.split()
owner_last = owner_w.pop() if len(owner_w) > 1 else ""
owner_first = " ".join(owner_w)
host = "portofolioaaby.my.id"
logo_f = basename(S("logo_image"))
if logo_f and not (SRC / "uploads" / logo_f).exists(): logo_f = ""
def logo_mark(cls="lg"):
    if logo_f:
        return f'<span class="{cls} has-img"><img src="uploads/{e(logo_f)}" alt="Logo {e(site)}"></span>'
    t = S("logo_text").strip() or site[:1].upper()
    return f'<span class="{cls}">{e(t)}</span>'

albums = {}
for w in works:
    c = (w["category"] or "").strip() or "Lainnya"
    albums.setdefault(c, {"n": 0, "imgs": [], "desc": "", "cols": [], "new": False})
    if w["id"] in new_ids: albums[c]["new"] = True
    albums[c]["n"] += 1
    if len(albums[c]["imgs"]) < 3:
        albums[c]["imgs"].append(w["image"]); albums[c]["cols"].append(folio_hex(w.get("cover_color"), "#e9e5db"))
    if not albums[c]["desc"] and (w["description"] or "").strip():
        albums[c]["desc"] = w["description"].strip()

TILT = [-16, 12, -8, 15, -13, 9, -18, 11, -6, 17, -12, 7]
books = []
for i, w in enumerate(works):
    cover = folio_hex(w.get("cover_color"), "#e9e5db")
    books.append({
        "id": w["id"], "title": w["title"] or "",
        "cat": (w["category"] or "").strip() or "Lainnya",
        "desc": w["description"] or "",
        "year": str(w["created"])[:4] if w["created"] else str(YEAR),
        "sort": w["sort"], "new": w["id"] in new_ids, "img": "uploads/" + basename(w["image"]),
        "t": {str(tw): thumb(w["image"], tw) for tw in (900, 300, 200, 160, 120)},
        "cover": cover, "spine": folio_hex(w.get("spine_color"), folio_darken(cover, .18)),
        "paper": folio_hex(w.get("paper_color"), "#fbf8f1"),
        "tilt": TILT[i % 12], "seed": round(math.sin(i * 91.7) * .5 + .5, 4),
    })
cats = [{"name": n, "n": a["n"]} for n, a in albums.items()]
layout = "grid" if S("layout_default", "orbit") == "grid" else "orbit"
try: speed = float(S("orbit_speed", "1").replace(",", "."))
except ValueError: speed = 1
if speed < 0 or speed > 5: speed = 1
FOLIO = {"owner": owner, "books": books, "cats": cats, "layout": layout, "speed": speed}
n_works, n_albums = len(works), len(albums)
h1, h2 = S("hero_l1", "Porto").strip(), S("hero_l2", "Folio").strip()
hero_top = "Portofolio" if h1.lower() == "porto" and h2.lower() == "folio" else (h1 + " " + h2).strip()
hero_bot = (S("tag_a", "Graphic") + " " + S("tag_b", "Designer")).strip()

def phead(tag, title):
    return (f'<header class="phead rv"><p class="eyebrow"><span>{e(owner)}</span><b>#{e(tag)}</b>'
            f'<span>{YEAR}</span></p><h2 class="ptitle">{e(title)}<i>.</i></h2></header>')

# badge skill: ekstrak SVG asli dari index.php
def php_str_concat(expr):
    return "".join(re.findall(r"'((?:[^'\\]|\\.)*)'", expr)).replace("\\'", "'")
badge_src = php.split("function skillBadge")[1].split("function renderSkills")[0]
adobe_vars = {}
for m in re.finditer(r"\$(\w+) = ('(?:[^'\\]|\\.)*'(?:\s*\.\s*'(?:[^'\\]|\\.)*')*);", badge_src):
    adobe_vars[m.group(1)] = php_str_concat(m.group(2))
def adobe_box(bg, inner):
    return (f'<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">'
            f'<rect width="40" height="40" rx="9.5" fill="{bg}"/>{inner}</svg>')
# petakan keyword -> (svg, bar, def) dari cabang return di PHP
badge_map = []
for m in re.finditer(r"strpos\(\$k, '([^']+)'\)[^{]*\{(.*?)\n    \}", badge_src, re.S):
    kw, body = m.group(1), m.group(2)
    bar = re.search(r"'bar' => '([^']+)'", body); dfn = re.search(r"'def' => (\d+)", body)
    ab = re.search(r"\$adobeBox\('([^']+)', \$(\w+)\)", body)
    lit = re.search(r"'svg' => ('(?:[^'\\]|\\.)*'(?:\s*\.\s*'(?:[^'\\]|\\.)*')*)", body)
    if ab: svg = adobe_box(ab.group(1), adobe_vars.get(ab.group(2), ""))
    elif lit: svg = php_str_concat(lit.group(1))
    else: continue
    badge_map.append((kw, svg, bar.group(1) if bar else "var(--accent)", int(dfn.group(1)) if dfn else 88))
# cabang satu baris: if (...) return [ 'svg' => '...', ... ];
for m in re.finditer(r"strpos\(\$k, '([^']+)'\)[^\n]*return \[\s*'svg' => ('(?:[^'\\]|\\.)*'),\s*'bar' => '([^']+)', 'def' => (\d+)", badge_src):
    badge_map.append((m.group(1), php_str_concat(m.group(2)), m.group(3), int(m.group(4))))

# ikon aplikasi ASLI (bukan gambar tiruan): file di bucket Appwrite portofolioaaby.
# Photoshop/Alight Motion/CapCut/Muse = ikon aplikasi resmi (App Store),
# Illustrator = ikon produk resmi Adobe (SVG), CorelDRAW = ikon produk resmi coreldraw.com.
# Skill AI memakai ikon Muse sesuai permintaan pengguna.
REAL_SKILL_ICONS = [
    ("photoshop", "6b30b06f2d5eac37adf3"),
    ("illustrator", "6b30b06fe212585eca6f"),
    ("corel", "6b30b070c9463ff75c41"),
    ("alight", "6b30b071b16bc13a8397"),
    ("capcut", "6b30b0723d30475fdca3"),
    ("muse", "6b30b07331a0d0ec47d7"),
    ("ai agent", "6b30b07331a0d0ec47d7"),
    ("agent ai", "6b30b07331a0d0ec47d7"),
]
def skill_badge(name):
    k = name.strip().lower()
    bar = dfn = None
    for kw, svg, b, d in badge_map:
        if kw in k: bar, dfn = b, d; break
    for kw, fid in REAL_SKILL_ICONS:
        if kw in k:
            src = ("https://tor.cloud.appwrite.io/v1/storage/buckets/6b30734d00257738934c"
                   f"/files/{fid}/view?project=6b30710500153c579f77")
            img = (f'<img src="{src}" alt="Ikon {e(name.strip())}" width="42" height="42" '
                   f'loading="lazy" decoding="async" draggable="false">')
            return img, bar or "var(--accent)", dfn if dfn is not None else 88
    for kw, svg, b, d in badge_map:
        if kw in k: return svg, b, d
    abbr = re.sub(r"[^a-zA-Z0-9]", "", name)[:2].upper() or "SK"
    return (f'<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect width="40" height="40" '
            f'rx="9.5" fill="var(--ink)"/><text x="20" y="25.5" text-anchor="middle" '
            f'font-family="Inter Tight,Inter,sans-serif" font-weight="700" font-size="14.5" '
            f'fill="var(--paper)">{e(abbr)}</text></svg>', "var(--accent)", 88)

def render_skills():
    if not skills: return ""
    out = ['<div class="skills-grid">']
    for raw in skills:
        label, pct = raw, None
        m = re.match(r"^(.*?)\s*[:=\-]\s*(\d{1,3})\s*%?$", raw)
        if m: label, pct = m.group(1).strip(), max(5, min(100, int(m.group(2))))
        svg, bar, dfn = skill_badge(label)
        if pct is None: pct = dfn
        out.append(f'<div class="sk-card rv" style="--pct:{pct}%;--skc:{e(bar)}">'
                   f'<div class="sk-ico">{svg}</div><div class="sk-body">'
                   f'<div class="sk-top"><b>{e(label)}</b><span>{pct}%</span></div>'
                   f'<div class="sk-track" role="progressbar" aria-valuenow="{pct}" aria-valuemin="0" '
                   f'aria-valuemax="100" aria-label="{e(label)} {pct}%"><i class="sk-fill"></i></div>'
                   f'</div></div>')
    out.append("</div>")
    return "".join(out)

def render_gallery():
    if not books or not albums:
        return '<div class="gf-empty"><p class="muted">Belum ada karya. Tambahkan lewat panel admin.</p></div>'
    pc_units = '<span class="pc-unit"><b data-pc="d">--</b><small>Hari</small></span><span class="pc-unit"><b data-pc="h">--</b><small>Jam</small></span><span class="pc-unit"><b data-pc="m">--</b><small>Menit</small></span><span class="pc-unit"><b data-pc="s">--</b><small>Detik</small></span>'
    cd = ('<div class="promo-countdown" id="promoCountdown" role="timer" aria-live="off">'
          f'<span class="pc-badge">\u2212{PROMO["design"]}%</span>'
          '<span class="pc-head"><strong class="pc-title">'
          f'{e(PROMO["text"])}</strong>'
          f'<small class="pc-sub">Desain \u2212{PROMO["design"]}% \u00b7 Website \u2212{PROMO["web"]}% \u00b7 s.d. 31 Jan 2027</small></span>'
          f'<span class="pc-units" id="promoCountdownTime">{pc_units}</span></div>'
          if promo_active() else
          '<div class="promo-countdown" id="promoCountdown" role="timer" hidden>'
          '<span class="pc-badge"></span><span class="pc-head">'
          '<strong class="pc-title"></strong><small class="pc-sub"></small></span>'
          f'<span class="pc-units" id="promoCountdownTime">{pc_units}</span></div>')
    out = [cd + '<div class="folders-stage" id="foldersStage"><div class="gf-grid gf-albums" id="gfAlbums">']
    for ai, (cat, al) in enumerate(albums.items()):
        alb = [b for b in books if b["cat"] == cat]
        p1, p2, p3 = (alb + [None, None, None])[:3]
        out.append(f'<article class="gf-item gf-album" data-album="{e(cat)}" data-total="{al["n"]}" '
                   f'style="--delay:{min(ai*70,560)}ms" tabindex="0" role="button" '
                   f'aria-label="Buka album {e(cat)} ({al["n"]} karya)"><div class="gf-folder">'
                   + ('<span class="new-badge">Baru</span>' if al["new"] else '')
                   + f'<div class="gf-back" aria-hidden="true"><span class="gf-tab">{ai+1:02d}</span></div>'
                   f'<div class="gf-stack is-fan">')
        out.append(f'<div class="gf-poster fan-r"><img src="{e(p3["t"]["300"] or p3["img"])}" alt="{e(p3["title"])}" loading="lazy" decoding="async" draggable="false"></div>'
                   if p3 else '<span class="gf-sheet s2" aria-hidden="true"></span>')
        out.append(f'<div class="gf-poster fan-l"><img src="{e(p2["t"]["300"] or p2["img"])}" alt="{e(p2["title"])}" loading="lazy" decoding="async" draggable="false"></div>'
                   if p2 else '<span class="gf-sheet s1" aria-hidden="true"></span>')
        if p1:
            out.append(f'<div class="gf-poster"><img src="{e(p1["t"]["900"] or p1["img"])}" alt="{e(cat)}" loading="lazy" decoding="async" draggable="false"></div>')
        out.append(f'</div><div class="gf-front"><div class="gf-label">'
                   f'<strong class="gf-title">{e(cat)}</strong><small class="gf-count">{al["n"]} desain</small>' + price_label(cat,"gf-price") +
                   f'</div></div></div></article>')
    out.append('</div><div class="gf-open" id="gfAlbumView" hidden><div class="gf-open-bar">'
               f'<button type="button" class="pill sm" id="gfBack">{ic("folder")}<span>Semua Album</span></button>'
               '<div class="gf-open-meta"><strong id="gfAlbumTitle"></strong><small id="gfAlbumCount"></small></div>'
               '<div class="gf-open-price" id="gfAlbumPrice"></div></div>'
               '<div class="gp-grid" id="gfPosters">')
    for b in books:
        img900, img300 = b["t"]["900"] or b["img"], b["t"]["300"] or b["t"]["900"] or b["img"]
        out.append(f'<article class="gp-card" data-id="{e(b["id"])}" data-cat="{e(b["cat"])}" data-img="{e(b["img"])}" '
                   f'data-title="{e(b["title"])}" data-desc="{e(b["desc"])}" data-year="{e(b["year"])}" '
                   f'style="--c:{e(b["cover"])}" tabindex="0" role="button" aria-label="Lihat poster {e(b["title"])}">'
                   f'<div class="gp-frame">' + ('<span class="new-badge">Baru</span>' if b["new"] else '') + f'<img src="{e(img900)}" srcset="{e(img300)} 300w, {e(img900)} 900w" '
                   + f'sizes="(max-width:759px) 46vw, 280px" alt="{e(b["title"])}" loading="lazy" decoding="async" draggable="false"></div>'
                   f'<div class="gp-info"><b>{e(b["title"])}</b><small>{e(b["year"])}</small></div>' + price_label(b["cat"],"gp-price") + '</article>')
    out.append("</div></div></div>")
    return "".join(out)

def render_projects():
    if not projects:
        return '<p class="muted rv">Belum ada project. Tambahkan lewat panel admin.</p>'
    out = ['<div class="pj-grid">']
    for pj in projects:
        pj_host = re.sub(r"^www\.", "", urlparse(pj["url"]).hostname or "")
        pj_raw = str(pj["image"] or "")
        if pj_raw.startswith("appwrite:"):
            pj_src = ("https://tor.cloud.appwrite.io/v1/storage/buckets/6b30734d00257738934c"
                      f"/files/{e(pj_raw[9:].split('.')[0])}/view?project=6b30710500153c579f77")
            shot = f'<img src="{pj_src}" alt="Pratinjau {e(pj["title"])}" loading="lazy" decoding="async" draggable="false">'
        elif pj_raw.startswith(("http://", "https://")):
            shot = f'<img src="{e(pj_raw)}" alt="Pratinjau {e(pj["title"])}" loading="lazy" decoding="async" draggable="false">'
        elif pj_raw and (SRC / "uploads" / basename(pj_raw)).exists():
            shot = f'<img src="uploads/{e(basename(pj_raw))}" alt="{e(pj["title"])}" loading="lazy" decoding="async" draggable="false">'
        else:
            # cadangan: screenshot desktop utuh 1440x1080 (rasio sama dengan kartu)
            shot = (f'<img src="https://image.thum.io/get/width/1440/crop/1080/noanimate/{e(pj["url"])}" '
                    f'alt="Pratinjau {e(pj["title"])}" loading="lazy" decoding="async" draggable="false" class="pj-auto">')
        desc = f'<p>{e(pj["description"])}</p>' if (pj["description"] or "").strip() else ""
        out.append(f'<a class="pj-card rv" href="{e(pj["url"])}" target="_blank" rel="noopener">'
                   f'<div class="pj-shot">{shot}</div>'
                   f'<div class="pj-info"><h3>{e(pj["title"])}</h3>'
                   f'<span class="pj-host">{e(pj_host)}</span>{desc}'
                   f'<span class="pj-go">Kunjungi situs</span></div></a>')
    out.append("</div>")
    return "".join(out)

def render_reviews():
    if not reviews: return '<p class="muted">Belum ada ulasan. Jadilah yang pertama!</p>'
    out = []
    for r in reviews:
        rating = int(r["rating"])
        out.append(f'<div class="note rv"><div class="stars" aria-label="{rating} dari 5">'
                   f'{"★"*rating}{"☆"*(5-rating)}</div><p>{e(r["message"]).replace(chr(10), "<br>")}</p>'
                   f'<small>— {e(r["name"])}</small></div>')
    return "".join(out)

# Harga jasa tampil di tiap folder/kartu karya (bukan bagian beranda): setting "price_list" per baris "Nama | Harga | Estimasi | Keterangan"
# (diisi lewat panel admin; assets/settings-live.js juga memperbaruinya tanpa rebuild).
# Belum ada data harga dari pengguna -> kartu bawaan TANPA angka karangan ("Tanya harga").
# Estimasi desain 1-3 hari adalah fakta pengguna (satu desain butuh 1-3 hari).
# Harga normal Basic/Standard/Premium (kualitas sinematik menengah).
# price_list di admin = harga NORMAL saja; promo dihitung dari setting
# promo_text/promo_end/promo_design_percent/promo_web_percent oleh
# settings-live.js (countdown + coret), otomatis kembali normal saat
# promo_end lewat. Format tampil: ~normal~ promo.
DEFAULT_SERVICES = [
    ("Poster Film", "Rp35.000\u2013100.000", "1-5 hari", "Basic/Standard/Premium"),
    ("Manipulasi", "Rp25.000\u201375.000", "1-5 hari", "Basic/Standard/Premium"),
    ("Poster Promosi", "Rp25.000\u201375.000", "1-5 hari", "Basic/Standard/Premium"),
    ("Carousel Instagram", "Rp35.000\u2013100.000", "1-5 hari", "Basic/Standard/Premium"),
    ("Thumbnail", "Rp15.000\u201350.000", "1-5 hari", "Basic/Standard/Premium"),
    ("Desain Social Media", "Rp15.000\u201350.000", "1-5 hari", "Feed/Story Basic/Standard/Premium"),
    ("Pembuatan Website", "Rp500.000\u20132.000.000", "sesuai kebutuhan", "Basic/Standard/Premium"),
]
PROMO = {"text": S("promo_text", "Promo Spesial 2027"),
         "end": S("promo_end", "2027-01-31T23:59:59+07:00"),
         "design": int(re.sub(r"\D", "", S("promo_design_percent", "40")) or 0),
         "web": int(re.sub(r"\D", "", S("promo_web_percent", "30")) or 0)}
def promo_active():
    from datetime import datetime, timezone
    try: end = datetime.fromisoformat(PROMO["end"].replace("Z", "+00:00"))
    except Exception: return False
    if end.tzinfo is None: end = end.replace(tzinfo=timezone.utc)
    return PROMO["text"].strip() not in ("", "-") and datetime.now(timezone.utc) < end
def _rp(n): return "Rp" + f"{int(round(n)):,}".replace(",", ".")
def display_price(name, price):
    """Harga tampil statis: coret normal + promo bila promo aktif saat build.
    settings-live.js menghitung ulang live + mengembalikan normal saat habis."""
    m = re.match(r"~([^~]+)~", price or "")
    normal = (m.group(1) if m else price or "").strip()
    if not promo_active() or not normal: return normal
    pct = PROMO["web"] if "website" in name.lower() else PROMO["design"]
    nums = [int(x.replace(".", "")) for x in re.findall(r"[\d.]+", normal)]
    if not pct or not nums: return normal
    disc = [_rp(n * (100 - pct) / 100) for n in nums]
    promo = disc[0] + ("\u2013" + disc[1][2:] if len(disc) > 1 else "")
    return f"~{normal}~ {promo}"
def display_note(name, note):
    if not promo_active(): return note
    pct = PROMO["web"] if "website" in name.lower() else PROMO["design"]
    return f"{note} \u00b7 {PROMO['text']} \u2212{pct}% s.d. 31 Jan 2027" if pct else note
def parse_services():
    rows = []
    for line in S("price_list").splitlines():
        parts = [x.strip() for x in line.split("|")]
        if parts and parts[0]:
            rows.append(tuple((parts + ["", "", ""])[:4]))
    return rows or DEFAULT_SERVICES
def service_for(cat):
    """Jasa yang cocok untuk kategori karya (harga tampil di folder/kartu karya)."""
    c=(cat or "").lower()
    rules=[("carousel","Carousel Instagram"),("thumbnail","Thumbnail"),
           ("website","Pembuatan Website"),("web ","Pembuatan Website"),
           ("social","Desain Social Media"),("sosmed","Desain Social Media"),
           ("feed","Desain Social Media"),("story","Desain Social Media"),
           ("film","Poster Film"),("manipul","Manipulasi"),
           ("promosi","Poster Promosi"),("merch","Poster Promosi"),
           ("flyer","Poster Promosi"),("peringatan","Poster Promosi")]
    want=next((s for k,s in rules if k in c),"Poster Promosi")
    for row in parse_services():
        if row[0].lower()==want.lower(): return row
    return (want,"","1-3 hari","")
def price_html(price):
    # "~normal~ promo" -> harga normal coret kecil + harga promo besar
    if not price: return "Tanya harga"
    m = re.match(r"~([^~]+)~\s*(.*)", price)
    if m: return f"<s>{e(m.group(1))}</s><span class=\"pl-promo\">{e(m.group(2))}</span>"
    return f'<span class="pl-promo">{e(price)}</span>'
def price_label(cat, cls):
    name,price,eta,note=service_for(cat)
    price, note = display_price(name, price), display_note(name, note)
    return (f'<span class="{cls}" data-service="{e(name)}">'
            f'<b class="pl-price">{price_html(price)}</b>'
            f'<small class="pl-note">{e(note)}</small></span>')

def render_donate():
    if not has_qris and not donate_methods:
        return '<p class="dm-empty">Metode donasi belum ditambahkan. Admin dapat mengaturnya di Pengaturan → Donasi / Traktir Kopi.</p>'
    out = []
    if has_qris:
        ext = qris.rsplit(".", 1)[-1]
        dl = re.sub(r"[^a-zA-Z0-9_-]", "", site) or "donasi"
        out.append(f'<div class="dm-qris"><span class="dm-qris-lbl">Scan QRIS</span>'
                   f'<img src="uploads/{e(qris)}" alt="QRIS {e(site)}">'
                   f'<a class="pill sm" href="uploads/{e(qris)}" download="QRIS-{e(dl)}.{e(ext)}">Unduh QRIS</a></div>')
    if donate_methods:
        out.append('<div class="dm-list">')
        for dm in donate_methods:
            name, val, note = (str(dm.get(k) or "").strip() for k in ("name", "value", "note"))
            if not name and not val: continue
            is_url = bool(re.match(r"https?://", val, re.I))
            shown = re.sub(r"https?://", "", val, flags=re.I) if is_url else val
            out.append(f'<div class="dm-item"><div class="dm-info"><b>{e(name or "Donasi")}</b>')
            if val: out.append(f'<span>{e(shown)}</span>')
            if note: out.append(f'<small>{e(note)}</small>')
            out.append("</div>")
            if is_url: out.append(f'<a class="btn sm" target="_blank" rel="noopener" href="{e(val)}">Buka</a>')
            elif val: out.append(f'<button type="button" class="pill sm js-copy" data-copy="{e(val)}">{ic("copy")}<span>Salin</span></button>')
            out.append("</div>")
        out.append("</div>")
    return "".join(out)

def render_socials():
    rows = []
    if tg: rows.append(f'<a class="ct-row" target="_blank" rel="noopener" href="https://t.me/{e(tg)}"><span class="ct-ic">{ic("tg")}</span><span class="ct-txt"><b>Telegram</b> · @{e(tg)}</span></a>')
    if tt: rows.append(f'<a class="ct-row" target="_blank" rel="noopener" href="https://tiktok.com/@{e(tt)}"><span class="ct-ic">{ic("tt")}</span><span class="ct-txt"><b>TikTok</b> · @{e(tt)}</span></a>')
    if ig: rows.append(f'<a class="ct-row" target="_blank" rel="noopener" href="https://instagram.com/{e(ig)}"><span class="ct-ic">{ic("ig")}</span><span class="ct-txt"><b>Instagram</b> · @{e(ig)}</span></a>')
    if wa: rows.append(f'<a class="ct-row" target="_blank" rel="noopener" href="https://wa.me/{e(wa)}"><span class="ct-ic">{ic("wa")}</span><span class="ct-txt"><b>WhatsApp</b> · +{e(wa)}</span></a>')
    if S("email"): rows.append(f'<a class="ct-row" href="mailto:{e(S("email"))}"><span class="ct-ic">{ic("contact")}</span><span class="ct-txt"><b>Email</b> · {e(S("email"))}</span></a>')
    return "".join(rows)

# ---------- rakit index.html dari template PHP ----------
tpl = php[php.index("?><!doctype") + 2:]
def sub_block(pattern, repl, s, flags=re.S):
    s2, n = re.subn(pattern, lambda m: repl, s, count=1, flags=flags)
    assert n == 1, pattern[:80]
    return s2

# blok-blok besar dulu
tpl = sub_block(r"<\?php\s+\$musicSrc.*?\?>.*?<\?php endif; \?>", "", tpl)  # music_url kosong
tpl = sub_block(r"<\?php if \(\$hasBanner && \$bannerIsVideo\): \?>.*?<\?php endif; \?>",
    (f'<video src="uploads/{e(banner)}" poster="uploads/banner-poster.jpg" autoplay loop muted playsinline></video>'
     if banner_video else
     f'<img class="ct-live-img" src="uploads/{e(banner)}" alt="Banner {e(site)}">' if has_banner
     else '<div class="ct-banner-fallback" aria-hidden="true"></div>'), tpl)
tpl = sub_block(r"<div class=\"ct-list\">.*?</div>\s*</div>", f'<div class="ct-list">{render_socials()}</div>\n    </div>', tpl)
def slice_replace(start, end, repl, s):
    i=s.index(start); j=s.index(end, i)+len(end)
    return s[:i]+repl+s[j:]
tpl = slice_replace("<?php if (!$hasQris && !$donateMethods): ?>", "<?php endif; ?>\n  </div>",
                    render_donate()+"\n  </div>", tpl)
tpl = slice_replace("<?php if (!$projects): ?>", "<?php endif; ?>\n  </div>\n</section>",
                    render_projects()+"\n  </div>\n</section>", tpl)
tpl = slice_replace('<div class="rgrid">', "</div>\n    <form",
                    f'<div class="rgrid">{render_reviews()}</div>\n    <form', tpl)
tpl = sub_block(r"<\?php renderFolderGallery.*?\?>", render_gallery(), tpl)
_order_status = S("order_status", "Open order").strip()
if _order_status and _order_status != "-" and _order_status.lower() != "off":
    _badge = ('<p class="open-badge"><span class="ob-dot" aria-hidden="true"></span>'
              f'<span class="ob-txt">{e(_order_status)}</span></p>\n      ')
    tpl = tpl.replace('<p class="eyebrow h-eb">', _badge + '<p class="eyebrow h-eb">', 1)
tpl = sub_block(r"<\?php renderSkills.*?\?>", render_skills(), tpl)
tpl = sub_block(r"<\?php foreach \(\$navItems.*?\?>.*?<\?php endforeach; \?>",
    "".join(f'<a class="nd-item" href="#/{"" if k=="home" else k}" data-nav="{k}">{ic(k)}<span>{e(l)}</span></a>'
            for k, l in [("home","Home"),("project","Project"),("about","About"),("reviews","Reviews"),("contact","Contact")]), tpl)
tpl = sub_block(r"<\?php foreach \(\$works as \$i => \$w\): \?>.*?<\?php endforeach; \?>",
    "".join(f'<li><img src="{e(books[i]["t"]["300"])}" alt="{e(w["title"])}" loading="lazy"><b>{e(w["title"])}</b><small>{e(books[i]["cat"])}</small></li>'
            for i, w in enumerate(works)), tpl)
tpl = sub_block(r"<\?php for \(\$i = 0; \$i < 8; \$i\+\+\): \?>.*?<\?php endfor; \?>",
    "".join(f'<span>{e(status.upper())}</span><span class="tl">{logo_mark("lg")}{e(site.upper())}</span><span>✦</span>'
            f'<span class="eta-txt">{e(S("eta_text", "Estimasi pengerjaan 1-3 hari").upper())}</span><span>✦</span>'
            for _ in range(8)), tpl)
# kondisional kecil yang pasti benar/salah dengan data sekarang
tpl = tpl.replace("<?php if ($works): ?>", "").replace("<?php if ($albums): ?>", "")
tpl = re.sub(r"<\?php if \(!\$works\): \?>.*?<\?php endif; \?>", "", tpl, flags=re.S)
tpl = tpl.replace("<?php if (logo_file() !== ''): ?>", "" if logo_f else "<!--")
if not logo_f: tpl = tpl.replace("<?php endif; ?>", "-->", 1)
tpl = tpl.replace("<?php if ($wm2 !== ''): ?>", "" if wm2 else "<!--")
# foto/handle/nama belakang di ID card + avatar kontak
tpl = sub_block(r"<\?php if \(\$photo\): \?>(.*?)<\?php else: \?>.*?<\?php endif; \?>",
    (f'<img src="uploads/{e(photo)}" alt="{e(owner)}" draggable="false">' if photo
     else f'<div class="ph0">{e(owner[:1])}</div>'), tpl)
tpl = sub_block(r"<\?php if \(\$photo && is_file.*?\?>(.*?)<\?php else: \?>.*?<\?php endif; \?>",
    (f'<img src="uploads/{e(photo)}" alt="{e(owner)}">' if photo and (SRC/"uploads"/photo).exists()
     else f'<span>{e(owner[:1].upper())}</span>'), tpl)
if handle:
    tpl = tpl.replace("<?php if ($handle): ?>", "").replace("<?= e($handle) ?>", e(handle))
    tpl = tpl.replace("<?php endif; ?>", "", 1)
else:
    tpl = re.sub(r"<\?php if \(\$handle\): \?>.*?<\?php endif; \?>", "", tpl, flags=re.S)
tpl = tpl.replace("<?php if ($ownerLast): ?>", "" if owner_last else "<!--")

simple = {
    "<?= e($site) ?>": e(site), "<?= e(setting('tagline')) ?>": e(S("tagline")),
    "<?= e($books[0]['t']['900']) ?>": e(books[0]["t"]["900"]) if books else "",
    "<?= e($accent) ?>": e(accent), "<?= e(logo_file()) ?>": e(logo_f),
    "<?= logo_mark('lg') ?>": logo_mark("lg"), "<?= logo_mark('logo') ?>": logo_mark("logo"),
    "<?= e($wm1) ?>": e(wm1), "<?= e($wm2) ?>": e(wm2),
    "<?= $nWorks ?>": str(n_works), "<?= $nAlbums ?>": str(n_albums),
    "<?= e($owner) ?>": e(owner), "<?= e(setting('panel_tag', '#Portfolio')) ?>": e(S("panel_tag", "#Portfolio")),
    "<?= e($heroTop) ?>": e(hero_top), "<?= e($heroBot) ?>": e(hero_bot),
    "<?= e($status) ?>": e(status), "<?= e($idRole) ?>": e(id_role), "<?= e($loc) ?>": e(loc),
    "<?= twoTone(setting('album_title', 'Hasil desain.')) ?>": two_tone(S("album_title", "Hasil desain.")),
    "<?= twoTone(setting('about_title', 'Halo Semuanya!')) ?>": two_tone(S("about_title", "Halo Semuanya!")),
    "<?= e(mb_strimwidth(setting('about'), 0, 220, '…')) ?>":
        e(S("about")[:219] + "…" if len(S("about")) > 220 else S("about")),
    "<?= e($madeBy) ?>": e(made_by),
    "<?php phead('Project', 'Project'); ?>": phead("Project", "Project"),
    "<?php phead('About', 'About'); ?>": phead("About", "About"),
    "<?php phead('Reviews', 'Reviews'); ?>": phead("Reviews", "Reviews"),
    "<?= e(setting('project_intro', 'Website dan proyek yang pernah saya kerjakan. Klik kartu untuk membuka situsnya.')) ?>":
        e(S("project_intro", "Website dan proyek yang pernah saya kerjakan. Klik kartu untuk membuka situsnya.")),
    "<?= nl2br(e(setting('about'))) ?>": e(S("about")).replace("\n", "<br>"),
    "<?= e(str_repeat(mb_strtoupper($site) . ' ✦ ', 14)) ?>": e((site.upper() + " ✦ ") * 14),
    "<?= $year ?>": str(YEAR), "<?= e($ownerFirst) ?>": e(owner_first),
    "<?= e($ownerLast) ?>": e(owner_last), "<?= e($host) ?>": e(host),
    "<?= $handle ? '@' . e($handle) : '' ?>": ("@" + e(handle)) if handle else "",
    "<?= e(mb_strtoupper($site)) ?>": e(site.upper()),
    "<?= e($donateTitle) ?>": e(donate_title), "<?= e($donateSub) ?>": e(donate_sub),
}
for k, v in simple.items(): tpl = tpl.replace(k, v)
for name in icons: tpl = tpl.replace(f"<?= ic('{name}') ?>", ic(name))
tpl = tpl.replace("assets/folio.css?v=<?= (int)@filemtime(__DIR__ . '/assets/folio.css') ?>", "assets/folio.css?v=20261227z")
tpl = tpl.replace("assets/folio.js?v=<?= (int)@filemtime(__DIR__ . '/assets/folio.js') ?>", "assets/folio.js?v=20261227z")
FOLIO["wa"] = wa
FOLIO["services"] = [list(r) for r in parse_services()]
FOLIO["promo"] = PROMO
folio_json = json.dumps(FOLIO, ensure_ascii=False).replace("<", "\\u003c")
tpl = re.sub(r"<\?= json_encode\(\$FOLIO.*?\?>", lambda m: folio_json, tpl, flags=re.S)
tpl = tpl.replace("<?= json_encode(ic('play'), JSON_HEX_TAG) ?>", json.dumps(ic("play")))
tpl = tpl.replace("<?= json_encode(ic('pause'), JSON_HEX_TAG) ?>", json.dumps(ic("pause")))
tpl = tpl.replace('<script src="assets/folio.js?v=20261227z"></script>',
                  '<script src="assets/config.js"></script>\n<script src="assets/appwrite.js"></script>\n'
                  '<script src="assets/folio.js?v=20261227z"></script>')
tpl = tpl.replace('href="admin/"', 'href="admin.html"')
tpl = tpl.replace("<?php endif; ?>", "")

# pratinjau link (OG/Twitter) + favicon: gambar 1200x630 di bucket Appwrite
OG_IMG = ("https://tor.cloud.appwrite.io/v1/storage/buckets/6b30734d00257738934c"
          "/files/6b30a811ee44ad0f489d/view?project=6b30710500153c579f77")
tpl = re.sub(r'<meta property="og:image" content="[^"]*">',
    '<meta property="og:url" content="https://portofolioaaby.my.id/">\n'
    f'<meta property="og:site_name" content="{e(site)}">\n'
    f'<meta property="og:image" content="{OG_IMG}">\n'
    '<meta property="og:image:width" content="1200">\n'
    '<meta property="og:image:height" content="630">\n'
    f'<meta property="og:image:alt" content="{e(site)} — Portofolio">\n'
    '<meta name="twitter:card" content="summary_large_image">\n'
    f'<meta name="twitter:title" content="{e(site)} — Portofolio">\n'
    f'<meta name="twitter:description" content="{e(S("tagline"))}">\n'
    f'<meta name="twitter:image" content="{OG_IMG}">\n'
    '<link rel="canonical" href="https://portofolioaaby.my.id/">', tpl, count=1)
tpl = re.sub(r'(<link rel="icon" href="[^"]*">)',
             r'\1\n<link rel="apple-touch-icon" href="uploads/' + e(logo_f) + '">', tpl, count=1)
# penanda aset pengaturan agar assets/settings-live.js bisa menukar file
# hasil upload panel admin (logo/foto/banner/QRIS/musik) tanpa rebuild
if photo:
    tpl = tpl.replace(f'<img src="uploads/{e(photo)}"',
                      f'<img data-setting="owner_photo" src="uploads/{e(photo)}"')
if banner:
    tpl = tpl.replace(f'<video src="uploads/{e(banner)}"',
                      f'<video data-setting="contact_banner" src="uploads/{e(banner)}"')
    tpl = tpl.replace(f'<img class="ct-live-img" src="uploads/{e(banner)}"',
                      f'<img data-setting="contact_banner" class="ct-live-img" src="uploads/{e(banner)}"')
if qris:
    tpl = tpl.replace(f'<img src="uploads/{e(qris)}"',
                      f'<img data-setting="donate_qris" src="uploads/{e(qris)}"')
tpl = tpl.replace('<script src="assets/folio.js?v=20261227z"></script>',
                  '<script src="assets/folio.js?v=20261227z"></script>\n'
                  '<script src="assets/settings-live.js?v=20261227z"></script>')
# Tombol WA melayang dihapus atas permintaan pengguna; order via tombol
# "Order Sekarang" di lightbox karya.
leftovers = re.findall(r"<\?.{0,80}", tpl)
assert not leftovers, leftovers


# ---------- SEO (audit 2026-12-27): title/meta keyword, satu H1, alt, JSON-LD ----------
SEO_TITLE = "Jasa Desain Poster Film & Manipulasi \u2014 Aaby Graphic Designer"
SEO_DESC = ("Jasa desain poster film, manipulasi foto, poster promosi & carousel Instagram "
            "mulai Rp9.000 (Promo Spesial 2027, desain -40% s.d. 31 Jan 2027). Estimasi pengerjaan 1-5 hari. Order via WhatsApp.")
tpl = re.sub(r"<title>[^<]*</title>", f"<title>{e(SEO_TITLE)}</title>", tpl, count=1)
tpl = re.sub(r'<meta name="description" content="[^"]*">',
             f'<meta name="description" content="{e(SEO_DESC)}">', tpl, count=1)
tpl = re.sub(r'<meta property="og:title" content="[^"]*">',
             f'<meta property="og:title" content="{e(SEO_TITLE)}">', tpl, count=1)
tpl = re.sub(r'<meta property="og:description" content="[^"]*">',
             f'<meta property="og:description" content="{e(SEO_DESC)}">', tpl, count=1)
tpl = re.sub(r'<meta name="twitter:title" content="[^"]*">',
             f'<meta name="twitter:title" content="{e(SEO_TITLE)}">', tpl, count=1)
tpl = re.sub(r'<meta name="twitter:description" content="[^"]*">',
             f'<meta name="twitter:description" content="{e(SEO_DESC)}">', tpl, count=1)
# H1 kedua (kontak) -> p.ct-name, gaya sama via CSS tambahan di bawah
tpl = tpl.replace("<h1>AABY GRAPHIC DESIGNER</h1>",
                  '<p class="ct-name">AABY GRAPHIC DESIGNER</p>', 1)
tpl = tpl.replace('<div class="lb-photo"><img alt=""></div>',
                  '<div class="lb-photo"><img alt="Pratinjau karya desain Aaby Graphic Designer"></div>', 1)
_ld = {"@context": "https://schema.org", "@graph": [
  {"@type": "ProfessionalService", "@id": "https://portofolioaaby.my.id/#usaha",
   "name": "Aaby Graphic Designer", "url": "https://portofolioaaby.my.id/",
   "image": OG_IMG, "description": SEO_DESC, "priceRange": "Rp9.000–Rp1.400.000",
   "telephone": ("+" + wa) if wa else None, "areaServed": "ID",
   "sameAs": [f"https://instagram.com/{ig}"] if ig else [],
   "founder": {"@id": "https://portofolioaaby.my.id/#orang"},
   # harga promo Basic (Promo Spesial 2027 s.d. 31 Jan 2027); normal di folder karya
   "makesOffer": [{"@type": "Offer", "itemOffered": {"@type": "Service", "name": n},
                   "price": pr, "priceCurrency": "IDR"}
                  for n, pr in (("Poster Film", "21000"), ("Manipulasi Desain", "15000"),
                            ("Poster Promosi", "15000"), ("Carousel Instagram", "21000"),
                            ("Thumbnail", "9000"), ("Desain Social Media", "9000"),
                            ("Pembuatan Website", "350000"))]},
  {"@type": "Person", "@id": "https://portofolioaaby.my.id/#orang",
   "name": owner, "jobTitle": "Graphic Designer",
   "url": "https://portofolioaaby.my.id/",
   "sameAs": [f"https://instagram.com/{ig}"] if ig else []},
  {"@type": "FAQPage", "mainEntity": [
    {"@type": "Question", "name": "Berapa harga jasa desain di Aaby Graphic Designer?",
     "acceptedAnswer": {"@type": "Answer", "text":
       "Promo Spesial 2027 sampai 31 Januari 2027: desain diskon 40%, website diskon 30%. Harga promo Basic-Premium: poster film & carousel Rp21.000-60.000, manipulasi & poster promosi Rp15.000-45.000, thumbnail & feed/story Rp9.000-30.000, website Rp350.000-1.400.000. Setelah promo berakhir harga kembali normal."}},
    {"@type": "Question", "name": "Berapa lama estimasi pengerjaan desain?",
     "acceptedAnswer": {"@type": "Answer", "text":
       "Estimasi pengerjaan kurang lebih 1-5 hari, tergantung jenis dan kerumitan desain."}},
    {"@type": "Question", "name": "Bagaimana cara order desain?",
     "acceptedAnswer": {"@type": "Answer", "text":
       "Buka karya yang kamu suka lalu klik tombol Order Sekarang untuk chat WhatsApp, atau DM Instagram @albim.jestii."}}]}]}
_ld = json.loads(json.dumps(_ld).replace('": null', '": ""'))
if not wa: del _ld["@graph"][0]["telephone"]
tpl = tpl.replace("</head>",
    '<script type="application/ld+json">'
    + json.dumps(_ld, ensure_ascii=False).replace("<", "\\u003c")
    + "</script>\n</head>", 1)

# media dari Appwrite Storage: ganti path uploads/ lokal memakai media-map
_mm = (OUT / "assets/media-map.js").read_text(encoding="utf-8")
for _k, _v in sorted(re.findall(r'"(uploads/[^"]+)":\s*"(https://[^"]+)"', _mm),
                     key=lambda kv: -len(kv[0])):
    tpl = tpl.replace(_k, _v)

OUT.mkdir(parents=True, exist_ok=True)
(OUT / "index.html").write_text(tpl, encoding="utf-8")
(OUT / "robots.txt").write_text(
    "User-agent: *\nAllow: /\nDisallow: /admin.html\n\n"
    "Sitemap: https://portofolioaaby.my.id/sitemap.xml\n", encoding="utf-8")
(OUT / "sitemap.xml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    '  <url><loc>https://portofolioaaby.my.id/</loc>'
    '<lastmod>2026-12-27</lastmod><changefreq>weekly</changefreq>'
    '<priority>1.0</priority></url>\n</urlset>\n', encoding="utf-8")

# ---------- seed JSON ----------
seed = {
    "_meta": {"sumber": "export SQL InfinityFree 2026-12-26", "dibuat": "tools/build.py",
              "catatan": "admins/ai_usage dan setting sensitif sengaja tidak dimasukkan"},
    "settings": settings,
    "projects": tables.get("projects", []),
    "works": tables.get("works", []),
    "reviews": reviews_all,
    "messages": tables.get("messages", []),
}
(OUT / "data").mkdir(exist_ok=True)
(OUT / "data/seed.json").write_text(json.dumps(seed, ensure_ascii=False, indent=1), encoding="utf-8")

# ---------- aset & media ----------
(OUT / "assets").mkdir(exist_ok=True)
shutil.copy(SRC / "assets" / "folio.css", OUT / "assets" / "folio.css")
with open(OUT / "assets" / "folio.css", "a", encoding="utf-8") as _f:
    _f.write("\n.ct-id .ct-name{margin:0;font:700 clamp(26px,4vw,40px)/1 "
             "\"Inter Tight\",Inter,sans-serif;letter-spacing:-.035em;color:var(--ink)}\n")
    # Folder karya: teks di panel krem bawah, tidak menimpa gambar;
    # harga coret kecil + promo besar; deskripsi tier/promo hanya saat folder dibuka.
    _f.write("""
.gf-folder{aspect-ratio:270/300}
.gf-stack{bottom:40%;width:46%}
.gf-front{top:54%}
.gf-label{gap:3px}
.gf-title{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.gf-price,.gp-price{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
.pl-price{display:flex;flex-direction:column;align-items:flex-start;gap:1px}
.pl-price s{font:500 11px/1.2 Inter,sans-serif;color:var(--gf-label-sub);text-decoration:line-through}
.pl-promo{font:800 16px/1.15 "Inter Tight",sans-serif;color:var(--accent);white-space:nowrap}
.gf-price .pl-note{display:none}
.pl-note{font:500 12.5px/1.45 Inter,sans-serif;color:var(--gf-label-sub)}
.gf-open-price{flex-basis:100%}
.gf-open-price .pl-price{flex-direction:row;align-items:baseline;gap:10px}
.gf-open-price .pl-price s{font-size:13px}
.gf-open-price .pl-promo{font-size:20px}
.gf-open-price .pl-note{display:block;margin-top:4px;max-width:560px}
@media(max-width:759px){.gf-stack{width:48%;bottom:42%}.pl-promo{font-size:14px}.gf-open-price .pl-promo{font-size:18px}}
.promo-countdown{display:flex;align-items:center;gap:14px;margin:0 0 22px;padding:12px 16px;border-radius:18px;background:#201e1f;color:#fafafa;box-shadow:0 14px 30px -18px rgba(32,30,31,.55)}
.promo-countdown[hidden]{display:none}
.pc-badge{flex:none;background:linear-gradient(135deg,#54c6eb,#2f9fd8);color:#fff;font:800 15px/1 "Inter Tight",sans-serif;padding:10px 12px;border-radius:12px}
.pc-head{display:flex;flex-direction:column;gap:2px;min-width:0;margin-right:auto}
.pc-title{font:700 15px/1.2 "Inter Tight",sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-sub{font:500 12px/1.35 Inter,sans-serif;color:rgba(250,250,250,.65)}
.pc-units{display:flex;gap:6px;flex:none}
.pc-unit{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:52px;padding:7px 4px 6px;border-radius:12px;background:rgba(250,250,250,.08);box-shadow:inset 0 0 0 1px rgba(84,198,235,.35)}
.pc-unit b{font:800 19px/1 "Inter Tight",sans-serif;color:#6ed6fd;font-variant-numeric:tabular-nums}
.pc-unit small{font:600 9.5px/1 Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:rgba(250,250,250,.55)}
@media(max-width:640px){.promo-countdown{flex-wrap:wrap;gap:10px;padding:12px}.pc-units{width:100%}.pc-unit{flex:1;min-width:0}.pc-title{font-size:14px}}
@media(min-width:1000px){.wrap{width:min(1240px,calc(100% - 2 * clamp(24px,4vw,64px)))}.promo-countdown{padding:14px 20px;border-radius:20px}.pc-badge{font-size:17px;padding:12px 14px}.pc-title{font-size:17px}.pc-sub{font-size:13px}.pc-unit{min-width:64px;padding:9px 6px 8px}.pc-unit b{font-size:23px}.gf-row{gap:28px;grid-auto-columns:calc((100% - 84px)/4)}.gf-title{font-size:16px}.gp-grid{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:28px}}
.lb-actions{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:14px;flex-wrap:wrap}
.lb-order{height:46px;padding:0 24px;background:#1ebe5d;border-color:transparent;color:#fff;font-size:15px;font-weight:700;box-shadow:0 10px 24px -10px rgba(30,190,93,.8)}
.lb-order:hover{border-color:transparent;background:#17a94f}
.lb-share{width:46px;height:46px;padding:0;justify-content:center;margin-top:0}
.new-badge{position:absolute;top:8px;right:8px;z-index:3;background:var(--accent);color:#fff;font:700 11px/1 Inter,sans-serif;letter-spacing:.03em;padding:6px 10px;border-radius:99px;box-shadow:0 4px 14px -4px rgba(0,0,0,.45);pointer-events:none}
""")
# admin.css TIDAK disalin: panel admin baru sudah menyimpang dari CSS lama
# (fix [hidden]/dock/ukuran kartu); menimpanya akan menghidupkan bug lama.
folio_js = (SRC / "assets/folio.js").read_text(encoding="utf-8")
folio_js = folio_js.replace(
    "function send(fd) { return post('api.php', fd).catch(function () { return post('api.php?i=1', fd); }); }",
    "function send(fd) { return window.FolioAppwrite.submitForm(fd); } // Appwrite (lihat assets/appwrite.js)")
# deskripsi harga tampil saat folder dibuka (bukan di kartu folder)
folio_js = folio_js.replace(
    "var backBtn = $('#gfBack'), titleEl = $('#gfAlbumTitle'), countEl = $('#gfAlbumCount');",
    "var backBtn = $('#gfBack'), titleEl = $('#gfAlbumTitle'), countEl = $('#gfAlbumCount'), priceEl = $('#gfAlbumPrice');")
folio_js = folio_js.replace(
    "      if (countEl) countEl.textContent = shown + ' Karya';",
    "      if (countEl) countEl.textContent = shown + ' Karya';\n"
    "      if (priceEl) { var src = null; albumItems.forEach(function (el) { if (el.dataset.album === catName) src = $('.gf-price', el); }); priceEl.innerHTML = src ? src.innerHTML : ''; }")
# lightbox: tombol utama Order Sekarang (WA per karya+folder+harga promo), share kecil di samping
folio_js = folio_js.replace('  var lbShare = null;\n  if (lb) {\n    lbShare = D.createElement(\'button\');\n    lbShare.type = \'button\'; lbShare.className = \'pill sm lb-share\';\n    lbShare.innerHTML = \'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg><span>Bagikan karya</span>\';\n    lbShare.addEventListener(\'click\', function (e) {\n      e.stopPropagation();\n      var it = lbItems[lbIdx];\n      if (it) shareWork(it.title, it.id);\n    });\n    var lbCap = $(\'.lb-cap\', lb);\n    if (lbCap) lbCap.appendChild(lbShare);\n  }', '  /* Order WA per karya: nomor + harga promo dari settings (FOLIO.wa/services,\n     diperbarui live oleh settings-live.js dari price_list/whatsapp Appwrite) */\n  function serviceForCat(cat) {\n    var c = String(cat || \'\').toLowerCase();\n    var rules = [[\'carousel\',\'Carousel Instagram\'],[\'thumbnail\',\'Thumbnail\'],\n      [\'website\',\'Pembuatan Website\'],[\'web \',\'Pembuatan Website\'],\n      [\'social\',\'Desain Social Media\'],[\'sosmed\',\'Desain Social Media\'],\n      [\'feed\',\'Desain Social Media\'],[\'story\',\'Desain Social Media\'],\n      [\'film\',\'Poster Film\'],[\'manipul\',\'Manipulasi\'],\n      [\'promosi\',\'Poster Promosi\'],[\'merch\',\'Poster Promosi\'],\n      [\'flyer\',\'Poster Promosi\'],[\'peringatan\',\'Poster Promosi\']];\n    var want = \'Poster Promosi\';\n    for (var i = 0; i < rules.length; i++) if (c.indexOf(rules[i][0]) >= 0) { want = rules[i][1]; break; }\n    var svcs = Array.isArray(F.services) ? F.services : [];\n    for (var j = 0; j < svcs.length; j++) {\n      if (String(svcs[j][0] || \'\').toLowerCase() === want.toLowerCase()) return svcs[j];\n    }\n    return null;\n  }\n  function promoStart(price) {\n    var promo = String(price || \'\').replace(/^~[^~]+~\\s*/, \'\');\n    var m = promo.match(/Rp\\s?[\\d.]+/);\n    return m ? m[0].replace(/\\s/, \'\') : \'\';\n  }\n  function orderWork(it) {\n    var wa = String(F.wa || \'\').replace(/\\D/g, \'\');\n    if (!wa) { var f = $(\'.wa-float\'); var m = f && f.href.match(/wa\\.me\\/(\\d+)/); wa = m ? m[1] : \'\'; }\n    if (!wa || !it) return;\n    var svc = serviceForCat(it.cat);\n    var start = svc ? promoStart(svc[1]) : \'\';\n    var text = "Halo kak, saya mau order desain seperti karya \'" + (it.title || \'ini\') + "\'" +\n      (it.cat ? \' (folder \' + it.cat + \')\' : \'\') + \'.\' +\n      (start ? \' Harga \' + ((F.promo && Date.now() < Date.parse(F.promo.end)) ? \'promo \' : \'\') + \'mulai \' + start + \' ya?\' : \'\') +\n      \' Mohon info Basic/Standard/Premium.\';\n    window.open(\'https://wa.me/\' + wa + \'?text=\' + encodeURIComponent(text), \'_blank\', \'noopener\');\n  }\n  var lbShare = null, lbOrder = null;\n  if (lb) {\n    var lbActions = D.createElement(\'div\');\n    lbActions.className = \'lb-actions\';\n    lbOrder = D.createElement(\'button\');\n    lbOrder.type = \'button\'; lbOrder.className = \'pill lb-order\';\n    lbOrder.innerHTML = \'<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg><span>Order Sekarang</span>\';\n    lbOrder.addEventListener(\'click\', function (e) {\n      e.stopPropagation();\n      orderWork(lbItems[lbIdx]);\n    });\n    lbShare = D.createElement(\'button\');\n    lbShare.type = \'button\'; lbShare.className = \'pill sm lb-share\';\n    lbShare.setAttribute(\'aria-label\', \'Bagikan karya\');\n    lbShare.title = \'Bagikan karya\';\n    lbShare.innerHTML = \'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>\';\n    lbShare.addEventListener(\'click\', function (e) {\n      e.stopPropagation();\n      var it = lbItems[lbIdx];\n      if (it) shareWork(it.title, it.id);\n    });\n    lbActions.appendChild(lbOrder);\n    lbActions.appendChild(lbShare);\n    var lbCap = $(\'.lb-cap\', lb);\n    if (lbCap) lbCap.appendChild(lbActions);\n  }')
assert "Order Sekarang" in folio_js
assert "gfAlbumPrice" in folio_js
assert "api.php" not in folio_js
(OUT / "assets/folio.js").write_text(folio_js, encoding="utf-8")

used = set()
for w in works: used.add(basename(w["image"]))
for p in tables.get("projects", []):
    if p["image"] and not str(p["image"]).startswith(("appwrite:", "http://", "https://")):
        used.add(basename(p["image"]))
for f in (photo, logo_f, qris):  # banner ditangani terpisah (dikompres)
    if f: used.add(f)
(OUT / "uploads/t").mkdir(parents=True, exist_ok=True)
from PIL import Image
manifest = []
for f in sorted(used):
    src = SRC / "uploads" / f
    if not src.exists(): print("HILANG:", f); continue
    dst = OUT / "uploads" / f
    try:
        im = Image.open(src); im.load()
        if max(im.size) > 1600:
            im.thumbnail((1600, 1600), Image.LANCZOS)
        if f.lower().endswith((".jpg", ".jpeg")):
            im.convert("RGB").save(dst, quality=84, optimize=True, progressive=True)
        elif f.lower().endswith(".png"):
            im.save(dst, optimize=True)
        else:
            shutil.copy(src, dst)
    except Exception as ex:
        print("gagal optimasi", f, ex); shutil.copy(src, dst)
    manifest.append({"file": f, "bytes": dst.stat().st_size, "asal_bytes": src.stat().st_size})
# thumbnail: salin yang ada, buat yang kurang
for b in books:
    for tw, rel in b["t"].items():
        src, dst = SRC / rel, OUT / rel
        if dst.exists(): continue
        if src.exists(): shutil.copy(src, dst); continue
        orig = SRC / b["img"]
        im = Image.open(orig); im.load(); im.thumbnail((int(tw), int(tw) * 4), Image.LANCZOS)
        if im.mode in ("RGBA", "LA", "P"): im = im.convert("RGBA")
        im.save(dst, "WEBP", quality=80)
# banner: kompres 720p + poster
if banner_video:
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(SRC / "uploads" / banner),
                    "-vf", "scale=-2:720", "-c:v", "libx264", "-crf", "30", "-preset", "medium",
                    "-movflags", "+faststart", "-an", str(OUT / "uploads" / banner)], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(SRC / "uploads" / banner),
                    "-frames:v", "1", "-vf", "scale=-2:720", "-q:v", "4",
                    str(OUT / "uploads/banner-poster.jpg")], check=True)
    manifest.append({"file": banner, "bytes": (OUT / "uploads" / banner).stat().st_size,
                     "asal_bytes": (SRC / "uploads" / banner).stat().st_size})
(OUT / "data/upload-manifest.json").write_text(
    json.dumps({"bucket": "portofolioaaby", "files": manifest,
                "thumbs": sorted(str(p.relative_to(OUT)) for p in (OUT / "uploads/t").glob("*"))},
               ensure_ascii=False, indent=1), encoding="utf-8")

print(f"works={len(works)} projects={len(projects)} reviews={len(reviews)}/{len(reviews_all)} "
      f"settings={len(settings)}/{len(settings_all)} albums={n_albums}")
print("uploads MB:", round(sum(m['bytes'] for m in manifest) / 1e6, 2),
      "asal MB:", round(sum(m['asal_bytes'] for m in manifest) / 1e6, 2))
print("index.html KB:", round((OUT / 'index.html').stat().st_size / 1024))
