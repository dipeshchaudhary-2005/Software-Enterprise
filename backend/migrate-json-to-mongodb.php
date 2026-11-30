<?php

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/api/helpers.php';
ensureMongoDatabase();

$legacyFiles = [
    USERS_COLLECTION => DATA_DIR . '/users.json',
    SESSIONS_COLLECTION => DATA_DIR . '/sessions.json',
    SCORES_COLLECTION => DATA_DIR . '/scores.json',
    GUESTS_COLLECTION => DATA_DIR . '/guests.json',
    FRIEND_MATCHES_COLLECTION => DATA_DIR . '/friend_matches.json'
];

$importedCounts = [];
foreach ($legacyFiles as $collectionName => $filePath) {
    if (!is_file($filePath)) {
        $importedCounts[$collectionName] = 0;
        continue;
    }

    $contents = file_get_contents($filePath);
    if ($contents === false) {
        throw new RuntimeException('Could not read legacy data file: ' . basename($filePath));
    }

    $documents = json_decode($contents, true);
    if (!is_array($documents) || json_last_error() !== JSON_ERROR_NONE) {
        throw new RuntimeException('Invalid JSON in legacy data file: ' . basename($filePath));
    }

    $collection = mongoCollection($collectionName);
    $importedCounts[$collectionName] = 0;

    foreach ($documents as $index => $document) {
        if (!is_array($document)) {
            throw new RuntimeException('Invalid record in legacy data file: ' . basename($filePath));
        }

        if ($collectionName === USERS_COLLECTION) {
            if (!isset($document['username']) || !is_string($document['username'])) {
                throw new RuntimeException('Invalid user record in legacy data file.');
            }
            $document['username_key'] = usernameKey($document['username']);
            $filter = ['username_key' => $document['username_key']];
        } elseif ($collectionName === SESSIONS_COLLECTION) {
            if (!isset($document['token'], $document['username'])) {
                throw new RuntimeException('Invalid session record in legacy data file.');
            }
            $document['username_key'] = usernameKey($document['username']);
            $filter = ['token' => $document['token']];
        } elseif ($collectionName === GUESTS_COLLECTION) {
            if (!isset($document['player_name']) || !is_string($document['player_name'])) {
                throw new RuntimeException('Invalid guest record in legacy data file.');
            }
            $document['player_name_key'] = strtolower($document['player_name']);
            $filter = ['player_name_key' => $document['player_name_key']];
        } else {
            if (!isset($document['username']) || !is_string($document['username'])) {
                throw new RuntimeException('Invalid record in legacy data file: ' . basename($filePath));
            }
            $document['username_key'] = usernameKey($document['username']);
            $stableId = substr(hash('sha256', $collectionName . ':' . $index . ':' . serialize($document)), 0, 24);
            $filter = ['_id' => new MongoDB\BSON\ObjectId($stableId)];
        }

        unset($document['_id']);
        $result = $collection->updateOne(
            $filter,
            ['$setOnInsert' => $document],
            ['upsert' => true]
        );
        $importedCounts[$collectionName] += $result->getUpsertedCount();
    }
}

foreach ($importedCounts as $collectionName => $count) {
    echo $collectionName . ': ' . $count . " record(s) imported\n";
}
