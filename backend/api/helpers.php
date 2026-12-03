<?php
// Claude assistance was used in developing this file.

define('DATA_DIR', __DIR__ . '/../data');
define('USERS_COLLECTION', 'users');
define('SESSIONS_COLLECTION', 'sessions');
define('SCORES_COLLECTION', 'scores');
define('GUESTS_COLLECTION', 'guests');
define('FRIEND_MATCHES_COLLECTION', 'friend_matches');
define('SESSION_COOKIE_NAME', 'bb_session');
define('CSRF_COOKIE_NAME', 'bb_csrf');

// MongoDB PHP Library documentation: https://www.mongodb.com/docs/php-library/current/
require_once dirname(__DIR__, 2) . '/vendor/autoload.php';

function mongoDatabase() {
    static $client = null;
    static $database = null;

    if ($database !== null) {
        return $database;
    }

    $uri = getenv('BB_MONGODB_URI');
    if ($uri === false || trim($uri) === '') {
        throw new RuntimeException('BB_MONGODB_URI is not configured.');
    }

    $databaseName = getenv('BB_MONGODB_DATABASE') ?: 'bananabrain';
    if (!preg_match('/^[A-Za-z0-9_-]+$/', $databaseName)) {
        throw new RuntimeException('BB_MONGODB_DATABASE contains unsupported characters.');
    }

    $client = new MongoDB\Client($uri);
    $database = $client->selectDatabase($databaseName);

    return $database;
}

function mongoCollection($name) {
    return mongoDatabase()->selectCollection($name);
}

function mongoFindOne($collectionName, array $filter) {
    $document = mongoCollection($collectionName)->findOne($filter, [
        'typeMap' => ['root' => 'array', 'document' => 'array', 'array' => 'array']
    ]);

    if ($document === null) {
        return null;
    }

    unset($document['_id'], $document['username_key'], $document['player_name_key']);
    return $document;
}

function mongoFindAll($collectionName, array $filter = [], array $options = []) {
    $options['typeMap'] = ['root' => 'array', 'document' => 'array', 'array' => 'array'];
    $documents = mongoCollection($collectionName)->find($filter, $options)->toArray();

    foreach ($documents as &$document) {
        unset($document['_id'], $document['username_key'], $document['player_name_key']);
    }
    unset($document);

    return $documents;
}

function ensureMongoDatabase() {
    static $initialized = false;
    if ($initialized) {
        return;
    }

    $database = mongoDatabase();
    $database->command(['ping' => 1]);

    $database->selectCollection(USERS_COLLECTION)->createIndex(
        ['username_key' => 1],
        ['unique' => true]
    );
    $database->selectCollection(SESSIONS_COLLECTION)->createIndex(
        ['token' => 1],
        ['unique' => true]
    );
    $database->selectCollection(SESSIONS_COLLECTION)->createIndex(['username_key' => 1]);
    $database->selectCollection(SCORES_COLLECTION)->createIndex(['username_key' => 1, 'score' => -1]);
    $database->selectCollection(GUESTS_COLLECTION)->createIndex(
        ['player_name_key' => 1],
        ['unique' => true]
    );
    $database->selectCollection(FRIEND_MATCHES_COLLECTION)->createIndex(
        ['username_key' => 1, 'timestamp' => -1]
    );

    $initialized = true;
    bootstrapAdminAccount();
}

function usernameKey($username) {
    return strtolower((string) $username);
}

function configuredAdminCredentials() {
    $username = trim((string) getenv('BB_ADMIN_USERNAME'));
    $password = (string) getenv('BB_ADMIN_PASSWORD');
    if (!preg_match('/^[a-zA-Z0-9_]{3,20}$/', $username) || strlen($password) < 8) {
        return null;
    }
    return ['username' => $username, 'password' => $password];
}

function bootstrapAdminAccount() {
    $credentials = configuredAdminCredentials();
    if (!$credentials) {
        return;
    }

    $users = mongoCollection(USERS_COLLECTION);
    $key = usernameKey($credentials['username']);
    $user = mongoFindOne(USERS_COLLECTION, ['username_key' => $key]);
    if ($user !== null) {
        if (($user['role'] ?? '') !== 'admin'
            && password_verify($credentials['password'], $user['password_hash'] ?? '')) {
            $users->updateOne(
                ['username_key' => $key],
                ['$set' => ['role' => 'admin']]
            );
        }
        return;
    }

    $users->insertOne([
        'username' => $credentials['username'],
        'username_key' => $key,
        'password_hash' => password_hash($credentials['password'], PASSWORD_BCRYPT),
        'created_at' => date('c'),
        'games_played' => 0,
        'best_score' => 0,
        'role' => 'admin'
    ]);
}

