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

$username = validateSession();
if (!$username || !isAdminUser($username)) {
    http_response_code(403);
    jsonResponse(false, 'Administrator access is required.');
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    requireCsrfToken();
    handleAdminAction($username);
}
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    jsonResponse(false, 'Method not allowed.');
}

$users = mongoFindAll(USERS_COLLECTION);
$guests = mongoFindAll(GUESTS_COLLECTION);
$scores = mongoFindAll(SCORES_COLLECTION);
$friendMatches = mongoFindAll(FRIEND_MATCHES_COLLECTION);
usort($scores, fn($a, $b) => ($b['score'] ?? 0) - ($a['score'] ?? 0));
usort($friendMatches, fn($a, $b) => ($b['timestamp'] ?? 0) - ($a['timestamp'] ?? 0));

$publicUsers = array_map(fn($user) => [
    'username' => $user['username'],
    'display_name' => $user['display_name'] ?? $user['username'],
    'role' => isAdminUser($user['username']) ? 'admin' : 'user',
    'games_played' => (int) ($user['games_played'] ?? 0),
    'best_score' => (int) ($user['best_score'] ?? 0),
    'created_at' => $user['created_at'] ?? '',
    'blocked' => !empty($user['blocked'])
], $users);
$publicGuests = array_map(fn($guest) => [
    'player_name' => $guest['player_name'],
    'games_played' => (int) ($guest['games_played'] ?? 0),
    'last_played' => $guest['last_played'] ?? ''
], $guests);

jsonResponse(true, 'Dashboard data loaded.', [
    'playerCount' => count($publicUsers) + count($publicGuests),
    'gameCount' => array_sum(array_map(fn($user) => (int) ($user['games_played'] ?? 0), $users))
        + array_sum(array_map(fn($guest) => (int) ($guest['games_played'] ?? 0), $publicGuests)),
    'scoreCount' => count($scores),
    'users' => $publicUsers,
    'guests' => $publicGuests,
    'scores' => array_slice($scores, 0, 50),
    'friendMatches' => array_map(fn($match) => [
        'username' => $match['username'] ?? '',
        'player_name' => $match['player_name'] ?? '',
        'friend_name' => $match['friend_name'] ?? '',
        'player_score' => (int) ($match['player_score'] ?? 0),
        'friend_score' => (int) ($match['friend_score'] ?? 0),
        'player_correct' => (int) ($match['player_correct'] ?? 0),
        'friend_correct' => (int) ($match['friend_correct'] ?? 0),
        'winner' => $match['winner'] ?? '',
        'date' => $match['date'] ?? ''
    ], array_slice($friendMatches, 0, 50))
]);

function handleAdminAction($adminUsername) {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!is_array($body)) {
        http_response_code(400);
        jsonResponse(false, 'Invalid request body.');
    }

    $action = $body['action'] ?? '';
    $requestedUsername = $body['username'] ?? null;
    if (!is_string($action) || !is_string($requestedUsername)) {
        http_response_code(400);
        jsonResponse(false, 'Invalid account action or username.');
    }
    $targetUsername = trim($requestedUsername);
    if (!in_array($action, ['block', 'unblock', 'delete'], true)
        || !preg_match('/^[a-zA-Z0-9_]{3,20}$/', $targetUsername)) {
        http_response_code(400);
        jsonResponse(false, 'Invalid account action or username.');
    }
    if (strcasecmp($adminUsername, $targetUsername) === 0) {
        http_response_code(400);
        jsonResponse(false, 'You cannot manage your own administrator account.');
    }

    $targetUser = mongoFindOne(USERS_COLLECTION, [
        'username_key' => usernameKey($targetUsername)
    ]);
    if ($targetUser === null) {
        http_response_code(404);
        jsonResponse(false, 'Account not found.');
    }

    if (isAdminUser($targetUser['username'])) {
        http_response_code(403);
        jsonResponse(false, 'Administrator accounts cannot be blocked or deleted.');
    }

    if ($action === 'block' || $action === 'unblock') {
        $result = mongoCollection(USERS_COLLECTION)->updateOne(
            ['username_key' => usernameKey($targetUser['username'])],
            ['$set' => ['blocked' => $action === 'block']]
        );
        if ($result->getMatchedCount() !== 1) {
            http_response_code(500);
            jsonResponse(false, 'Could not save the account status.');
        }
        jsonResponse(true, $action === 'block' ? 'Account blocked from playing.' : 'Account unblocked.');
    }

    $usernameKey = usernameKey($targetUser['username']);
    mongoCollection(SCORES_COLLECTION)->deleteMany(['username_key' => $usernameKey]);
    mongoCollection(SESSIONS_COLLECTION)->deleteMany(['username_key' => $usernameKey]);
    mongoCollection(FRIEND_MATCHES_COLLECTION)->deleteMany(['username_key' => $usernameKey]);
    $deletedUser = mongoCollection(USERS_COLLECTION)->deleteOne([
        'username_key' => $usernameKey
    ]);
    if ($deletedUser->getDeletedCount() !== 1) {
        http_response_code(500);
        jsonResponse(false, 'Could not delete the account and its related data.');
    }

    $avatarFile = $targetUser['avatar_file'] ?? '';
    if (preg_match('/^[a-f0-9]{24}\.(jpg|png|webp)$/', $avatarFile) === 1) {
        $avatarPath = DATA_DIR . '/avatars/' . $avatarFile;
        if (is_file($avatarPath) && !@unlink($avatarPath)) {
            error_log('[admin] Could not remove deleted account avatar: ' . $avatarFile);
        }
    }

    jsonResponse(true, 'Account, saved scores, friend matches, and sessions deleted.');
}
