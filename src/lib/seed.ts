import { localDateKey } from "./format";
import { ItemTransaksi, MutasiStok, Produk, Transaksi } from "./types";

export const SEED_PRODUK: Produk[] = [
  { id: 1, nama: "Mawar Merah", jenis: "Bunga", hargaBeli: 15000, hargaJual: 25000, stok: 3, stokMin: 5 },
  { id: 2, nama: "Anggrek Bulan", jenis: "Bunga", hargaBeli: 50000, hargaJual: 75000, stok: 2, stokMin: 4 },
  { id: 3, nama: "Pot Keramik S", jenis: "Pot", hargaBeli: 10000, hargaJual: 18000, stok: 12, stokMin: 5 },
  { id: 4, nama: "Polybag 20cm", jenis: "Polybag", hargaBeli: 1500, hargaJual: 3000, stok: 40, stokMin: 10 },
  { id: 5, nama: "Pupuk Cair", jenis: "Pupuk", hargaBeli: 8000, hargaJual: 15000, stok: 4, stokMin: 6 },
  { id: 6, nama: "Melati", jenis: "Bunga", hargaBeli: 18000, hargaJual: 30000, stok: 15, stokMin: 5 },
  { id: 7, nama: "Bunga Matahari", jenis: "Bunga", hargaBeli: 16000, hargaJual: 28000, stok: 8, stokMin: 5 },
  { id: 8, nama: "Krisan", jenis: "Bunga", hargaBeli: 20000, hargaJual: 35000, stok: 10, stokMin: 5 },
  { id: 9, nama: "Tulip", jenis: "Bunga", hargaBeli: 24000, hargaJual: 40000, stok: 9, stokMin: 4 },
  { id: 10, nama: "Pot Plastik", jenis: "Pot", hargaBeli: 2500, hargaJual: 5000, stok: 30, stokMin: 10 },
  { id: 11, nama: "Polybag 30cm", jenis: "Polybag", hargaBeli: 2500, hargaJual: 5000, stok: 25, stokMin: 10 },
  { id: 12, nama: "Pupuk Organik", jenis: "Pupuk", hargaBeli: 6000, hargaJual: 12000, stok: 18, stokMin: 6 },
];

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PELANGGAN = ["Pelanggan Walk-in", "Pelanggan Walk-in", "Toko Bunga Jaya", "Bunga Indah", "Pelanggan Walk-in"];

/** Membuat data transaksi demo 30 hari terakhir (hanya untuk mode demo). */
export function buatTransaksiContoh(now = new Date()): Transaksi[] {
  const rnd = mulberry32(2026);
  const hasil: Transaksi[] = [];
  for (let d = 29; d >= 0; d--) {
    const hari = new Date(now);
    hari.setDate(now.getDate() - d);
    const banyak = 3 + Math.floor(rnd() * 6);
    let urutHari = 0;
    for (let i = 0; i < banyak; i++) {
      const waktu = new Date(hari);
      waktu.setHours(8 + Math.floor(rnd() * 10), Math.floor(rnd() * 60), 0, 0);
      if (waktu > now) continue;
      const jmlItem = 1 + Math.floor(rnd() * 3);
      const items: ItemTransaksi[] = [];
      for (let k = 0; k < jmlItem; k++) {
        const p = SEED_PRODUK[Math.floor(rnd() * SEED_PRODUK.length)];
        if (items.some((x) => x.produkId === p.id)) continue;
        items.push({
          produkId: p.id,
          nama: p.nama,
          jenis: p.jenis,
          qty: 1 + Math.floor(rnd() * 3),
          hargaJual: p.hargaJual,
          hargaBeli: p.hargaBeli,
        });
      }
      if (items.length === 0) continue;
      urutHari += 1;
      const total = items.reduce((s, x) => s + x.qty * x.hargaJual, 0);
      const bayar = Math.ceil(total / 5000) * 5000;
      const tgl = localDateKey(waktu);
      hasil.push({
        id: `TRX-${tgl}-${String(urutHari).padStart(3, "0")}`,
        waktu: waktu.toISOString(),
        pelanggan: PELANGGAN[Math.floor(rnd() * PELANGGAN.length)],
        kasir: "Fika Fajarwati",
        items,
        total,
        bayar,
        kembalian: bayar - total,
        status: "Selesai",
      });
    }
  }
  return hasil.sort((a, b) => a.waktu.localeCompare(b.waktu));
}

/** Membuat contoh riwayat mutasi stok untuk mode demo. */
export function buatMutasiContoh(now = new Date()): MutasiStok[] {
  const d1 = new Date(now);
  d1.setDate(now.getDate() - 2);
  d1.setHours(8, 30, 0, 0);

  const d2 = new Date(now);
  d2.setDate(now.getDate() - 1);
  d2.setHours(9, 15, 0, 0);

  const d3 = new Date(now);
  d3.setHours(8, 10, 0, 0);

  return [
    {
      id: "MUT-DEMO-001",
      produkId: 6,
      produkNama: "Melati",
      jenis: "Bunga",
      tipe: "masuk",
      jumlah: 10,
      stokSebelum: 5,
      stokSesudah: 15,
      tanggal: d1.toISOString(),
      keterangan: "Pembelian rutin supplier pagi",
      oleh: "Fika Fajarwati",
    },
    {
      id: "MUT-DEMO-002",
      produkId: 1,
      produkNama: "Mawar Merah",
      jenis: "Bunga",
      tipe: "keluar",
      jumlah: -2,
      stokSebelum: 5,
      stokSesudah: 3,
      tanggal: d2.toISOString(),
      keterangan: "Bunga layu / tidak layak jual",
      oleh: "Fika Fajarwati",
    },
    {
      id: "MUT-DEMO-003",
      produkId: 3,
      produkNama: "Pot Keramik S",
      jenis: "Pot",
      tipe: "masuk",
      jumlah: 6,
      stokSebelum: 6,
      stokSesudah: 12,
      tanggal: d3.toISOString(),
      keterangan: "Restok pot keramik mingguan",
      oleh: "Tini Kustiani",
    },
  ];
}

/** Akun demo (hanya untuk mode simulasi frontend; autentikasi produksi di backend PHP). */
export const AKUN_DEMO = [
  { email: "pemilik@saribunga.id", password: "pemilik123", nama: "Tini Kustiani", peran: "Pemilik" as const },
  { email: "admin@saribunga.id", password: "admin123", nama: "Fika Fajarwati", peran: "Admin" as const },
];
