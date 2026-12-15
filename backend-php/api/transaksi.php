<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/http.php';

setupCorsAndJson();
$auth = requireAuth();
$pdo = getDb();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = (string) ($_GET['action'] ?? '');
$isPemilik = ($auth['peran'] ?? '') === 'Pemilik';

function formatItemRow(array $it, bool $isPemilik): array
{
    return [
        'produkId' => $it['produkId'] !== null ? (int) $it['produkId'] : 0,
        'nama' => (string) $it['nama'],
        'jenis' => (string) $it['jenis'],
        'qty' => (int) $it['qty'],
        'hargaJual' => (int) $it['hargaJual'],
        'hargaBeli' => $isPemilik ? (int) $it['hargaBeli'] : 0,
    ];
}

function formatTransaksiRow(array $trx, array $items): array
{
    return [
        'id' => (string) $trx['id'],
        'waktu' => toIsoJakarta((string) $trx['waktu']) ?? (string) $trx['waktu'],
        'pelanggan' => (string) $trx['pelanggan'],
        'kasir' => (string) $trx['kasir'],
        'items' => $items,
        'total' => (int) $trx['total'],
        'bayar' => (int) $trx['bayar'],
        'kembalian' => (int) $trx['kembalian'],
        'status' => (string) $trx['status'],
        'dibatalkanOleh' => $trx['dibatalkanOleh'] !== null ? (string) $trx['dibatalkanOleh'] : null,
        'waktuBatal' => toIsoJakarta($trx['waktuBatal'] !== null ? (string) $trx['waktuBatal'] : null),
        'alasanBatal' => $trx['alasanBatal'] !== null ? (string) $trx['alasanBatal'] : null,
    ];
}

if ($method === 'GET') {
    try {
        $trxRows = $pdo->query(
            'SELECT id, waktu, pelanggan, kasir_nama AS kasir, total, bayar, kembalian, status,
                    dibatalkan_oleh AS dibatalkanOleh, waktu_batal AS waktuBatal, alasan_batal AS alasanBatal
             FROM transaksi ORDER BY waktu DESC LIMIT 500'
        )->fetchAll();

        $detailStmt = $pdo->prepare(
            'SELECT produk_id AS produkId, produk_nama AS nama, jenis, qty, harga_jual AS hargaJual, harga_beli AS hargaBeli
             FROM transaksi_detail WHERE transaksi_id = ?'
        );

        $result = [];
        foreach ($trxRows as $trx) {
            $detailStmt->execute([$trx['id']]);
            $items = array_map(
                static fn(array $it): array => formatItemRow($it, $isPemilik),
                $detailStmt->fetchAll()
            );
            $result[] = formatTransaksiRow($trx, $items);
        }
        jsonOk($result);
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal mengambil riwayat transaksi.');
    }
}

if ($method === 'POST' && $action === 'batal') {
    requireRole($auth, ['Pemilik', 'Admin']);
    $b = readJsonBody();
    $id = trim((string) ($b['id'] ?? ''));
    $alasan = trim((string) ($b['alasan'] ?? ''));
    if ($id === '' || $alasan === '') {
        jsonError('Nomor transaksi dan alasan pembatalan wajib diisi.', 422);
    }
    $alasan = mb_substr($alasan, 0, 255);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM transaksi WHERE id = ? FOR UPDATE');
        $stmt->execute([$id]);
        $trx = $stmt->fetch();
        if (!$trx) {
            $pdo->rollBack();
            jsonError('Transaksi tidak ditemukan.', 404);
        }
        if ($trx['status'] === 'Dibatalkan') {
            $pdo->rollBack();
            jsonError('Transaksi sudah dibatalkan.', 422);
        }

        $itemsStmt = $pdo->prepare('SELECT * FROM transaksi_detail WHERE transaksi_id = ?');
        $itemsStmt->execute([$id]);
        $items = $itemsStmt->fetchAll();

        $lockProd = $pdo->prepare('SELECT id, nama, jenis, stok FROM produk WHERE id = ? FOR UPDATE');
        $updProd = $pdo->prepare('UPDATE produk SET stok = ? WHERE id = ?');
        $insMut = $pdo->prepare(
            'INSERT INTO mutasi_stok (produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh, referensi_transaksi_id)
             VALUES (?, ?, ?, "pembatalan", ?, ?, ?, NOW(), ?, ?, ?, ?)'
        );

        foreach ($items as $it) {
            if (!$it['produk_id']) {
                continue;
            }
            $lockProd->execute([(int) $it['produk_id']]);
            $p = $lockProd->fetch();
            if (!$p) {
                continue;
            }
            $qty = (int) $it['qty'];
            $sebelum = (int) $p['stok'];
            $sesudah = $sebelum + $qty;
            $updProd->execute([$sesudah, (int) $p['id']]);
            $insMut->execute([
                (int) $p['id'],
                (string) $p['nama'],
                (string) $p['jenis'],
                $qty,
                $sebelum,
                $sesudah,
                mb_substr("Pembatalan {$id}: {$alasan}", 0, 255),
                (int) $auth['id'],
                (string) $auth['nama'],
                $id,
            ]);
        }

        $nowWib = toMysqlDatetime(null);
        $pdo->prepare(
            'UPDATE transaksi SET status = "Dibatalkan", dibatalkan_oleh_id = ?, dibatalkan_oleh = ?, waktu_batal = ?, alasan_batal = ? WHERE id = ?'
        )->execute([(int) $auth['id'], (string) $auth['nama'], $nowWib, $alasan, $id]);

        $pdo->commit();
        jsonOk([
            'id' => $id,
            'status' => 'Dibatalkan',
            'dibatalkanOleh' => (string) $auth['nama'],
            'waktuBatal' => toIsoJakarta($nowWib),
            'alasanBatal' => $alasan,
        ]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handleDbError($e, 'Gagal membatalkan transaksi.');
    }
}

