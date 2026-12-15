<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/http.php';

setupCorsAndJson();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = (string) ($_GET['action'] ?? '');

if ($method === 'POST' && $action === 'login') {
    $body = readJsonBody();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if ($email === '' || $password === '') {
        jsonError('Email dan kata sandi wajib diisi.', 422);
    }

    try {
        $stmt = getDb()->prepare('SELECT id, nama, email, password_hash, peran, aktif FROM users WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $row = $stmt->fetch();
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal memproses login. Periksa kesiapan tabel users di database sippk_db.');
    }

    if (!$row || !(int) $row['aktif'] || !password_verify($password, (string) $row['password_hash'])) {
        jsonError('Email atau kata sandi salah.', 401);
    }

    $user = [
        'email' => (string) $row['email'],
        'nama' => (string) $row['nama'],
        'peran' => (string) $row['peran'],
    ];

    jsonOk([
        'user' => $user,
        'token' => issueToken($row),
    ]);
}

if ($method === 'GET' && $action === 'me') {
    $auth = requireAuth();
    try {
        $stmt = getDb()->prepare('SELECT id, nama, email, peran, aktif FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([(int) $auth['id']]);
        $row = $stmt->fetch();
    } catch (Throwable $e) {
        handleDbError($e, 'Gagal memverifikasi sesi pengguna.');
    }

    if (!$row || !(int) $row['aktif']) {
        jsonError('Akun tidak aktif atau tidak ditemukan.', 401);
    }

    jsonOk([
        'email' => (string) $row['email'],
        'nama' => (string) $row['nama'],
        'peran' => (string) $row['peran'],
    ]);
}

if ($method === 'POST' && $action === 'logout') {
    jsonOk(['loggedOut' => true]);
}

jsonError('Endpoint autentikasi tidak ditemukan.', 404);
