#!/usr/bin/env node
/* Import data/seed.json + uploads/ ke Appwrite project aaby-storage.
   Butuh API key server (scope: databases.*, collections.*, attributes.*, documents.*,
   buckets.*, files.*) — buat di Appwrite Console > project aaby-storage > API keys.
   Jalankan:  APPWRITE_API_KEY=xxxx node tools/import-seed.mjs
   Script idempoten sebisa mungkin: database/collection/bucket yang sudah ada dipakai lagi,
   dokumen seed dilewati kalau collection sudah berisi.
   Setelah selesai: isi databaseId di assets/config.js dan set enabled:true.
   PENTING: matikan pendaftaran publik (Console > Auth > Settings > disable sign-ups)
   supaya hanya akun admin yang bisa menulis; lalu buat user admin di Console > Auth. */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENDPOINT = process.env.APPWRITE_ENDPOINT || "https://tor.cloud.appwrite.io/v1";
const PROJECT = process.env.APPWRITE_PROJECT_ID || "6b30710500153c579f77";
const KEY = process.env.APPWRITE_API_KEY;
if (!KEY) { console.error("Set APPWRITE_API_KEY dulu."); process.exit(1); }

async function req(method, path, body, isForm = false) {
  const opt = { method, headers: { "X-Appwrite-Project": PROJECT, "X-Appwrite-Key": KEY } };
  if (body !== undefined) {
    if (isForm) opt.body = body;
    else { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  }
  const r = await fetch(ENDPOINT + path, opt);
  const t = await r.text();
  let j = null; try { j = t ? JSON.parse(t) : null; } catch {}
  if (!r.ok) { const e = new Error(`${method} ${path} -> ${r.status} ${j?.message || t}`); e.status = r.status; throw e; }
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DB_ID = "portofolioaaby";
const COLLECTIONS = {
  works: {
    permissions: ['read("any")', 'create("users")', 'update("users")', 'delete("users")'],
    attrs: [["title","string",150,true],["category","string",120,false],["description","string",5000,false],
            ["image","string",255,false],["sort","integer",null,false],["cover_color","string",16,false],
            ["spine_color","string",16,false],["paper_color","string",16,false],["legacy_id","integer",null,false]]
  },
  projects: {
    permissions: ['read("any")', 'create("users")', 'update("users")', 'delete("users")'],
    attrs: [["title","string",150,true],["url","string",500,true],["description","string",5000,false],
            ["image","string",255,false],["sort","integer",null,false],["visible","boolean",null,false],
            ["legacy_id","integer",null,false]]
  },
  reviews: {
    permissions: ['read("users")', 'create("any")', 'update("users")', 'delete("users")'],
    attrs: [["name","string",80,true],["rating","integer",null,false],["message","string",2000,true],
            ["approved","boolean",null,false],["legacy_id","integer",null,false]]
  },
  messages: {
    permissions: ['read("users")', 'create("any")', 'update("users")', 'delete("users")'],
    attrs: [["kind","string",40,false],["name","string",80,true],["email","string",120,false],
            ["message","string",2000,true]]
  },
  settings: {
    permissions: ['read("any")', 'create("users")', 'update("users")', 'delete("users")'],
    attrs: [["k","string",120,true],["v","string",10000,false]]
  }
};

async function ensureDatabase() {
  try { await req("GET", `/databases/${DB_ID}`); console.log("database sudah ada:", DB_ID); }
  catch (e) {
    if (e.status !== 404) throw e;
    await req("POST", "/databases", { databaseId: DB_ID, name: "Portofolio Aaby" });
    console.log("database dibuat:", DB_ID);
  }
}
async function ensureCollection(id, def) {
  try { await req("GET", `/databases/${DB_ID}/collections/${id}`); console.log("collection sudah ada:", id); return; }
  catch (e) { if (e.status !== 404) throw e; }
  await req("POST", `/databases/${DB_ID}/collections`,
    { collectionId: id, name: id, permissions: def.permissions, documentSecurity: false });
  for (const [key, type, size, required] of def.attrs) {
    const body = { key, required, array: false };
    if (type === "string") body.size = size;
    if (!required && type === "boolean") body.default = false;
    if (!required && type === "integer") body.default = 0;
    await req("POST", `/databases/${DB_ID}/collections/${id}/attributes/${type}`, body);
  }
  // tunggu atribut tersedia
  for (let i = 0; i < 30; i++) {
    const c = await req("GET", `/databases/${DB_ID}/collections/${id}`);
    if (c.attributes.every((a) => a.status === "available")) break;
    await sleep(1000);
  }
  console.log("collection dibuat:", id);
}
async function importDocs(col, docs, map) {
  const existing = await req("GET", `/databases/${DB_ID}/collections/${col}/documents?queries[]=${encodeURIComponent("limit(1)")}`);
  if (existing.total > 0) { console.log(`${col}: sudah berisi ${existing.total}, import dilewati`); return; }
  for (const d of docs) {
    await req("POST", `/databases/${DB_ID}/collections/${col}/documents`,
      { documentId: "unique()", data: map(d) });
  }
  console.log(`${col}: ${docs.length} dokumen diimport`);
}
async function ensureBucketAndUpload() {
  const bucketId = "portofolioaaby";
  try { await req("GET", `/storage/buckets/${bucketId}`); console.log("bucket sudah ada:", bucketId); }
  catch (e) {
    if (e.status !== 404) throw e;
    await req("POST", "/storage/buckets", {
      bucketId, name: "Portofolio Aaby", permissions: ['read("any")', 'create("users")', 'update("users")', 'delete("users")'],
      fileSecurity: false, maximumFileSize: 50 * 1024 * 1024,
      allowedFileExtensions: ["jpg", "jpeg", "png", "webp", "gif", "mp4", "webm"]
    });
    console.log("bucket dibuat:", bucketId);
  }
  const manifest = JSON.parse(readFileSync(join(ROOT, "data/upload-manifest.json"), "utf8"));
  const files = [...manifest.files.map((f) => "uploads/" + f.file), ...manifest.thumbs];
  let up = 0;
  for (const rel of files) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) continue;
    const fd = new FormData();
    fd.append("fileId", "unique()");
    fd.append("file", new Blob([readFileSync(p)]), rel.replaceAll("/", "__"));
    await req("POST", `/storage/buckets/${bucketId}/files`, fd, true);
    up++;
  }
  console.log(`storage: ${up} file diupload ke bucket ${bucketId} (nama file memakai __ sebagai pengganti /)`);
}

