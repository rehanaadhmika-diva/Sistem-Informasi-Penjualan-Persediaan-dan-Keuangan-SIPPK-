<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/http.php';

setupCorsAndJson();
$auth = requireAuth();
$pdo = getDb();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

const VALID_JENIS = ['Bunga', 'Pot', 'Polybag', 'Pupuk'];

function formatProduk(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'nama' => (string) $row['nama'],
        'jenis' => (string) $row['jenis'],
        'hargaBeli' => (int) $row['hargaBeli'],
        'hargaJual' => (int) $row['hargaJual'],
        'stok' => (int) $row['stok'],
        'stokMin' => (int) $row['stokMin'],
    ];
}

if ($method === 'GET') {
    try {
        $rows = $pdo->query(
            'SELECT id, nama, jenis, harga_beli AS hargaBeli, harga_jual AS hargaJual, stok, stok_min AS stokMin
             FROM produk WHERE aktif = 1 ORDER BY id ASC'
        )->fetchAll();
        jsonOk(array_map('formatProduk', $rows));
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal mengambil daftar produk.');
    }
}

if ($method === 'POST') {
    requireRole($auth, ['Pemilik', 'Admin']);
    $b = readJsonBody();
    $nama = trim((string) ($b['nama'] ?? ''));
    $jenis = (string) ($b['jenis'] ?? '');
    $hargaBeli = parseNonNegInt($b['hargaBeli'] ?? null);
    $hargaJual = parseNonNegInt($b['hargaJual'] ?? null);
    $stok = parseNonNegInt($b['stok'] ?? null);
    $stokMin = parseNonNegInt($b['stokMin'] ?? 5);

    if ($nama === '' || !in_array($jenis, VALID_JENIS, true)) {
        jsonError('Nama produk dan kategori (Bunga/Pot/Polybag/Pupuk) wajib valid.', 422);
    }
    if ($hargaBeli === null || $hargaJual === null || $stok === null || $stokMin === null) {
        jsonError('Harga dan stok wajib berupa bilangan bulat tidak negatif.', 422);
    }
    if ($hargaJual < $hargaBeli) {
        jsonError('Harga jual tidak boleh lebih rendah dari harga beli.', 422);
    }

    $pdo->beginTransaction();
    try {
        $dup = $pdo->prepare('SELECT id, aktif, stok FROM produk WHERE LOWER(nama) = LOWER(?) LIMIT 1 FOR UPDATE');
        $dup->execute([$nama]);
        $existing = $dup->fetch();

        if ($existing && (int) $existing['aktif'] === 1) {
            $pdo->rollBack();
            jsonError("Produk \"{$nama}\" sudah terdaftar.", 409);
        }

        if ($existing && (int) $existing['aktif'] === 0) {
            $id = (int) $existing['id'];
            $reactivate = $pdo->prepare(
                'UPDATE produk SET nama = ?, jenis = ?, harga_beli = ?, harga_jual = ?, stok = ?, stok_min = ?, aktif = 1 WHERE id = ?'
            );
            $reactivate->execute([$nama, $jenis, $hargaBeli, $hargaJual, $stok, $stokMin, $id]);
        } else {
            $stmt = $pdo->prepare('INSERT INTO produk (nama, jenis, harga_beli, harga_jual, stok, stok_min) VALUES (?, ?, ?, ?, ?, ?)');
            $stmt->execute([$nama, $jenis, $hargaBeli, $hargaJual, $stok, $stokMin]);
            $id = (int) $pdo->lastInsertId();
        }

        if ($stok > 0) {
            $mut = $pdo->prepare(
                'INSERT INTO mutasi_stok (produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh)
                 VALUES (?, ?, ?, "masuk", ?, 0, ?, NOW(), ?, ?, ?)'
            );
            $mut->execute([$id, $nama, $jenis, $stok, $stok, 'Stok awal produk baru', (int) $auth['id'], (string) $auth['nama']]);
        }

        $pdo->commit();
        jsonOk([
            'id' => $id,
            'nama' => $nama,
            'jenis' => $jenis,
            'hargaBeli' => $hargaBeli,
            'hargaJual' => $hargaJual,
            'stok' => $stok,
            'stokMin' => $stokMin,
        ], 201);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handleDbError($e, 'Gagal menambah produk.');
    }
}

