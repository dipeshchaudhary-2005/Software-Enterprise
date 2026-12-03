<?php
// Claude assistance was used in developing this file.

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Guest-Name');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/helpers.php';
ensureMongoDatabase();

$username = validateSession();
$guestName = trim($_SERVER['HTTP_X_GUEST_NAME'] ?? '');

if ($username && isAdminUser($username)) {
    http_response_code(403);
    jsonResponse(false, 'Administrators cannot play the game.');
}
if ($username && isUserBlocked($username)) {
    http_response_code(403);
    jsonResponse(false, 'This account is blocked from playing.');
}

$guestLength = preg_match_all('/./us', $guestName);
if (!$username && ($guestName === '' || $guestLength === false || $guestLength > 24 || preg_match('/[\x00-\x1F\x7F]/', $guestName))) {
    http_response_code(401);
    jsonResponse(false, 'Enter a valid guest name or log in to play.');
}

// Banana API documentation: https://marcconrad.com/uob/banana/doc.php
$bananaApiUrl = 'https://marcconrad.com/uob/banana/api.php?out=json&base64=yes';

$curlHandle = curl_init();
curl_setopt_array($curlHandle, [
    CURLOPT_URL            => $bananaApiUrl,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 20,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_USERAGENT      => 'BananaBrain-Game/1.0 (CIS046-3 UoB Assignment)',
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
]);

$rawResponse = curl_exec($curlHandle);
$httpCode    = curl_getinfo($curlHandle, CURLINFO_HTTP_CODE);
$curlError   = curl_error($curlHandle);
$contentType = curl_getinfo($curlHandle, CURLINFO_CONTENT_TYPE);
curl_close($curlHandle);

if ($curlError || $rawResponse === false) {
    http_response_code(502);
    jsonResponse(false, 'Could not reach the Banana API: ' . ($curlError ?: 'empty response'));
}

if ($httpCode !== 200) {
    http_response_code(502);
    jsonResponse(false, "Banana API returned HTTP {$httpCode}. Please try again.");
}

$apiData = json_decode($rawResponse, true);

if (!is_array($apiData) || !isset($apiData['question'], $apiData['solution'])) {
    http_response_code(502);
    jsonResponse(false, 'Banana API returned invalid JSON. ' . (json_last_error_msg() ?: (string) $contentType));
}

$solution = filter_var($apiData['solution'], FILTER_VALIDATE_INT);
if ($solution === false || $solution < 0 || $solution > 9 || !is_string($apiData['question'])) {
    http_response_code(502);
    jsonResponse(false, 'Banana API returned an invalid puzzle.');
}

$question = trim($apiData['question']);
$imageBytes = base64_decode($question, true);
$imageInfo = $imageBytes !== false ? @getimagesizefromstring($imageBytes) : false;
$mimeTypes = [
    'image/png' => 'png',
    'image/jpeg' => 'jpg',
    'image/gif' => 'gif',
    'image/webp' => 'webp'
];

if ($imageInfo && isset($mimeTypes[$imageInfo['mime']])) {
    $question = 'data:' . $imageInfo['mime'] . ';base64,' . base64_encode($imageBytes);
} else {
    $imageUrl = filter_var($question, FILTER_VALIDATE_URL);
    $imageHost = $imageUrl ? strtolower((string) parse_url($imageUrl, PHP_URL_HOST)) : '';
    if (!$imageUrl || strtolower((string) parse_url($imageUrl, PHP_URL_SCHEME)) !== 'https'
        || !in_array($imageHost, ['marcconrad.com', 'www.sanfoh.com'], true)) {
        http_response_code(502);
        jsonResponse(false, 'Banana API did not return a supported puzzle image.');
    }
}

echo json_encode([
    'success'     => true,
    'question'    => $question,
    'solution'    => $solution,
    'fetched_by'  => $username ?: $guestName,
    'source'      => 'Banana API by Marc Conrad — https://marcconrad.com/uob/banana/',
    'timestamp'   => date('c')
]);