const seed = JSON.parse(readFileSync(join(ROOT, "data/seed.json"), "utf8"));
await ensureDatabase();
for (const [id, def] of Object.entries(COLLECTIONS)) await ensureCollection(id, def);
await importDocs("works", seed.works, (w) => ({
  title: w.title, category: w.category || "", description: w.description || "",
  image: (w.image || "").split("/").pop(), sort: w.sort || 0,
  cover_color: w.cover_color || "", spine_color: w.spine_color || "",
  paper_color: w.paper_color || "", legacy_id: w.id }));
await importDocs("projects", seed.projects, (p) => ({
  title: p.title, url: p.url, description: p.description || "",
  image: (p.image || "").split("/").pop(), sort: p.sort || 0,
  visible: !!p.visible, legacy_id: p.id }));
await importDocs("reviews", seed.reviews, (r) => ({
  name: r.name, rating: r.rating || 5, message: r.message,
  approved: !!r.approved, legacy_id: r.id }));
await importDocs("messages", seed.messages, (m) => ({
  kind: m.kind || "contact", name: m.name, email: m.email || "", message: m.message }));
await importDocs("settings", Object.entries(seed.settings).map(([k, v]) => ({ k, v })),
  (s) => ({ k: s.k, v: String(s.v ?? "") }));
await ensureBucketAndUpload();
console.log(`\nSelesai. Isi assets/config.js: databaseId:"${DB_ID}", enabled:true`);
