/* Konfigurasi Appwrite — SATU tempat untuk semua sambungan.
   Database TablesDB "portofolioaaby" + bucket media sudah terisi data seed
   (impor 2026-12-27). Selama enabled:false, situs tampil dari data seed statis
   dan form kontak/ulasan gagal dengan pesan sopan. */
window.APPWRITE_CONFIG = {
  enabled: true,
  endpoint: "https://tor.cloud.appwrite.io/v1",
  projectId: "6b30710500153c579f77",
  databaseId: "6b30733b00301ea4a69d",
  collections: {
    works: "works",
    projects: "projects",
    reviews: "reviews",
    reviewsInbox: "reviews_inbox",
    messages: "messages",
    settings: "settings",
    workDelivery: "work_delivery",
    qrisOrders: "qris_orders"
  },
  bucketId: "6b30734d00257738934c"
};