if ($method === 'POST') {
    requireRole($auth, ['Pemilik', 'Admin']);
    $b = readJsonBody();
    $itemsIn = $b['items'] ?? [];
    $bayar = parseNonNegInt($b['bayar'] ?? null);
    $pelanggan = mb_substr(trim((string) ($b['pelanggan'] ?? '')) ?: 'Pelanggan Walk-in', 0, 120);

    if (!is_array($itemsIn) || count($itemsIn) === 0) {
        jsonError('Keranjang masih kosong.', 422);
    }
    if ($bayar === null) {
        jsonError('Nominal pembayaran tidak valid.', 422);
    }

    // Agregasi item duplikat agar tidak terjadi validasi stok ganda
    $aggregated = [];
    foreach ($itemsIn as $it) {
        if (!is_array($it)) {
            jsonError('Format item transaksi tidak valid.', 422);
        }
        $pid = parsePosInt($it['produkId'] ?? null);
        $qty = parsePosInt($it['qty'] ?? null);
        if ($pid === null || $qty === null) {
            jsonError('Item dan jumlah transaksi harus bilangan bulat minimal 1.', 422);
        }
        $aggregated[$pid] = ($aggregated[$pid] ?? 0) + $qty;
    }

    $pdo->beginTransaction();
    try {
        $lockProd = $pdo->prepare('SELECT id, nama, jenis, harga_beli, harga_jual, stok FROM produk WHERE id = ? AND aktif = 1 FOR UPDATE');
        $resolved = [];
        $total = 0;

        foreach ($aggregated as $pid => $qty) {
            $lockProd->execute([$pid]);
            $p = $lockProd->fetch();
            if (!$p) {
                $pdo->rollBack();
                jsonError('Produk tidak ditemukan.', 404);
            }
            if ($qty > (int) $p['stok']) {
                $pdo->rollBack();
                jsonError("Stok {$p['nama']} tidak mencukupi (tersisa {$p['stok']}).", 422);
            }
            $total += $qty * (int) $p['harga_jual'];
            $resolved[] = ['p' => $p, 'qty' => $qty];
        }

        if ($bayar < $total) {
            $pdo->rollBack();
            jsonError('Jumlah uang tunai kurang.', 422);
        }

        $nowWib = toMysqlDatetime(null);
        $prefix = 'TRX-' . date('Ymd') . '-';
        $seqStmt = $pdo->prepare('SELECT MAX(CAST(SUBSTRING(id, 14) AS UNSIGNED)) AS max_seq FROM transaksi WHERE id LIKE ? FOR UPDATE');
        $seqStmt->execute([$prefix . '%']);
        $maxSeq = (int) ($seqStmt->fetch()['max_seq'] ?? 0);
        $trxId = $prefix . str_pad((string) ($maxSeq + 1), 3, '0', STR_PAD_LEFT);
        $kembalian = $bayar - $total;

        $pdo->prepare(
            'INSERT INTO transaksi (id, waktu, pelanggan, user_id, kasir_nama, total, bayar, kembalian, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, "Selesai")'
        )->execute([$trxId, $nowWib, $pelanggan, (int) $auth['id'], (string) $auth['nama'], $total, $bayar, $kembalian]);

        $insDetail = $pdo->prepare(
            'INSERT INTO transaksi_detail (transaksi_id, produk_id, produk_nama, jenis, qty, harga_jual, harga_beli)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $updProd = $pdo->prepare('UPDATE produk SET stok = ? WHERE id = ?');
        $insMut = $pdo->prepare(
            'INSERT INTO mutasi_stok (produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh, referensi_transaksi_id)
             VALUES (?, ?, ?, "penjualan", ?, ?, ?, ?, ?, ?, ?, ?)'
        );

        $responseItems = [];
        foreach ($resolved as $r) {
            $p = $r['p'];
            $qty = $r['qty'];
            $pid = (int) $p['id'];
            $hargaJual = (int) $p['harga_jual'];
            $hargaBeli = (int) $p['harga_beli'];
            $sebelum = (int) $p['stok'];
            $sesudah = $sebelum - $qty;

            $insDetail->execute([$trxId, $pid, (string) $p['nama'], (string) $p['jenis'], $qty, $hargaJual, $hargaBeli]);
            $updProd->execute([$sesudah, $pid]);
            $insMut->execute([
                $pid,
                (string) $p['nama'],
                (string) $p['jenis'],
                -$qty,
                $sebelum,
                $sesudah,
                $nowWib,
                "Penjualan {$trxId}",
                (int) $auth['id'],
                (string) $auth['nama'],
                $trxId,
            ]);

            $responseItems[] = [
                'produkId' => $pid,
                'nama' => (string) $p['nama'],
                'jenis' => (string) $p['jenis'],
                'qty' => $qty,
                'hargaJual' => $hargaJual,
                'hargaBeli' => $isPemilik ? $hargaBeli : 0,
            ];
        }

        $pdo->commit();
        jsonOk([
            'id' => $trxId,
            'waktu' => toIsoJakarta($nowWib) ?? $nowWib,
            'pelanggan' => $pelanggan,
            'kasir' => (string) $auth['nama'],
            'items' => $responseItems,
            'total' => $total,
            'bayar' => $bayar,
            'kembalian' => $kembalian,
            'status' => 'Selesai',
        ], 201);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        handleDbError($e, 'Gagal menyimpan transaksi POS.');
    }
}

jsonError('Metode tidak didukung.', 405);
