# Arsitektur Integrasi Backend PHP & MySQL (SIPPK Toko Sari Bunga)

Dokumen ini menjelaskan arsitektur backend PHP native + MySQL yang disiapkan untuk menghubungkan frontend Next.js 14 dengan database produksi Toko Sari Bunga, tanpa data karangan dan sesuai batasan MVP (tanpa barcode, tanpa pembayaran digital, tanpa fitur member).

## 1. Struktur File

- `database/schema.sql`: Skema tabel MySQL (`users`, `produk`, `transaksi`, `transaksi_detail`, `mutasi_stok`) dengan `InnoDB`, foreign key, dan indeks.
- `database/seed.sql`: Contoh template akun awal (`Pemilik` dan `Admin`) menggunakan placeholder `password_hash()`.
- `backend-php/config/database.php`: Koneksi PDO MySQL terpusat (`getDb()`).
- `backend-php/helpers/http.php`: Helper JSON response, CORS, token HMAC Bearer (`issueToken`, `requireAuth`), dan validasi peran (`requireRole`).
- `backend-php/api/auth.php`: Login (`POST ?action=login`) & cek profil (`GET ?action=me`).
- `backend-php/api/produk.php`: CRUD produk & kategori (`Bunga`, `Pot`, `Polybag`, `Pupuk`); `DELETE` dibatasi hanya untuk `Pemilik`.
- `backend-php/api/stok.php`: Daftar riwayat mutasi stok (`GET`) dan pencatatan stok masuk/keluar (`POST`) dengan row lock (`FOR UPDATE`).
- `backend-php/api/transaksi.php`: Riwayat POS (`GET`), simpan transaksi multi-item tunai (`POST`) secara atomik (`BEGIN`/`COMMIT`), dan pembatalan transaksi (`POST ?action=batal`) yang mengembalikan stok produk.
- `backend-php/api/laporan.php`: Rekap penjualan periode (`dari`–`sampai`); kolom `harga_beli` (HPP) hanya dikirim untuk peran `Pemilik`.
- `src/lib/api.ts`: Adapter REST client TypeScript siap pakai untuk frontend Next.js.

## 2. Kontrak Endpoint API

| Modul | Method & Path | Peran | Deskripsi |
| --- | --- | --- | --- |
| Auth | `POST /api/auth.php?action=login` | Publik | Verifikasi email + password (`password_verify`), mengembalikan `user` + `token`. |
| Auth | `GET /api/auth.php?action=me` | Semua | Validasi token sesi aktif. |
| Produk | `GET /api/produk.php` | Semua | Daftar produk aktif beserta stok & stok minimum. |
| Produk | `POST /api/produk.php` | Admin, Pemilik | Tambah produk baru + catat stok awal ke `mutasi_stok`. |
| Produk | `PUT /api/produk.php` | Admin, Pemilik | Edit produk + catat `penyesuaian` jika stok berubah. |
| Produk | `DELETE /api/produk.php?id=...` | **Pemilik** | Soft-delete produk (`aktif = 0`). |
| Stok | `GET /api/stok.php` | Admin, Pemilik | Riwayat mutasi stok (`masuk`, `keluar`, `penjualan`, `pembatalan`, `penyesuaian`). |
| Stok | `POST /api/stok.php` | Admin, Pemilik | Catat stok masuk atau stok keluar dengan validasi stok cukup. |
| POS | `GET /api/transaksi.php` | Admin, Pemilik | Daftar transaksi beserta detail itemnya. |
| POS | `POST /api/transaksi.php` | Admin, Pemilik | Simpan transaksi tunai, generate `TRX-YYYYMMDD-XXX`, kurangi stok, catat mutasi. |
| POS | `POST /api/transaksi.php?action=batal` | Admin, Pemilik | Ubah status ke `Dibatalkan`, kembalikan stok, catat mutasi `pembatalan`. |
| Laporan | `GET /api/laporan.php?dari=...&sampai=...` | Admin, Pemilik | Laporan periode; HPP (`hargaBeli`) disamarkan (`0`) jika peran `Admin`. |

## 3. Langkah Menjalankan Integrasi Lokal

1. Import `database/schema.sql` ke MySQL, lalu isi akun dengan hash `password_hash()` (lihat `database/seed.sql`).
2. Jalankan backend PHP dari folder `backend-php`:
   ```bash
   php -S localhost:8000 -t backend-php
   ```
3. Salin `.env.example` menjadi `.env.local` di root proyek Next.js:
   ```env
   NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api
   ```
4. Pada `src/lib/store.tsx`, sambungkan pemanggilan `apiClient` (`src/lib/api.ts`) saat `isRemoteApiEnabled()` bernilai `true` untuk menggantikan persistensi `localStorage` pada Mode Data Nyata (Produksi).
