const B = "https://tor.cloud.appwrite.io/v1/storage/buckets/6b30734d00257738934c/files/";
const Q = "/view?project=6b30710500153c579f77";
const PAGES = {
  "/donasi": ["Bayar atau Donasi via QRIS — Aaby Graphic Design",
    "Scan QRIS, nominal terkunci, status pembayaran tercek otomatis. Terima kasih sudah mendukung Aaby Graphic Design.",
    B + "6b307555878fa6a54c02" + Q],
  "/keranjang": ["Keranjang Saya — Aaby Graphic Design",
    "Karya pilihanmu di Aaby Graphic Design. Centang yang mau diorder, lalu checkout dan bayar via QRIS atau e-wallet.",
    B + "6b3135f0dfcaa1ff2673" + Q],
  "/karya": ["Hasil Karya — Aaby Graphic Design",
    "34 karya desain: poster film, manipulasi, poster promosi, dan lainnya. Promo Spesial 2027 diskon 40% sampai 31 Januari 2027.",
    B + "6b3135ef7009fc5a1406" + Q],
  "/about": ["Tentang Aaby — Graphic Designer",
    "Kenalan dengan Aaby Graphic Design: jasa desain poster film, manipulasi foto, dan poster promosi.",
    B + "6b307532744d0f9ff909" + Q],
  "/project": ["Project — Aaby Graphic Design",
    "Project website dan karya pilihan Aaby Graphic Design.",
    B + "6b307547bfb18c4a1092" + Q],
  "/reviews": ["Ulasan Pengunjung — Aaby Graphic Design",
    "Kata mereka tentang jasa desain Aaby Graphic Design.",
    B + "6b3075530b37128384ba" + Q],
  "/contact": ["Hubungi Aaby Graphic Design",
    "Order jasa desain poster film, manipulasi, dan poster promosi. Estimasi pengerjaan 1-5 hari.",
    B + "6b30a811ee44ad0f489d" + Q]
};
export const config = { matcher: ["/donasi", "/keranjang", "/karya", "/about", "/project", "/reviews", "/contact"] };
export default async function middleware(req) {
  const url = new URL(req.url);
  const page = PAGES[url.pathname];
  if (!page) return;
  const res = await fetch(new URL("/", url.origin));
  let html = await res.text();
  const [title, desc, img] = page;
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  html = html
    .replace(/(<meta property="og:title" content=")[^"]*(")/, "$1" + esc(title) + "$2")
    .replace(/(<meta property="og:description" content=")[^"]*(")/, "$1" + esc(desc) + "$2")
    .replace(/(<meta property="og:url" content=")[^"]*(")/, "$1" + esc(url.href) + "$2")
    .replace(/(<meta property="og:image" content=")[^"]*(")/, "$1" + esc(img) + "$2")
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, "$1" + esc(title) + "$2")
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, "$1" + esc(desc) + "$2")
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/, "$1" + esc(img) + "$2")
    .replace(/<title>[^<]*<\/title>/, "<title>" + esc(title) + "</title>");
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
