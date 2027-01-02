// Gateway QRIS sendiri: tagihan nominal unik + deteksi notifikasi DANA
// yang diteruskan MacroDroid dari HP pemilik.
// Env wajib di Vercel: APPWRITE_API_KEY (scope rows.read + rows.write),
// QRIS_NOTIFY_SECRET (teks acak panjang, sama dengan header di MacroDroid).
const crypto = require('crypto');

const AW = 'https://tor.cloud.appwrite.io/v1';
const PROJECT = '6b30710500153c579f77';
const DB = '6b30733b00301ea4a69d';
const ROWS = `${AW}/tablesdb/${DB}/tables/qris_orders/rows`;
const EXPIRE_MS = 25 * 60 * 1000;
const GRACE_MS = 5 * 60 * 1000; // notif telat sesudah expired masih diterima

async function aw(method, path, body) {
  const r = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Appwrite-Project': PROJECT,
      'X-Appwrite-Key': process.env.APPWRITE_API_KEY,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('appwrite ' + r.status);
  return data;
}

function pendingQuery() {
  const q = [
    { method: 'equal', attribute: 'status', values: ['pending'] },
    { method: 'limit', values: [100] },
  ];
  return '?' + q.map((x) => 'queries[]=' + encodeURIComponent(JSON.stringify(x))).join('&');
}

// Ambil semua nominal "Rp50.123" / "Rp 50.123,00" dari teks notifikasi.
function parseAmounts(text) {
  const out = new Set();
  const re = /rp\.?\s*([\d][\d.]*\d|\d)(?:,\d{1,2})?/gi;
  let m;
  while ((m = re.exec(text))) {
    const n = parseInt(m[1].replace(/\./g, ''), 10);
    if (n > 0) out.add(n);
  }
  return [...out];
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 10;
}


async function sendEmail(row) {
  if (!process.env.BREVO_API_KEY || !row.buyer_email) return;
  try {
    let link = null;
    if (row.work_key) {
      const q = [{ method: 'equal', attribute: 'work_key', values: [row.work_key] }, { method: 'limit', values: [1] }];
      const found = await aw('GET', `${AW}/tablesdb/${DB}/tables/work_delivery/rows?` +
        q.map((x) => 'queries[]=' + encodeURIComponent(JSON.stringify(x))).join('&'));
      if (found.rows && found.rows[0]) link = found.rows[0].link;
    }
    const rp = row.amount_total === 0 ? 'Gratis' : 'Rp' + Number(row.amount_total).toLocaleString('id-ID');
    await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
      body: JSON.stringify({
        sender: { name: 'Aaby Graphic Design', email: process.env.BREVO_SENDER || 'albimjesti.id@gmail.com' },
        to: [{ email: row.buyer_email }],
        subject: 'Pembayaran berhasil - ' + (row.note || 'pesanan kamu'),
        htmlContent: '<div style="font-family:Arial,sans-serif;color:#141414">' +
          '<h2>Pembayaran Berhasil</h2>' +
          '<p>Makasih! Pembayaran ' + rp + ' untuk <b>' + String(row.note || 'pesanan kamu').replace(/</g, '') + '</b> sudah kami terima.</p>' +
          (link ? '<p>File/link pesanan kamu:</p><p>' + link + '</p>'
                : '<p>Detail ordernya lanjut di WhatsApp ya.</p>') +
          '<p>- Aaby Graphic Design</p></div>',
      }),
    });
  } catch (e) { /* email gagal tidak menggagalkan pembayaran */ }
}