function isAdminUser($username) {
    $user = mongoFindOne(USERS_COLLECTION, ['username_key' => usernameKey($username)]);
    if ($user === null || ($user['role'] ?? '') !== 'admin') {
        return false;
    }

    $credentials = configuredAdminCredentials();
    if (!$credentials) {
        return true;
    }

    return usernameKey($user['username']) === usernameKey($credentials['username'])
        && password_verify($credentials['password'], $user['password_hash'] ?? '');
}

function isUserBlocked($username) {
    $user = mongoFindOne(USERS_COLLECTION, ['username_key' => usernameKey($username)]);
    return $user !== null && !empty($user['blocked']);
}

function jsonResponse($success, $message, $extra = []) {
    echo json_encode(array_merge(
        ['success' => $success, 'message' => $message],
        $extra
    ));
    exit;
}

function createSession($username) {
    // PHP random_bytes documentation: https://www.php.net/manual/en/function.random-bytes.php
    $token = bin2hex(random_bytes(32));
    $key = usernameKey($username);
    $sessions = mongoCollection(SESSIONS_COLLECTION);
    $expiresAt = time() + (24 * 60 * 60);

    $sessions->deleteMany(['username_key' => $key]);
    $sessions->insertOne([
        'token' => $token,
        'username' => $username,
        'username_key' => $key,
        'created_at' => time(),
        'expires_at' => $expiresAt
    ]);

    setSessionCookies($token, $expiresAt);
}

function isSecureRequest() {
    return isset($_SERVER['HTTPS'])
        && $_SERVER['HTTPS'] !== ''
        && strtolower((string) $_SERVER['HTTPS']) !== 'off';
}

function sessionCookieOptions($expiresAt, $httpOnly) {
    return [
        'expires' => $expiresAt,
        'path' => '/',
        'secure' => isSecureRequest(),
        'httponly' => $httpOnly,
        'samesite' => 'Lax'
    ];
}

function setSessionCookies($token, $expiresAt) {
    $csrfToken = bin2hex(random_bytes(32));
    if (!setcookie(SESSION_COOKIE_NAME, $token, sessionCookieOptions($expiresAt, true))) {
        destroySession($token);
        throw new RuntimeException('Could not set the session cookie.');
    }
    if (!setcookie(CSRF_COOKIE_NAME, $csrfToken, sessionCookieOptions($expiresAt, false))) {
        destroySession($token);
        throw new RuntimeException('Could not set the CSRF cookie.');
    }
}

function clearSessionCookies() {
    $options = sessionCookieOptions(time() - 3600, true);
    if (!setcookie(SESSION_COOKIE_NAME, '', $options)) {
        throw new RuntimeException('Could not clear the session cookie.');
    }

    $options['httponly'] = false;
    if (!setcookie(CSRF_COOKIE_NAME, '', $options)) {
        throw new RuntimeException('Could not clear the CSRF cookie.');
    }
}

function requireCsrfToken() {
    // Session and authentication guidance: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
    // Browsers attach session cookies automatically, so mutations need this separate token.
    $cookieToken = $_COOKIE[CSRF_COOKIE_NAME] ?? '';
    $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if ($cookieToken === '' || $headerToken === ''
        || !hash_equals($cookieToken, $headerToken)) {
        http_response_code(403);
        jsonResponse(false, 'Invalid or missing CSRF token.');
    }
}

function validateSession() {
    $token = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
    if ($token === '') {
        return null;
    }

    $session = mongoFindOne(SESSIONS_COLLECTION, [
        'token' => $token,
        'expires_at' => ['$gt' => time()]
    ]);

    if ($session === null) {
        clearSessionCookies();
        return null;
    }

    return $session['username'];
}

function destroySession($token) {
    mongoCollection(SESSIONS_COLLECTION)->deleteOne(['token' => $token]);
}
