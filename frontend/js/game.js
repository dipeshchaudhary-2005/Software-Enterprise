// Claude assistance was used in developing this file.
'use strict';

let gameState = null;

function createInitialState() {
    return {
        active:          false,
        score:           0,
        lives:           3,
        questionNum:     0,
        totalQuestions:  10,
        currentSolution: null,
        timerInterval:   null,
        timeLeft:        30,
        maxTime:         30,
        difficulty:      'medium',
        difficultyLocked: false,
        mode:            'single',
        players:         [],
        activePlayerIndex: 0,
        streak:          0,
        bestStreak:      0,
        correctCount:    0,
        sessionLog:      []
    };
}

document.addEventListener('DOMContentLoaded', function initGameListeners() {

    document.addEventListener('keydown', function onKeyDown(event) {
        if (event.key !== 'Enter') return;
        if (!gameState || !gameState.active) return;

        const feedbackVisible = !document.getElementById('feedback-overlay').classList.contains('hidden');
        if (!feedbackVisible) {
            submitAnswer();
        }
    });

    const answerInput = document.getElementById('answer-input');
    if (answerInput) {
        answerInput.addEventListener('input', function sanitiseInput() {
            let val = this.value;

            val = val.replace(/[^0-9]/g, '');

            if (val.length > 1) val = val.slice(-1);
            this.value = val;
        });
    }
});

function openDifficultyPicker() {
    if (currentRole === 'admin') {
        showView('admin');
        return;
    }
    if (currentRole === 'guest') {
        document.getElementById('player-mode-select').value = 'single';
        toggleFriendName();
    }
    closeModal();
    const error = document.getElementById('difficulty-error');
    error.classList.add('hidden');
    if (document.getElementById('player-mode-select').value === 'friend'
        && !document.getElementById('friend-name').value.trim()) {
        window.alert("Enter your friend's name before starting friend mode.");
        document.getElementById('friend-name').focus();
        return;
    }
    document.getElementById('difficulty-modal').classList.remove('hidden');
    document.querySelector('#difficulty-modal .difficulty-choice').focus();
}

function closeDifficultyPicker(event) {
    if (event && event.target !== document.getElementById('difficulty-modal')) return;
    document.getElementById('difficulty-modal').classList.add('hidden');
}

async function startGame(difficulty) {
    if (currentRole === 'admin') {
        showView('admin');
        return;
    }
    if (!['easy', 'medium', 'hard'].includes(difficulty)) {
        openDifficultyPicker();
        return;
    }

    gameState = createInitialState();
    const playerModeSelect = document.getElementById('player-mode-select');
    if (currentRole === 'guest') playerModeSelect.value = 'single';
    const mode = playerModeSelect.value;
    const friendName = document.getElementById('friend-name').value.trim();
    if (mode === 'friend' && (!friendName || friendName.length > 24)) {
        const error = document.getElementById('difficulty-error');
        error.textContent = "Enter your friend's name before starting friend mode.";
        error.classList.remove('hidden');
        return;
    }

    gameState.difficulty = difficulty;
    gameState.mode = mode;
    gameState.maxTime = { easy: 30, medium: 45, hard: 60 }[difficulty] || 45;
    gameState.timeLeft = gameState.maxTime;
    gameState.players = [{
        name: currentDisplayName || currentUser || 'Player 1',
        score: 0,
        lives: 3,
        streak: 0,
        bestStreak: 0,
        correctCount: 0
    }];
    if (mode === 'friend') {
        gameState.players.push({
            name: friendName,
            score: 0,
            lives: 3,
            streak: 0,
            bestStreak: 0,
            correctCount: 0
        });
    }
    gameState.activePlayerIndex = 0;
    restoreActivePlayerState();
    gameState.active = true;
    document.getElementById('game-difficulty-select').value = difficulty;
    document.getElementById('game-difficulty-select').disabled = false;
    closeDifficultyPicker();

    showView('game');
    updateHUD();
    updateTimerBar();
    await loadNextQuestion();
}