if ($method === 'PUT') {
    requireRole($auth, ['Pemilik', 'Admin']);
    $b = readJsonBody();
    $id = parsePosInt($b['id'] ?? null);
    $nama = trim((string) ($b['nama'] ?? ''));
    $jenis = (string) ($b['jenis'] ?? '');
    $hargaBeli = parseNonNegInt($b['hargaBeli'] ?? null);
    $hargaJual = parseNonNegInt($b['hargaJual'] ?? null);
    $stok = parseNonNegInt($b['stok'] ?? null);
    $stokMin = parseNonNegInt($b['stokMin'] ?? 5);
    $catatan = trim((string) ($b['catatanStok'] ?? '')) ?: 'Penyesuaian stok melalui edit produk';

    if ($id === null || $nama === '' || !in_array($jenis, VALID_JENIS, true)) {
        jsonError('Data produk tidak valid.', 422);
    }
    if ($hargaBeli === null || $hargaJual === null || $stok === null || $stokMin === null) {
        jsonError('Harga dan stok wajib berupa bilangan bulat tidak negatif.', 422);
    }
    if ($hargaJual < $hargaBeli) {
        jsonError('Harga jual tidak boleh lebih rendah dari harga beli.', 422);
    }

    $pdo->beginTransaction();
    try {
        $curStmt = $pdo->prepare('SELECT stok FROM produk WHERE id = ? AND aktif = 1 FOR UPDATE');
        $curStmt->execute([$id]);
        $existing = $curStmt->fetch();
        if (!$existing) {
            $pdo->rollBack();
            jsonError('Produk tidak ditemukan.', 404);
        }

        $dup = $pdo->prepare('SELECT id FROM produk WHERE LOWER(nama) = LOWER(?) AND id <> ? LIMIT 1');
        $dup->execute([$nama, $id]);
        if ($dup->fetch()) {
            $pdo->rollBack();
            jsonError("Nama produk \"{$nama}\" sudah digunakan produk lain.", 409);
        }

        $upd = $pdo->prepare('UPDATE produk SET nama = ?, jenis = ?, harga_beli = ?, harga_jual = ?, stok = ?, stok_min = ? WHERE id = ?');
        $upd->execute([$nama, $jenis, $hargaBeli, $hargaJual, $stok, $stokMin, $id]);

        $sebelum = (int) $existing['stok'];
        $delta = $stok - $sebelum;
        if ($delta !== 0) {
            $mut = $pdo->prepare(
                'INSERT INTO mutasi_stok (produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh)
                 VALUES (?, ?, ?, "penyesuaian", ?, ?, ?, NOW(), ?, ?, ?)'
            );
            $mut->execute([$id, $nama, $jenis, $delta, $sebelum, $stok, mb_substr($catatan, 0, 255), (int) $auth['id'], (string) $auth['nama']]);
        }

        $pdo->commit();
        jsonOk([
            'id' => $id,
            'nama' => $nama,
            'jenis' => $jenis,
            'hargaBeli' => $hargaBeli,
            'hargaJual' => $hargaJual,
            'stok' => $stok,
            'stokMin' => $stokMin,
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handleDbError($e, 'Gagal memperbarui produk.');
    }
}

if ($method === 'DELETE') {
    requireRole($auth, ['Pemilik']);
    $id = parsePosInt($_GET['id'] ?? null);
    if ($id === null) {
        jsonError('ID produk tidak valid.', 422);
    }

    try {
        $stmt = $pdo->prepare('UPDATE produk SET aktif = 0 WHERE id = ? AND aktif = 1');
        $stmt->execute([$id]);
        if ($stmt->rowCount() === 0) {
            jsonError('Produk tidak ditemukan atau sudah dihapus.', 404);
        }
        jsonOk(['deleted' => $id]);
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal menghapus produk.');
    }
}

jsonError('Metode tidak didukung.', 405);
