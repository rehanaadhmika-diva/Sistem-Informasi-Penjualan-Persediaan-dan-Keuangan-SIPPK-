export type Jenis = "Bunga" | "Pot" | "Polybag" | "Pupuk";
export const JENIS_LIST: Jenis[] = ["Bunga", "Pot", "Polybag", "Pupuk"];

export type Peran = "Pemilik" | "Admin";
export type DataMode = "demo" | "produksi";

export interface Produk {
  id: number;
  nama: string;
  jenis: Jenis;
  hargaBeli: number;
  hargaJual: number;
  stok: number;
  stokMin: number;
}

export interface ItemTransaksi {
  produkId: number;
  nama: string;
  jenis?: Jenis;
  qty: number;
  hargaJual: number;
  hargaBeli: number;
}

export interface Transaksi {
  id: string;
  waktu: string; // ISO
  pelanggan: string;
  kasir?: string;
  items: ItemTransaksi[];
  total: number;
  bayar: number;
  kembalian: number;
  status: "Selesai" | "Dibatalkan";
  dibatalkanOleh?: string;
  waktuBatal?: string;
  alasanBatal?: string;
}

export type TipeMutasiStok = "masuk" | "keluar" | "penjualan" | "pembatalan" | "penyesuaian";

export interface MutasiStok {
  id: string;
  produkId: number;
  produkNama: string;
  jenis: Jenis;
  tipe: TipeMutasiStok;
  jumlah: number;
  stokSebelum: number;
  stokSesudah: number;
  tanggal: string; // ISO
  keterangan: string;
  oleh: string;
}

export interface User {
  email: string;
  nama: string;
  peran: Peran;
}

export interface ToastMessage {
  id: string;
  tipe: "ok" | "error" | "info" | "warn";
  teks: string;
}
