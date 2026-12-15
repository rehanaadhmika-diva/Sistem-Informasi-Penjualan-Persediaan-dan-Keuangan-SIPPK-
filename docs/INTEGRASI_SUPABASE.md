# Panduan Integrasi Supabase (SIPPK Toko Sari Bunga)

Frontend Next.js 14 telah dikonfigurasi untuk menggunakan **Supabase** (`Auth + PostgreSQL + RLS + RPC Atomik`) pada **Mode Produksi**, sementara **Mode Demo** tetap berjalan lokal di `localStorage` tanpa bercampur dengan data produksi.

## 1. Konfigurasi Environment (`.env.local`)

Pastikan `.env.local` berisi:
```env
NEXT_PUBLIC_SUPABASE_URL=https://ttpvqwjjfhvchyglxzpx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_mPSuw9Nc9i4wWJsznP80TQ_Un5eo6I1
```

## 2. Langkah Setup Database di Supabase Dashboard

1. Buka **Supabase Dashboard** → proyek Anda → **SQL Editor**.
2. Salin seluruh isi file `supabase/schema.sql`, lalu klik **Run**.
   Skema tersebut akan membuat:
   - Tabel: `profiles`, `produk`, `transaksi`, `transaksi_detail`, `mutasi_stok`
   - *Row Level Security (RLS)* dan trigger `on_auth_user_created`
   - 8 fungsi RPC atomik (`rpc_create_produk`, `rpc_update_produk`, `rpc_delete_produk`, `rpc_catat_mutasi_stok`, `rpc_simpan_transaksi`, `rpc_batalkan_transaksi`, `rpc_get_transaksi`, `rpc_get_laporan`) dengan zona waktu `Asia/Jakarta` dan proteksi HPP/Laba Rugi untuk peran `Admin`.
3. Buka **Authentication → Users → Add user** untuk membuat akun awal (centang *Auto Confirm User*):
   - Pemilik: `pemilik@saribunga.id` (trigger otomatis menetapkan peran `'Pemilik'` pada `public.profiles`)
   - Admin / Kasir: `admin@saribunga.id` (trigger otomatis menetapkan peran `'Admin'` pada `public.profiles`)
4. Untuk membuat akun tambahan dari SQL Editor setelah user ada di `auth.users`, Anda bisa memperbarui nama atau peran langsung di `public.profiles`:
   ```sql
   UPDATE public.profiles SET nama = 'Tini Kustiani', peran = 'Pemilik' WHERE email = 'pemilik@saribunga.id';
   UPDATE public.profiles SET nama = 'Fika Fajarwati', peran = 'Admin' WHERE email = 'admin@saribunga.id';
   ```

## 3. Menjalankan Aplikasi

```bash
npm run dev
```

Buka `http://localhost:3000`, pilih **Produksi (Supabase)** pada halaman `/login`, dan masuk menggunakan akun yang dibuat di Supabase Authentication.