async function loadNextQuestion() {
    if (!gameState || !gameState.active) return;
    const round = gameState;

    if (gameState.questionNum >= gameState.totalQuestions) {
        await endGame();
        return;
    }

    gameState.questionNum++;
    gameState.currentSolution = null;
    gameState.difficultyLocked = false;
    document.getElementById('game-difficulty-select').disabled = false;

    const loadingEl  = document.getElementById('puzzle-loading');
    const puzzleImg  = document.getElementById('puzzle-image');
    const answerInput = document.getElementById('answer-input');
    const submitBtn  = document.getElementById('btn-submit');

    loadingEl.style.display = 'flex';
    loadingEl.innerHTML     = '<div class="spinner"></div><p>Fetching puzzle from Banana API...</p>';
    puzzleImg.classList.add('hidden');
    answerInput.value       = '';
    submitBtn.disabled      = true;
    updateHUD();

    try {
        const data = await fetchBananaPuzzle();
        if (gameState !== round || !round.active) return;
        gameState.currentSolution = data.solution;

        puzzleImg.onload = onPuzzleImageLoaded;

        puzzleImg.onerror = onPuzzleImageError;

        puzzleImg.src = data.question;

    } catch (error) {
        if (gameState !== round || !round.active) return;
        console.error('[game] Failed to load question:', error);
        loadingEl.replaceChildren();
        const title = document.createElement('p');
        title.style.color = 'var(--danger)';
        title.textContent = '⚠️ Failed to load puzzle';
        const reason = document.createElement('p');
        reason.style.cssText = 'font-size:0.82rem;color:var(--text-dim)';
        reason.textContent = error.message;
        const help = document.createElement('p');
        help.style.cssText = 'font-size:0.82rem;color:var(--text-dim)';
        help.textContent = 'Check your internet connection and try again.';
        loadingEl.append(title, reason, help);
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn-secondary';
        retry.textContent = 'Retry puzzle';
        retry.addEventListener('click', () => {
            if (gameState === round && round.active) round.questionNum--;
            loadNextQuestion();
        }, { once: true });
        loadingEl.appendChild(retry);
    }
}

