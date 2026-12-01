<<<<<<< HEAD
# SIPPK Frontend (Next.js)

Frontend Sistem Informasi Penjualan, Persediaan, dan Keuangan (SIPPK) untuk Toko Sari Bunga.
Dibuat dengan Next.js 14 (App Router) + TypeScript, tanpa library UI tambahan.

## Menjalankan

```bash
npm install
npm run dev     # http://localhost:3000
npm run build && npm start
```

## Desain

Tampilan mengikuti desain Stitch "Botanical Retail Commerce" (Plus Jakarta Sans, hijau hutan `#1b4332`,
kartu putih berbingkai tipis). Token warna ada di `src/app/globals.css`, ikon inline SVG di `src/components/Icon.tsx`.
Fitur pada desain di luar cakupan proposal (member/diskon, QRIS/transfer, jadwal kirim, spoilage, SKU/barcode) sengaja tidak dibuat.
Font dimuat dari Google Fonts, jadi perlu koneksi internet; tanpa itu tampil dengan font sistem.

## Akun demo

| Peran   | Email                 | Kata sandi  |
|---------|-----------------------|-------------|
| Admin   | admin@saribunga.id    | admin123    |
| Pemilik | pemilik@saribunga.id  | pemilik123  |

## Halaman dan user story

| Halaman      | Rute         | User story                          |
|--------------|--------------|-------------------------------------|
| Login        | `/login`     | US-01                               |
| Beranda      | `/beranda`   | US-12 (stok menipis), ringkasan     |
| Transaksi    | `/transaksi` | US-03, 04, 05, 06, 07, 11, 14       |
| Stok/Produk  | `/stok`      | US-02, 08, 12, 13                   |
| Laporan      | `/laporan`   | US-09, 10, 15                       |

## Catatan penting

- Data masih **simulasi di browser** (localStorage) lewat `src/lib/store.tsx`; data contoh dibuat di `src/lib/seed.ts`.
- Login saat ini hanya pengecekan akun demo. Autentikasi, hash kata sandi, dan basis data MySQL tetap dikerjakan di backend PHP.
- Untuk menghubungkan ke backend, ganti fungsi di `store.tsx` (login, tambahProduk, simpanTransaksi, dst.) dengan pemanggilan `fetch` ke API PHP; komponen halaman tidak perlu banyak berubah.
- Ekspor PDF memakai dialog cetak browser (Simpan sebagai PDF); ekspor Excel menghasilkan file CSV.
=======
# Sistem-Informasi-Penjualan-Persediaan-dan-Keuangan-SIPPK-
Sistem Kasir Berbasis Web dengan Fitur Pencatatan Transaksi, Manajemen Stok, dan Laporan Keuangan  
>>>>>>> origin/main
