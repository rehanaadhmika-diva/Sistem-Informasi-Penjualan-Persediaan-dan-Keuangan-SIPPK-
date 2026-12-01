<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(403);
    exit;
}

date_default_timezone_set('Asia/Jakarta');

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $localConfig = [];
    $localFile = __DIR__ . '/local.php';
    if (is_file($localFile)) {
        $loaded = require $localFile;
        if (is_array($loaded)) {
            $localConfig = $loaded;
        }
    }

    $host = (string) ($localConfig['host'] ?? (getenv('DB_HOST') ?: '127.0.0.1'));
    $port = (string) ($localConfig['port'] ?? (getenv('DB_PORT') ?: '3306'));
    $name = (string) ($localConfig['dbname'] ?? (getenv('DB_NAME') ?: 'sippk_db'));
    $user = (string) ($localConfig['user'] ?? (getenv('DB_USER') ?: 'root'));
    $pass = (string) ($localConfig['pass'] ?? (getenv('DB_PASS') !== false ? getenv('DB_PASS') : ''));

    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";

    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '+07:00'");
    } catch (PDOException $e) {
        error_log('[SIPPK DB] Koneksi gagal: ' . $e->getMessage());
        if (PHP_SAPI !== 'cli') {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'ok' => false,
                'error' => 'Koneksi ke database gagal. Pastikan MySQL XAMPP dan database sippk_db tersedia.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
        throw new RuntimeException('Koneksi ke database sippk_db gagal.');
    }

    return $pdo;
}