async function createOrder(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || 'x').split(',')[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ error: 'terlalu sering, tunggu sebentar' });
  if (req.body && req.body.cancel) {
    const cid = String(req.body.cancel);
    if (!/^ord[0-9a-f]{20}$/.test(cid)) return res.status(400).json({ error: 'id salah' });
    let cur;
    try { cur = await aw('GET', ROWS + '/' + cid); }
    catch (e) { return res.status(404).json({ error: 'tagihan tidak ditemukan' }); }
    if (cur.status === 'pending') {
      await aw('PATCH', ROWS + '/' + cid, { data: { status: 'cancelled' } });
      cur.status = 'cancelled';
    }
    return res.status(200).json({ id: cid, status: cur.status });
  }
  const amount = Math.floor(Number(req.body && req.body.amount));
  if (isNaN(amount) || amount < 0 || amount > 10000000) {
    return res.status(400).json({ error: 'nominal 0 sampai 10.000.000' });
  }
  const note = String((req.body && req.body.note) || '').slice(0, 120);
  const buyer_wa = String((req.body && req.body.wa) || '').replace(/[^\d+]/g, '').slice(0, 32);
  const buyer_email = String((req.body && req.body.email) || '').slice(0, 160);
  const work_key = String((req.body && req.body.work) || '').slice(0, 160);
  const now = Date.now();
  if (amount === 0 && req.body && req.body.free && work_key) {
    const id = 'ord' + crypto.randomBytes(10).toString('hex');
    const expires = new Date(now + EXPIRE_MS).toISOString();
    const row = { amount_base: 0, unique_code: 0, amount_total: 0, note,
      status: 'paid', expires_at: expires, paid_at: new Date(now).toISOString(),
      buyer_wa, buyer_email, work_key };
    await aw('POST', ROWS, { rowId: id, data: row });
    await sendEmail(row);
    return res.status(200).json({ id, amount_base: 0, unique_code: 0, amount_total: 0, expires_at: expires, status: 'paid' });
  }
  const pending = await aw('GET', ROWS + pendingQuery());
  const used = new Set(
    (pending.rows || [])
      .filter((r) => Date.parse(r.expires_at) + GRACE_MS > now)
      .map((r) => r.amount_total)
  );
  let code = 0, total = 0;
  for (let i = 0; i < 50; i++) {
    code = 1 + crypto.randomInt(999);
    total = amount + code;
    if (!used.has(total)) break;
    total = 0;
  }
  if (!total) return res.status(503).json({ error: 'tagihan lagi penuh, coba lagi' });
  const id = 'ord' + crypto.randomBytes(10).toString('hex');
  const expires = new Date(now + EXPIRE_MS).toISOString();
  await aw('POST', ROWS, {
    rowId: id,
    data: {
      amount_base: amount, unique_code: code, amount_total: total,
      note, status: 'pending', expires_at: expires, buyer_wa, buyer_email, work_key,
    },
  });
  return res.status(200).json({ id, amount_base: amount, unique_code: code, amount_total: total, expires_at: expires });
}

async function orderStatus(req, res) {
  const id = String((req.query && req.query.id) || '');
  if (!/^ord[0-9a-f]{20}$/.test(id)) return res.status(400).json({ error: 'id salah' });
  let row;
  try { row = await aw('GET', ROWS + '/' + id); }
  catch (e) { return res.status(404).json({ error: 'tagihan tidak ditemukan' }); }
  let status = row.status;
  if (status === 'pending' && Date.parse(row.expires_at) < Date.now()) status = 'expired';
  let delivery_link = null;
  if (status === 'paid' && row.work_key) {
    try {
      const q = [{ method: 'equal', attribute: 'work_key', values: [row.work_key] }, { method: 'limit', values: [1] }];
      const found = await aw('GET', `${AW}/tablesdb/${DB}/tables/work_delivery/rows?` +
        q.map((x) => 'queries[]=' + encodeURIComponent(JSON.stringify(x))).join('&'));
      if (found.rows && found.rows[0]) delivery_link = found.rows[0].link;
    } catch (e) { /* link opsional */ }
  }
  return res.status(200).json({ id, status, amount_total: row.amount_total, expires_at: row.expires_at, delivery_link });
}

async function notify(req, res) {
  if (!safeEqual(req.headers['x-qris-secret'], process.env.QRIS_NOTIFY_SECRET)) {
    return res.status(401).json({ error: 'secret salah' });
  }
  const text = typeof req.body === 'string' ? req.body
    : String((req.body && (req.body.text || req.body.notification)) || '');
  const amounts = parseAmounts(text);
  if (!amounts.length) return res.status(200).json({ ok: true, matched: null });
  const now = Date.now();
  if (amount === 0 && req.body && req.body.free && work_key) {
    const id = 'ord' + crypto.randomBytes(10).toString('hex');
    const expires = new Date(now + EXPIRE_MS).toISOString();
    const row = { amount_base: 0, unique_code: 0, amount_total: 0, note,
      status: 'paid', expires_at: expires, paid_at: new Date(now).toISOString(),
      buyer_wa, buyer_email, work_key };
    await aw('POST', ROWS, { rowId: id, data: row });
    await sendEmail(row);
    return res.status(200).json({ id, amount_base: 0, unique_code: 0, amount_total: 0, expires_at: expires, status: 'paid' });
  }
  const pending = await aw('GET', ROWS + pendingQuery());
  const row = (pending.rows || []).find(
    (r) => amounts.includes(r.amount_total) && Date.parse(r.expires_at) + GRACE_MS > now
  );
  if (!row) return res.status(200).json({ ok: true, matched: null });
  await aw('PATCH', ROWS + '/' + row.$id, {
    data: { status: 'paid', paid_at: new Date(now).toISOString(), notif_text: text.slice(0, 500) },
  });
  await sendEmail(row);
  return res.status(200).json({ ok: true, matched: row.$id });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.APPWRITE_API_KEY || !process.env.QRIS_NOTIFY_SECRET) {
    return res.status(503).json({ error: 'gateway belum dikonfigurasi' });
  }
  try {
    if (req.method === 'GET') return await orderStatus(req, res);
    if (req.method === 'POST' && req.headers['x-qris-secret'] !== undefined) return await notify(req, res);
    if (req.method === 'POST') return await createOrder(req, res);
    return res.status(405).json({ error: 'method salah' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
module.exports.parseAmounts = parseAmounts;
