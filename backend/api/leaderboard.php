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

$action = $_GET['action'] ?? '';

switch ($action) {
    case 'save':

        if (!$username) {
            http_response_code(401);
            jsonResponse(false, 'Unauthorized. Please log in.');
        }
        if (isAdminUser($username)) {
            http_response_code(403);
            jsonResponse(false, 'Administrators cannot submit game scores.');
        }
        if (isUserBlocked($username)) {
            http_response_code(403);
            jsonResponse(false, 'This account is blocked from playing.');
        }
        requireCsrfToken();
        handleSaveScore($username);
        break;

    case 'save-friend':
        if (!$username) {
            http_response_code(401);
            jsonResponse(false, 'Unauthorized. Please log in.');
        }
        if (isAdminUser($username)) {
            http_response_code(403);
            jsonResponse(false, 'Administrators cannot save game results.');
        }
        if (isUserBlocked($username)) {
            http_response_code(403);
            jsonResponse(false, 'This account is blocked from playing.');
        }
        requireCsrfToken();
        handleSaveFriendMatch($username);
        break;

    case 'get':

        handleGetScores($username, $_GET['mode'] ?? 'global');
        break;

    case 'stats':

        if (!$username) {
            http_response_code(401);
            jsonResponse(false, 'Unauthorized.');
        }
        handleGetStats($username);
        break;

    default:
        http_response_code(400);
        jsonResponse(false, 'Invalid or missing action parameter.');
}

function handleSaveScore($username) {

    $body   = json_decode(file_get_contents('php://input'), true);
    $score  = max(0, intval($body['score']   ?? 0));
    $correct = max(0, intval($body['correct'] ?? 0));
    $streak = max(0, intval($body['streak']  ?? 0));

    mongoCollection(SCORES_COLLECTION)->insertOne([
        'username' => $username,
        'username_key' => usernameKey($username),
        'score'    => $score,
        'correct'  => $correct,
        'streak'   => $streak,
        'date'     => date('d M Y'),
        'timestamp'=> time()
    ]);

    mongoCollection(USERS_COLLECTION)->updateOne(
        ['username_key' => usernameKey($username)],
        [
            '$inc' => ['games_played' => 1],
            '$max' => ['best_score' => $score]
        ]
    );

    jsonResponse(true, 'Score saved successfully.', ['score' => $score]);
}

function handleSaveFriendMatch($username) {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!is_array($body)) {
        http_response_code(400);
        jsonResponse(false, 'Invalid friend match data.');
    }

    $friendName = $body['friendName'] ?? null;
    $playerScore = filter_var($body['playerScore'] ?? null, FILTER_VALIDATE_INT);
    $friendScore = filter_var($body['friendScore'] ?? null, FILTER_VALIDATE_INT);
    $playerCorrect = filter_var($body['playerCorrect'] ?? null, FILTER_VALIDATE_INT);
    $friendCorrect = filter_var($body['friendCorrect'] ?? null, FILTER_VALIDATE_INT);
    $friendNameLength = is_string($friendName) ? preg_match_all('/./us', trim($friendName)) : false;
    if (!is_string($friendName) || trim($friendName) === ''
        || $friendNameLength === false || $friendNameLength > 24
        || preg_match('/[\x00-\x1F\x7F]/u', $friendName)
        || $playerScore === false || $friendScore === false
        || $playerScore < 0 || $friendScore < 0
        || $playerCorrect === false || $friendCorrect === false
        || $playerCorrect < 0 || $playerCorrect > 10
        || $friendCorrect < 0 || $friendCorrect > 10) {
        http_response_code(400);
        jsonResponse(false, 'Invalid friend match details.');
    }

    $playerName = $username;
    $user = mongoFindOne(USERS_COLLECTION, [
        'username_key' => usernameKey($username)
    ]);
    if ($user !== null) {
        $playerName = $user['display_name'] ?? $user['username'];
    }
    $winner = $playerScore === $friendScore
        ? 'Draw'
        : ($playerScore > $friendScore ? $playerName : trim($friendName));

    mongoCollection(FRIEND_MATCHES_COLLECTION)->insertOne([
        'username' => $username,
        'username_key' => usernameKey($username),
        'player_name' => $playerName,
        'friend_name' => trim($friendName),
        'player_score' => $playerScore,
        'friend_score' => $friendScore,
        'player_correct' => $playerCorrect,
        'friend_correct' => $friendCorrect,
        'winner' => $winner,
        'date' => date('d M Y'),
        'timestamp' => time()
    ]);

    jsonResponse(true, 'Friend match saved.', ['winner' => $winner]);
}

function handleGetScores($currentUser, $mode) {
    $scores = $mode === 'mine' && $currentUser
        ? mongoFindAll(SCORES_COLLECTION, ['username_key' => usernameKey($currentUser)])
        : mongoFindAll(SCORES_COLLECTION);

    if ($mode === 'mine') {

        if (!$currentUser) {
            jsonResponse(false, 'Login required to view your scores.');
        }
        $scores = array_values(array_filter(
            $scores,
            fn($s) => usernameKey($s['username'] ?? '') === usernameKey($currentUser)
        ));
    } else {

        $bestPerUser = [];
        foreach ($scores as $s) {
            $u = $s['username'];
            if (!isset($bestPerUser[$u]) || $s['score'] > $bestPerUser[$u]['score']) {
                $bestPerUser[$u] = $s;
            }
        }
        $scores = array_values($bestPerUser);
    }

    usort($scores, fn($a, $b) => $b['score'] - $a['score']);

    $entries = array_slice($scores, 0, 50);
    $usersByName = [];
    foreach (mongoFindAll(USERS_COLLECTION) as $user) {
        $usersByName[strtolower($user['username'])] = $user['display_name'] ?? $user['username'];
    }
    foreach ($entries as &$entry) {
        $entry['display_name'] = $usersByName[strtolower($entry['username'])] ?? $entry['username'];
    }
    unset($entry);

    $friendMatches = [];
    if ($mode === 'mine' && $currentUser) {
        $friendMatches = mongoFindAll(FRIEND_MATCHES_COLLECTION, [
            'username_key' => usernameKey($currentUser)
        ]);
        usort($friendMatches, fn($a, $b) => ($b['timestamp'] ?? 0) - ($a['timestamp'] ?? 0));
        $friendMatches = array_slice($friendMatches, 0, 50);
    }

    jsonResponse(true, 'OK', ['entries' => $entries, 'friendMatches' => $friendMatches]);
}

function handleGetStats($username) {

    $userData = mongoFindOne(USERS_COLLECTION, [
        'username_key' => usernameKey($username)
    ]);

    $scores      = mongoFindAll(SCORES_COLLECTION);
    $bestPerUser = [];
    foreach ($scores as $s) {
        $u = $s['username'];
        $bestPerUser[$u] = max($bestPerUser[$u] ?? 0, $s['score']);
    }
    arsort($bestPerUser);

    $rank = null;
    $pos  = 1;
    foreach ($bestPerUser as $user => $score) {
        if ($user === $username) {
            $rank = $pos;
            break;
        }
        $pos++;
    }

    jsonResponse(true, 'OK', [
        'bestScore'   => $userData['best_score']   ?? 0,
        'gamesPlayed' => $userData['games_played'] ?? 0,
        'rank'        => $rank
    ]);
}
