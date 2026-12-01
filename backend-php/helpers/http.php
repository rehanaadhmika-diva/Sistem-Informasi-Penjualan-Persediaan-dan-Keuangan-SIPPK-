<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    http_response_code(403);
    exit;
}

date_default_timezone_set('Asia/Jakarta');
ini_set('display_errors', '0');

function setupCorsAndJson(): void
{
    $allowed = [
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'http://localhost:3001',
        'http://127.0.0.1:3001',
    ];
    $envOrigin = getenv('CORS_ORIGIN');
    if ($envOrigin) {
        foreach (explode(',', $envOrigin) as $o) {
            $trimmed = trim($o);
            if ($trimmed !== '') {
                $allowed[] = $trimmed;
            }
        }
    }

    $reqOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $origin = in_array($reqOrigin, $allowed, true) ? $reqOrigin : $allowed[0];

    header("Access-Control-Allow-Origin: {$origin}");
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Content-Type: application/json; charset=utf-8');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonOk(mixed $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400): never
{
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getAppSecret(): string
{
    return getenv('APP_SECRET') ?: 'sippk-saribunga-local-secret-ubah-di-produksi';
}

function issueToken(array $user): string
{
    $payload = base64_encode(json_encode([
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'nama' => (string) $user['nama'],
        'peran' => (string) $user['peran'],
        'exp' => time() + 86400,
    ], JSON_UNESCAPED_UNICODE));
    $sig = hash_hmac('sha256', $payload, getAppSecret());
    return "{$payload}.{$sig}";
}

function getAuthorizationHeader(): string
{
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        return (string) $_SERVER['HTTP_AUTHORIZATION'];
    }
    if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        return (string) $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    if (function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $k => $v) {
            if (strcasecmp((string) $k, 'Authorization') === 0) {
                return (string) $v;
            }
        }
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        foreach ($headers as $k => $v) {
            if (strcasecmp((string) $k, 'Authorization') === 0) {
                return (string) $v;
            }
        }
    }
    return '';
}

function requireAuth(): array
{
    $header = getAuthorizationHeader();
    if (!preg_match('/^Bearer\s+(.+)$/i', $header, $m)) {
        jsonError('Sesi tidak valid atau belum login.', 401);
    }
    $parts = explode('.', $m[1], 2);
    if (count($parts) !== 2) {
        jsonError('Format token tidak valid.', 401);
    }
    [$payload, $sig] = $parts;
    $expected = hash_hmac('sha256', $payload, getAppSecret());
    if (!hash_equals($expected, $sig)) {
        jsonError('Tanda tangan token tidak valid.', 401);
    }
    $data = json_decode((string) base64_decode($payload), true);
    if (!is_array($data) || ($data['exp'] ?? 0) < time()) {
        jsonError('Sesi telah berakhir. Silakan login kembali.', 401);
    }
    return $data;
}

function requireRole(array $user, array $allowedRoles): void
{
    if (!in_array($user['peran'] ?? '', $allowedRoles, true)) {
        jsonError('Anda tidak memiliki hak akses untuk tindakan ini.', 403);
    }
}

function toMysqlDatetime(?string $input = null): string
{
    $tz = new DateTimeZone('Asia/Jakarta');
    $raw = trim((string) $input);
    if ($raw === '') {
        return (new DateTimeImmutable('now', $tz))->format('Y-m-d H:i:s');
    }

    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $raw)) {
        $now = new DateTimeImmutable('now', $tz);
        return $raw . ' ' . $now->format('H:i:s');
    }

    try {
        $dt = new DateTimeImmutable($raw);
        return $dt->setTimezone($tz)->format('Y-m-d H:i:s');
    } catch (Throwable) {
        return (new DateTimeImmutable('now', $tz))->format('Y-m-d H:i:s');
    }
}

function toIsoJakarta(?string $mysqlDatetime): ?string
{
    if ($mysqlDatetime === null || trim($mysqlDatetime) === '') {
        return null;
    }
    $tz = new DateTimeZone('Asia/Jakarta');
    try {
        $dt = new DateTimeImmutable($mysqlDatetime, $tz);
        return $dt->format(DATE_ATOM);
    } catch (Throwable) {
        return $mysqlDatetime;
    }
}

function isValidDateYmd(string $value): bool
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return false;
    }
    $dt = DateTimeImmutable::createFromFormat('Y-m-d', $value);
    return $dt !== false && $dt->format('Y-m-d') === $value;
}

function parseNonNegInt(mixed $val): ?int
{
    if (is_int($val)) {
        return $val >= 0 ? $val : null;
    }
    if (is_string($val) && preg_match('/^\d+$/', trim($val))) {
        return (int) trim($val);
    }
    if (is_float($val) && floor($val) === $val && $val >= 0) {
        return (int) $val;
    }
    return null;
}

function parsePosInt(mixed $val): ?int
{
    $n = parseNonNegInt($val);
    return ($n !== null && $n > 0) ? $n : null;
}

function handleDbError(Throwable $e, string $publicMessage, int $status = 500): never
{
    error_log('[SIPPK API] ' . $e->getMessage());
    jsonError($publicMessage, $status);
}
