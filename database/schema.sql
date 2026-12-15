-- Skema Database MySQL untuk SIPPK Toko Sari Bunga
-- Database: sippk_db (XAMPP / MariaDB / MySQL InnoDB)
-- Mendukung autentikasi RBAC (Pemilik/Admin), produk & kategori (Bunga/Pot/Polybag/Pupuk),
-- mutasi stok masuk/keluar/penjualan/pembatalan/penyesuaian, transaksi POS tunai, dan laporan keuangan.

CREATE DATABASE IF NOT EXISTS sippk_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sippk_db;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(120) NOT NULL,
  email VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  peran ENUM('Pemilik', 'Admin') NOT NULL DEFAULT 'Admin',
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS produk (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(150) NOT NULL,
  jenis ENUM('Bunga', 'Pot', 'Polybag', 'Pupuk') NOT NULL,
  harga_beli BIGINT UNSIGNED NOT NULL,
  harga_jual BIGINT UNSIGNED NOT NULL,
  stok INT NOT NULL DEFAULT 0,
  stok_min INT NOT NULL DEFAULT 5,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_produk_nama (nama),
  INDEX idx_produk_jenis (jenis),
  INDEX idx_produk_aktif_stok (aktif, stok, stok_min),
  CONSTRAINT chk_produk_harga CHECK (harga_jual >= harga_beli),
  CONSTRAINT chk_produk_stok CHECK (stok >= 0 AND stok_min >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transaksi (
  id VARCHAR(30) PRIMARY KEY, -- Format: TRX-YYYYMMDD-XXX
  waktu DATETIME NOT NULL,
  pelanggan VARCHAR(120) NOT NULL DEFAULT 'Pelanggan Walk-in',
  user_id INT UNSIGNED NULL,
  kasir_nama VARCHAR(120) NOT NULL,
  total BIGINT UNSIGNED NOT NULL,
  bayar BIGINT UNSIGNED NOT NULL,
  kembalian BIGINT UNSIGNED NOT NULL,
  status ENUM('Selesai', 'Dibatalkan') NOT NULL DEFAULT 'Selesai',
  dibatalkan_oleh_id INT UNSIGNED NULL,
  dibatalkan_oleh VARCHAR(120) NULL,
  waktu_batal DATETIME NULL,
  alasan_batal VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_transaksi_waktu (waktu),
  INDEX idx_transaksi_status_waktu (status, waktu),
  INDEX idx_transaksi_user (user_id),
  CONSTRAINT fk_transaksi_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_transaksi_batal_user
    FOREIGN KEY (dibatalkan_oleh_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_transaksi_bayar CHECK (bayar >= total)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transaksi_detail (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaksi_id VARCHAR(30) NOT NULL,
  produk_id INT UNSIGNED NULL,
  produk_nama VARCHAR(150) NOT NULL,
  jenis ENUM('Bunga', 'Pot', 'Polybag', 'Pupuk') NOT NULL,
  qty INT UNSIGNED NOT NULL,
  harga_jual BIGINT UNSIGNED NOT NULL,
  harga_beli BIGINT UNSIGNED NOT NULL,
  INDEX idx_detail_transaksi (transaksi_id),
  INDEX idx_detail_produk (produk_id),
  CONSTRAINT fk_detail_transaksi
    FOREIGN KEY (transaksi_id) REFERENCES transaksi(id) ON DELETE CASCADE,
  CONSTRAINT fk_detail_produk
    FOREIGN KEY (produk_id) REFERENCES produk(id) ON DELETE SET NULL,
  CONSTRAINT chk_detail_qty CHECK (qty > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mutasi_stok (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  produk_id INT UNSIGNED NULL,
  produk_nama VARCHAR(150) NOT NULL,
  jenis ENUM('Bunga', 'Pot', 'Polybag', 'Pupuk') NOT NULL,
  tipe ENUM('masuk', 'keluar', 'penjualan', 'pembatalan', 'penyesuaian') NOT NULL,
  jumlah INT NOT NULL,
  stok_sebelum INT NOT NULL,
  stok_sesudah INT NOT NULL,
  tanggal DATETIME NOT NULL,
  keterangan VARCHAR(255) NOT NULL,
  user_id INT UNSIGNED NULL,
  oleh VARCHAR(120) NOT NULL,
  referensi_transaksi_id VARCHAR(30) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mutasi_tanggal (tanggal),
  INDEX idx_mutasi_produk (produk_id),
  INDEX idx_mutasi_tipe (tipe),
  INDEX idx_mutasi_transaksi (referensi_transaksi_id),
  CONSTRAINT fk_mutasi_produk
    FOREIGN KEY (produk_id) REFERENCES produk(id) ON DELETE SET NULL,
  CONSTRAINT fk_mutasi_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_mutasi_transaksi
    FOREIGN KEY (referensi_transaksi_id) REFERENCES transaksi(id) ON DELETE SET NULL
) ENGINE=InnoDB;
