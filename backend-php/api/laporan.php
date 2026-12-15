<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/http.php';

setupCorsAndJson();
$auth = requireAuth();
$pdo = getDb();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    jsonError('Metode tidak didukung.', 405);
}

$dari = (string) ($_GET['dari'] ?? date('Y-m-01'));
$sampai = (string) ($_GET['sampai'] ?? date('Y-m-d'));

if (!isValidDateYmd($dari) || !isValidDateYmd($sampai)) {
    jsonError('Format parameter tanggal dari/sampai harus YYYY-MM-DD.', 422);
}
if ($dari > $sampai) {
    [$dari, $sampai] = [$sampai, $dari];
}

$isPemilik = ($auth['peran'] ?? '') === 'Pemilik';

try {
    $stmt = $pdo->prepare(
        'SELECT id, waktu, pelanggan, kasir_nama AS kasir, total, bayar, kembalian, status
         FROM transaksi
         WHERE status = "Selesai" AND DATE(waktu) BETWEEN ? AND ?
         ORDER BY waktu DESC'
    );
    $stmt->execute([$dari, $sampai]);
    $rows = $stmt->fetchAll();

    $detailSql = $isPemilik
        ? 'SELECT produk_id AS produkId, produk_nama AS nama, jenis, qty, harga_jual AS hargaJual, harga_beli AS hargaBeli FROM transaksi_detail WHERE transaksi_id = ?'
        : 'SELECT produk_id AS produkId, produk_nama AS nama, jenis, qty, harga_jual AS hargaJual, 0 AS hargaBeli FROM transaksi_detail WHERE transaksi_id = ?';
    $detailStmt = $pdo->prepare($detailSql);

    $transaksiList = [];
    foreach ($rows as $r) {
        $detailStmt->execute([$r['id']]);
        $items = array_map(static function (array $it) use ($isPemilik): array {
            return [
                'produkId' => $it['produkId'] !== null ? (int) $it['produkId'] : 0,
                'nama' => (string) $it['nama'],
                'jenis' => (string) $it['jenis'],
                'qty' => (int) $it['qty'],
                'hargaJual' => (int) $it['hargaJual'],
                'hargaBeli' => $isPemilik ? (int) $it['hargaBeli'] : 0,
            ];
        }, $detailStmt->fetchAll());

        $transaksiList[] = [
            'id' => (string) $r['id'],
            'waktu' => toIsoJakarta((string) $r['waktu']) ?? (string) $r['waktu'],
            'pelanggan' => (string) $r['pelanggan'],
            'kasir' => (string) $r['kasir'],
            'items' => $items,
            'total' => (int) $r['total'],
            'bayar' => (int) $r['bayar'],
            'kembalian' => (int) $r['kembalian'],
            'status' => (string) $r['status'],
        ];
    }

    $batalStmt = $pdo->prepare(
        'SELECT COUNT(*) FROM transaksi WHERE status = "Dibatalkan" AND DATE(waktu) BETWEEN ? AND ?'
    );
    $batalStmt->execute([$dari, $sampai]);
    $dibatalkanCount = (int) $batalStmt->fetchColumn();

    jsonOk([
        'transaksi' => $transaksiList,
        'dibatalkanCount' => $dibatalkanCount,
    ]);
} catch (Throwable $e) {
    handleDbError($e, 'Gagal mengambil laporan keuangan.');
}
