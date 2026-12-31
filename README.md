# Portofolio Aaby — versi Vercel + Appwrite

Live: https://portofolioaaby.my.id

Rombakan statis dari website PHP+MySQL di InfinityFree (portofolioaaby.my.id).
Tampilan, CSS (`assets/folio.css`, `assets/admin.css`) dan JS publik (`assets/folio.js`)
memakai file asli; halaman dirender dari data export SQL oleh `tools/build.py`.

## Struktur
- `index.html` — halaman publik (Home/Project/About/Reviews/Contact), data seed tertanam
- `admin.html` + `assets/admin-app.js` — panel admin (login Appwrite Auth, CRUD karya/project,
  moderasi ulasan, pesan, pengaturan, upload ke bucket)
- `assets/config.js` — **satu-satunya tempat konfigurasi Appwrite**
- `assets/appwrite.js` — lapisan REST Appwrite (form publik + admin)
- `data/seed.json` — data hasil ekstrak SQL (tanpa tabel admins/ai_usage, tanpa setting
  sensitif `ai_key_*` dll)
- `data/upload-manifest.json` — daftar file untuk bucket `portofolioaaby`
- Media (gambar/thumbnail/banner) dimuat dari Appwrite Storage publik, dipetakan di `assets/media-map.js`; folder `uploads/` lokal tidak ikut ke repo
- `tools/build.py` — render ulang index.html + seed + media dari sumber PHP/SQL asli
- `tools/import-seed.mjs` — buat database/collection/bucket di Appwrite + import seed + upload file

## Status sambungan Appwrite
Belum tersambung: `assets/config.js` masih `enabled:false`, `databaseId:""`.
Situs tetap jalan penuh dari data seed; form kontak/ulasan menampilkan pesan sopan;
panel admin menampilkan pratinjau read-only dari seed.

Untuk menyambungkan:
1. Buat API key di Appwrite Console (project `aaby-storage`) dengan scope databases,
   collections, attributes, documents, buckets, files.
2. `APPWRITE_API_KEY=xxxx node tools/import-seed.mjs`
3. Isi `databaseId:"portofolioaaby"` dan `enabled:true` di `assets/config.js`.
4. Buat user admin di Console > Auth, lalu **matikan pendaftaran publik**
   (Auth > Settings) supaya hanya admin yang bisa menulis.
5. Deploy ulang.

Catatan: halaman publik dirender statis dari seed, jadi edit lewat panel admin tersimpan
di Appwrite tetapi baru tampil setelah `tools/build.py` dijalankan ulang (atau live-data
diaktifkan nanti). Form kontak/ulasan langsung masuk Appwrite begitu `enabled:true`.

## Deploy (saran)
Repo GitHub baru (mis. `aaby334/portofolioaaby`) → import ke Vercel (framework: Other,
tanpa build command, output root) → cek di subdomain `*.vercel.app` → baru arahkan
domain `portofolioaaby.my.id` (DNS di Cloudflare) ke Vercel. Website lama tetap hidup
selama proses. Repo hanya berisi file teks ±0,5MB; media dari Appwrite.
