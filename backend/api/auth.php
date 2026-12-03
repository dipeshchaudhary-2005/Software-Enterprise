<?php
// Claude assistance was used in developing this file.

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/helpers.php';
ensureMongoDatabase();

$action = $_GET['action'] ?? '';

switch ($action) {
    case 'register': handleRegister(); break;
    case 'login':    handleLogin();    break;
    case 'logout':   handleLogout();   break;
    case 'check':    handleCheck();    break;
    default:
        http_response_code(400);
        jsonResponse(false, 'Invalid or missing action parameter.');
}

function handleRegister() {

    $body     = json_decode(file_get_contents('php://input'), true);
    $username = trim($body['username'] ?? '');
    $password = $body['password'] ?? '';

    if (strlen($username) < 3 || strlen($username) > 20) {
        jsonResponse(false, 'Username must be between 3 and 20 characters.');
    }
    if (!preg_match('/^[a-zA-Z0-9_]+$/', $username)) {
        jsonResponse(false, 'Username may only contain letters, numbers, and underscores.');
    }
    if (strlen($password) < 6) {
        jsonResponse(false, 'Password must be at least 6 characters.');
    }

    $users = mongoCollection(USERS_COLLECTION);
    $key = usernameKey($username);
    if (mongoFindOne(USERS_COLLECTION, ['username_key' => $key]) !== null) {
        jsonResponse(false, 'That username is already taken. Please choose another.');
    }

    // PHP password_hash documentation: https://www.php.net/manual/en/function.password-hash.php
    $passwordHash = password_hash($password, PASSWORD_BCRYPT);

    $user = [
        'username'      => $username,
        'username_key'  => $key,
        'password_hash' => $passwordHash,
        'created_at'    => date('c'),
        'games_played'  => 0,
        'best_score'    => 0
    ];
    try {
        $users->insertOne($user);
    } catch (MongoDB\Driver\Exception\BulkWriteException $exception) {
        if ((int) $exception->getCode() === 11000) {
            jsonResponse(false, 'That username is already taken. Please choose another.');
        }
        throw $exception;
    }

    createSession($username);
    jsonResponse(true, 'Account created successfully!', [
        'username' => $username,
        'role'     => isAdminUser($username) ? 'admin' : 'user'
    ]);
}

function handleLogin() {
    $body     = json_decode(file_get_contents('php://input'), true);
    $username = trim($body['username'] ?? '');
    $password = $body['password'] ?? '';

    $foundUser = mongoFindOne(USERS_COLLECTION, [
        'username_key' => usernameKey($username)
    ]);

    if (!$foundUser) {
        jsonResponse(false, 'Invalid username or password.');
    }

    if (!password_verify($password, $foundUser['password_hash'])) {
        jsonResponse(false, 'Invalid username or password.');
    }

    createSession($foundUser['username']);
    jsonResponse(true, 'Login successful!', [
        'username' => $foundUser['username'],
        'role'     => isAdminUser($foundUser['username']) ? 'admin' : 'user'
    ]);
}

function handleLogout() {
    $token = $_COOKIE[SESSION_COOKIE_NAME] ?? '';
    if ($token) {
        requireCsrfToken();
        destroySession($token);
    }
    clearSessionCookies();
    jsonResponse(true, 'You have been logged out.');
}

function handleCheck() {
    $username = validateSession();

    if ($username) {

        jsonResponse(true, 'Session is valid.', [
            'username' => $username,
            'role' => isAdminUser($username) ? 'admin' : 'user'
        ]);
    } else {

        http_response_code(401);
        jsonResponse(false, 'Session expired. Please log in again.');
    }
}
