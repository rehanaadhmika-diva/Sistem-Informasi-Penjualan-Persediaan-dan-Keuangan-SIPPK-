-- Seed akun awal pengguna SIPPK Toko Sari Bunga pada database sippk_db.
-- Password sudah di-hash menggunakan PHP password_hash(..., PASSWORD_BCRYPT).
-- Menggunakan INSERT IGNORE agar aman dan TIDAK menimpa akun yang sudah ada.
-- Catatan: Segera ganti kata sandi bawaan setelah login pertama di lingkungan produksi.

USE sippk_db;

INSERT IGNORE INTO users (nama, email, password_hash, peran, aktif) VALUES
  (
    'Tini Kustiani',
    'pemilik@saribunga.id',
    '$2y$10$RCfUG1T6poX3GyHZuC7aA.HStO6EgjZZQA5tNlNFcCjSMvkT.d/nG',
    'Pemilik',
    1
  ),
  (
    'Fika Fajarwati',
    'admin@saribunga.id',
    '$2y$10$ayNezASy53VEdHdDrAO40.ylWGj1kMCthsUAjgP9pwoOUml.dem3W',
    'Admin',
    1
  );
