<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/http.php';

setupCorsAndJson();
$auth = requireAuth();
$pdo = getDb();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    try {
        $rows = $pdo->query(
            'SELECT CONCAT("MUT-", id) AS id, produk_id AS produkId, produk_nama AS produkNama, jenis, tipe,
                    jumlah, stok_sebelum AS stokSebelum, stok_sesudah AS stokSesudah, tanggal, keterangan, oleh
             FROM mutasi_stok ORDER BY tanggal DESC, id DESC LIMIT 300'
        )->fetchAll();

        $formatted = array_map(static function (array $r): array {
            return [
                'id' => (string) $r['id'],
                'produkId' => $r['produkId'] !== null ? (int) $r['produkId'] : 0,
                'produkNama' => (string) $r['produkNama'],
                'jenis' => (string) $r['jenis'],
                'tipe' => (string) $r['tipe'],
                'jumlah' => (int) $r['jumlah'],
                'stokSebelum' => (int) $r['stokSebelum'],
                'stokSesudah' => (int) $r['stokSesudah'],
                'tanggal' => toIsoJakarta((string) $r['tanggal']) ?? (string) $r['tanggal'],
                'keterangan' => (string) $r['keterangan'],
                'oleh' => (string) $r['oleh'],
            ];
        }, $rows);

        jsonOk($formatted);
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal mengambil riwayat mutasi stok.');
    }
}

if ($method === 'POST') {
    requireRole($auth, ['Pemilik', 'Admin']);
    $b = readJsonBody();
    $produkId = parsePosInt($b['produkId'] ?? null);
    $tipe = (string) ($b['tipe'] ?? '');
    $jumlah = parsePosInt($b['jumlah'] ?? null);
    $tanggalMysql = toMysqlDatetime(isset($b['tanggal']) ? (string) $b['tanggal'] : null);
    $keterangan = trim((string) ($b['keterangan'] ?? ''));

    if ($produkId === null || !in_array($tipe, ['masuk', 'keluar'], true) || $jumlah === null) {
        jsonError('Parameter mutasi stok tidak valid.', 422);
    }
    if ($tipe === 'keluar' && $keterangan === '') {
        jsonError('Alasan stok keluar wajib diisi.', 422);
    }

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT id, nama, jenis, stok FROM produk WHERE id = ? AND aktif = 1 FOR UPDATE');
        $stmt->execute([$produkId]);
        $p = $stmt->fetch();
        if (!$p) {
            $pdo->rollBack();
            jsonError('Produk tidak ditemukan.', 404);
        }

        $sebelum = (int) $p['stok'];
        $delta = $tipe === 'masuk' ? $jumlah : -$jumlah;
        $sesudah = $sebelum + $delta;
        if ($sesudah < 0) {
            $pdo->rollBack();
            jsonError("Stok {$p['nama']} tidak mencukupi (tersisa {$sebelum}).", 422);
        }

        $pdo->prepare('UPDATE produk SET stok = ? WHERE id = ?')->execute([$sesudah, $produkId]);
        $ket = mb_substr($keterangan !== '' ? $keterangan : ($tipe === 'masuk' ? 'Penambahan stok masuk' : 'Pengurangan stok'), 0, 255);
        $pdo->prepare(
            'INSERT INTO mutasi_stok (produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$produkId, (string) $p['nama'], (string) $p['jenis'], $tipe, $delta, $sebelum, $sesudah, $tanggalMysql, $ket, (int) $auth['id'], (string) $auth['nama']]);

        $pdo->commit();
        jsonOk(['stokSesudah' => $sesudah], 201);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handleDbError($e, 'Gagal mencatat mutasi stok.');
    }
}

jsonError('Metode tidak didukung.', 405);
