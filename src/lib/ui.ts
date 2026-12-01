import { ItemTransaksi, Jenis, Produk, TipeMutasiStok, Transaksi } from "./types";

export const WARNA_JENIS: Record<Jenis, string> = {
  Bunga: "#1b4332",
  Pot: "#2d6a4f",
  Polybag: "#52b788",
  Pupuk: "#f4a261",
};

export const EMOJI: Record<Jenis, string> = { Bunga: "🌸", Pot: "🪴", Polybag: "🛍️", Pupuk: "🧪" };

export type StatusStok = "aman" | "menipis" | "habis";

export const statusStok = (p: Produk): StatusStok =>
  p.stok <= 0 ? "habis" : p.stok <= p.stokMin ? "menipis" : "aman";

export const isStokKritis = (p: Produk): boolean => statusStok(p) !== "aman";

export const itemJenis = (item: ItemTransaksi, produk: Produk[]): Jenis =>
  item.jenis ?? produk.find((p) => p.id === item.produkId)?.jenis ?? "Bunga";

export const modalTrx = (t: Transaksi) => t.items.reduce((s, i) => s + i.hargaBeli * i.qty, 0);
export const labaTrx = (t: Transaksi) => t.total - modalTrx(t);
export const qtyTrx = (t: Transaksi) => t.items.reduce((s, i) => s + i.qty, 0);
export const labaItem = (i: ItemTransaksi) => (i.hargaJual - i.hargaBeli) * i.qty;

export const sameDay = (iso: string | Date, d: Date) => new Date(iso).toDateString() === d.toDateString();

export const namaDepan = (nama?: string) => (nama ? nama.split(" ")[0] : "");
export const inisial = (nama?: string) =>
  (nama ?? "")
    .split(" ")
    .filter(Boolean)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export const LABEL_MUTASI: Record<TipeMutasiStok, string> = {
  masuk: "Stok Masuk",
  keluar: "Stok Keluar",
  penjualan: "Penjualan POS",
  pembatalan: "Batal Transaksi",
  penyesuaian: "Penyesuaian",
};