async function fetchBananaPuzzle() {
    if (currentRole === 'admin') {
        throw new Error('Administrators cannot play the game.');
    }
    let proxyError;
    const isGuest = currentRole === 'guest';
    const headers = isGuest ? { 'X-Guest-Name': currentUser || '' } : {};

    try {
        // Fetch API documentation: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API
        const response = await fetch('api/banana.php', {
            headers,
            credentials: 'same-origin',
            cache: 'no-store'
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
            throw new Error(data.message || `Puzzle proxy returned HTTP ${response.status}`);
        }
        return normalizePuzzle(data);
    } catch (error) {
        proxyError = error;

        if (!isGuest) throw error;
        console.warn('[game] PHP puzzle proxy unavailable; trying the official API directly:', error.message);
    }

    try {
        // Banana API documentation: https://marcconrad.com/uob/banana/doc.php
        const response = await fetch('https://marcconrad.com/uob/banana/api.php?out=json&base64=yes', {
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(`Banana API returned HTTP ${response.status}`);
        return normalizePuzzle(await response.json(), true);
    } catch (directError) {
        throw new Error(`Puzzle service unavailable. Proxy: ${proxyError.message}. Banana API: ${directError.message}.`);
    }
}

function normalizePuzzle(data, questionIsBase64 = false) {
    if (!data || typeof data.question !== 'string' || data.question.length === 0 || data.question.length > 2000000) {
        throw new Error('Banana API returned an invalid puzzle image.');
    }
    const solution = Number(data.solution);
    if (!Number.isInteger(solution) || solution < 0 || solution > 9) {
        throw new Error('Banana API returned an invalid puzzle answer.');
    }

    let question = data.question;
    if (questionIsBase64) {
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(question)) {
            throw new Error('Banana API returned an invalid base64 image.');
        }
        try {
            const binary = atob(question);
            const isPng = binary.startsWith('\x89PNG\r\n\x1a\n');
            const isJpeg = binary.startsWith('\xff\xd8\xff');
            const isGif = binary.startsWith('GIF8');
            const isWebp = binary.startsWith('RIFF') && binary.slice(8, 12) === 'WEBP';
            const mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isGif ? 'image/gif' : isWebp ? 'image/webp' : null;
            if (!mimeType) throw new Error('Unsupported image format.');
            question = `data:${mimeType};base64,${question}`;
        } catch (error) {
            throw new Error(`Banana API image could not be decoded: ${error.message}`);
        }
    }

    return { question, solution };
}

function onPuzzleImageLoaded() {
    if (!gameState || !gameState.active) return;
    const loadingEl  = document.getElementById('puzzle-loading');
    const puzzleImg  = document.getElementById('puzzle-image');
    const submitBtn  = document.getElementById('btn-submit');
    const answerInput = document.getElementById('answer-input');

    loadingEl.style.display = 'none';
    puzzleImg.classList.remove('hidden');
    submitBtn.disabled = false;

    answerInput.focus();

    document.getElementById('game-turn-indicator').textContent =
        `${getActivePlayer().name} · ${gameState.difficulty[0].toUpperCase()}${gameState.difficulty.slice(1)}`;
    startTimer();
}

function onPuzzleImageError() {
    if (!gameState || !gameState.active) return;
    console.warn('[game] Puzzle image failed to load. Retrying...');
    document.getElementById('puzzle-loading').innerHTML =
        '<p style="color:var(--danger)">⚠️ Image error. Retrying...</p>';

    const round = gameState;

    setTimeout(() => {
        if (gameState !== round || !round.active) return;
        round.questionNum--;
        loadNextQuestion();
    }, 2000);
}

function startTimer() {
    if (!gameState || !gameState.active) return;

    stopTimer();

    gameState.timeLeft = gameState.maxTime;
    updateTimerBar();

    gameState.timerInterval = setInterval(onTimerTick, 1000);
}

function onTimerTick() {
    gameState.timeLeft--;
    updateTimerBar();

    if (gameState.timeLeft <= 0) {
        stopTimer();
        handleTimeout();
    }
}

function stopTimer() {
    if (gameState.timerInterval !== null) {
        clearInterval(gameState.timerInterval);
        gameState.timerInterval = null;
    }
}

function updateTimerBar() {
    const pct     = (gameState.timeLeft / gameState.maxTime) * 100;
    const bar     = document.getElementById('timer-bar');
    const text    = document.getElementById('timer-text');
    const container = document.querySelector('.timer-bar-container');
    const danger  = gameState.timeLeft <= 10;

    container.setAttribute('aria-valuemax', String(gameState.maxTime));
    container.setAttribute('aria-valuenow', String(gameState.timeLeft));
    bar.style.width = pct + '%';
    text.textContent = gameState.timeLeft + 's';
    bar.classList.toggle('danger', danger);
    text.style.color = danger ? 'var(--danger)' : 'var(--text-dim)';
}

function changeGameDifficulty(difficulty) {
    const timeByDifficulty = { easy: 30, medium: 45, hard: 60 };
    if (!gameState || !gameState.active || gameState.difficultyLocked || !timeByDifficulty[difficulty]) {
        if (gameState) document.getElementById('game-difficulty-select').value = gameState.difficulty;
        return;
    }

    gameState.difficulty = difficulty;
    gameState.maxTime = timeByDifficulty[difficulty];
    document.getElementById('game-turn-indicator').textContent =
        `${getActivePlayer().name} · ${difficulty[0].toUpperCase()}${difficulty.slice(1)}`;

    if (gameState.timerInterval !== null) {
        startTimer();
    } else {
        gameState.timeLeft = gameState.maxTime;
        updateTimerBar();
    }
}

function getActivePlayer() {
    return gameState.players[gameState.activePlayerIndex];
}

function restoreActivePlayerState() {
    const player = getActivePlayer();
    gameState.score = player.score;
    gameState.lives = player.lives;
    gameState.streak = player.streak;
    gameState.bestStreak = player.bestStreak;
    gameState.correctCount = player.correctCount;
}

function saveActivePlayerState() {
    const player = getActivePlayer();
    player.score = gameState.score;
    player.lives = gameState.lives;
    player.streak = gameState.streak;
    player.bestStreak = gameState.bestStreak;
    player.correctCount = gameState.correctCount;
}

function roundIsOver() {
    return gameState.questionNum >= gameState.totalQuestions
        || gameState.players.every(player => player.lives <= 0);
}

function advanceTurn() {
    if (gameState.mode !== 'friend') return;
    for (let offset = 1; offset <= gameState.players.length; offset++) {
        const index = (gameState.activePlayerIndex + offset) % gameState.players.length;
        if (gameState.players[index].lives > 0) {
            gameState.activePlayerIndex = index;
            restoreActivePlayerState();
            return;
        }
    }
}

function continueRound() {
    hideFeedback();
    if (roundIsOver()) {
        endGame();
        return;
    }
    advanceTurn();
    updateHUD();
    loadNextQuestion();
}

function submitAnswer() {
    if (!gameState || !gameState.active || gameState.currentSolution === null) return;

    const answerInput = document.getElementById('answer-input');
    const rawValue    = answerInput.value.trim();

    if (rawValue === '') {
        answerInput.classList.add('shake');

        setTimeout(() => answerInput.classList.remove('shake'), 480);
        return;
    }

    stopTimer();
    gameState.difficultyLocked = true;
    document.getElementById('game-difficulty-select').disabled = true;

    const playerAnswer = parseInt(rawValue, 10);
    const isCorrect    = playerAnswer === gameState.currentSolution;

    const timeBonus    = isCorrect ? Math.round((gameState.timeLeft / gameState.maxTime) * 100) : 0;
    const basePoints   = isCorrect ? 50 : 0;
    const streakBonus  = (isCorrect && gameState.streak >= 2) ? (gameState.streak - 1) * 10 : 0;
    const totalPoints  = basePoints + timeBonus + streakBonus;

    if (isCorrect) {
        gameState.score        += totalPoints;
        gameState.streak++;
        gameState.bestStreak    = Math.max(gameState.bestStreak, gameState.streak);
        gameState.correctCount++;
    } else {
        gameState.streak = 0;
        gameState.lives--;
    }
    saveActivePlayerState();

    gameState.sessionLog.push({
        questionNum: gameState.questionNum,
        answer:      playerAnswer,
        solution:    gameState.currentSolution,
        correct:     isCorrect,
        points:      totalPoints,
        timeUsed:    gameState.maxTime - gameState.timeLeft
    });

    updateHUD();
    showFeedback(isCorrect, totalPoints, gameState.currentSolution);

    setTimeout(continueRound, 1800);
}

function handleTimeout() {
    if (!gameState.active) return;

    gameState.streak = 0;
    gameState.lives--;
    gameState.difficultyLocked = true;
    document.getElementById('game-difficulty-select').disabled = true;
    saveActivePlayerState();

    gameState.sessionLog.push({
        questionNum: gameState.questionNum,
        answer:      null,
        solution:    gameState.currentSolution,
        correct:     false,
        points:      0,
        timeUsed:    gameState.maxTime,
        timeout:     true
    });

    updateHUD();
    showFeedback(false, 0, gameState.currentSolution,   true);

    setTimeout(continueRound, 1800);
}

function showFeedback(correct, points, solution, timeout = false) {
    const overlay  = document.getElementById('feedback-overlay');
    const card     = document.getElementById('feedback-card');
    const icon     = document.getElementById('feedback-icon');
    const text     = document.getElementById('feedback-text');
    const pointsEl = document.getElementById('feedback-points');

    overlay.classList.remove('hidden');
    card.className = 'feedback-card ' + (correct ? 'correct' : 'wrong');

    if (correct) {
        icon.textContent = '🎉';
        text.textContent = gameState.streak > 2 ? `${gameState.streak}x Streak! 🔥` : 'Correct!';
        pointsEl.textContent = `+${points} points`;
        launchConfetti();
    } else if (timeout) {
        icon.textContent = '⏰';
        text.textContent = "Time's up!";
        pointsEl.textContent = `The answer was ${solution}`;
    } else {
        icon.textContent = '❌';
        text.textContent = 'Wrong!';
        pointsEl.textContent = `The answer was ${solution}`;
    }
}

function hideFeedback() {
    document.getElementById('feedback-overlay').classList.add('hidden');
}

function updateHUD() {
    const hearts = '❤️'.repeat(Math.max(0, gameState.lives)) +
                   '🖤'.repeat(Math.max(0, 3 - gameState.lives));

    document.getElementById('game-lives').textContent      = hearts;
    document.getElementById('game-score').textContent      = gameState.score;
    document.getElementById('game-question-num').textContent = gameState.questionNum;
    document.getElementById('game-turn-indicator').textContent =
        `${getActivePlayer().name} · ${gameState.difficulty[0].toUpperCase()}${gameState.difficulty.slice(1)}`;
}

async function endGame() {
    if (!gameState || !gameState.active) return;
    const completedGame = gameState;
    gameState.active = false;
    stopTimer();

    if (gameState.score > 0 && gameState.mode === 'single' && currentRole !== 'guest') {
        await saveScore(gameState.score, gameState.correctCount, gameState.bestStreak);
    }
    if (gameState.mode === 'friend' && currentRole === 'user') {
        const [player, friend] = completedGame.players;
        await saveFriendMatch(
            friend.name,
            player.score,
            player.correctCount,
            friend.score,
            friend.correctCount
        );
    }
    const guestPlayers = completedGame.players.filter((player, index) =>
        currentRole === 'guest' || (completedGame.mode === 'friend' && index > 0)
    );
    if (guestPlayers.length > 0) {
        try {
            const response = await fetch('api/guests.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ players: guestPlayers.map(player => player.name) })
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || `Server returned HTTP ${response.status}`);
            }
        } catch (error) {
            console.error('[game] Could not record guest players:', error);
        }
    }
    if (gameState !== completedGame || !document.getElementById('view-game').classList.contains('active')) return;

    const winner = gameState.players.reduce((best, player) => player.score > best.score ? player : best);
    const isDraw = gameState.mode === 'friend'
        && gameState.players.every(player => player.score === gameState.players[0].score);
    const perfect = winner.correctCount === gameState.totalQuestions;
    const great = winner.score >= 600;

    document.getElementById('gameover-icon').textContent  = perfect ? '🏆' : great ? '⭐' : '🎯';
    document.getElementById('gameover-title').textContent =
        gameState.mode === 'friend' ? isDraw ? "It's a draw!" : `${winner.name} wins!` : perfect ? 'Perfect Round!' : great ? 'Great Score!' : 'Game Over!';
    document.getElementById('gameover-sub').textContent =
        gameState.mode === 'friend' ? 'Friend match results:' : currentRole === 'guest' ? `Guest round for ${currentUser}.` : "Here's how you did:";
    document.getElementById('go-score').textContent = winner.score;
    document.getElementById('go-correct').textContent = `${winner.correctCount}/${gameState.totalQuestions}`;
    document.getElementById('go-streak').textContent = winner.bestStreak;
    const friendResults = document.getElementById('friend-results');
    friendResults.classList.toggle('hidden', gameState.mode !== 'friend');
    friendResults.innerHTML = gameState.mode === 'friend'
        ? gameState.players.map(player =>
            `<div><strong>${escapeHtml(player.name)}</strong>: ${player.score.toLocaleString()} points · ${player.correctCount} correct · ${player.lives} lives left</div>`
        ).join('')
        : '';

    showView('gameover');
}

function quitGame() {
    stopTimer();
    if (gameState) gameState.active = false;
    document.getElementById('game-difficulty-select').disabled = true;
    document.getElementById('friend-results').classList.add('hidden');
    showView('menu');
    loadMenuStats();
}

function launchConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    const ctx    = canvas.getContext('2d');

    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;

    const colours   = ['#ffd700', '#ffffff', '#4ade80', '#f472b6', '#60a5fa', '#fb923c'];
    const particles = Array.from({ length: 90 }, () => ({
        x:       Math.random() * canvas.width,
        y:       -10 - Math.random() * 80,
        vx:      (Math.random() - 0.5) * 7,
        vy:      Math.random() * 5 + 3,
        color:   colours[Math.floor(Math.random() * colours.length)],
        w:       Math.random() * 9 + 4,
        h:       Math.random() * 5 + 3,
        rot:     Math.random() * 360,
        rotVel:  (Math.random() - 0.5) * 12
    }));

    let frameCount = 0;
    const MAX_FRAMES = 65;

    // Sync confetti updates with browser repaints.
    function drawFrame() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        particles.forEach(p => {

            p.x   += p.vx;
            p.y   += p.vy;
            p.rot += p.rotVel;
            p.vy  += 0.15;

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot * Math.PI / 180);
            ctx.globalAlpha = Math.max(0, 1 - frameCount / MAX_FRAMES);
            ctx.fillStyle   = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });

        frameCount++;
        if (frameCount < MAX_FRAMES) {
            requestAnimationFrame(drawFrame);
        } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }

    requestAnimationFrame(drawFrame);
}
