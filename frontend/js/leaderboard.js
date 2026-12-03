// Claude assistance was used in developing this file.
'use strict';

let currentLbMode = 'global';

async function saveScore(score, correct, streak) {
    if (currentRole !== 'user') {
        console.warn('[leaderboard] Cannot save score: no registered player session.');
        return;
    }

    try {

        // Fetch API documentation: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API
        const response = await fetch('api/leaderboard.php?action=save', {
            method:  'POST',
            headers: csrfHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'same-origin',
            body: JSON.stringify({ score, correct, streak })
        });

        const data = await response.json();
        if (!data.success) {
            console.warn('[leaderboard] Score save failed:', data.message);
        }
    } catch (error) {

        console.warn('[leaderboard] Could not save score (server unreachable):', error.message);
    }
}

async function saveFriendMatch(friendName, playerScore, playerCorrect, friendScore, friendCorrect) {
    if (currentRole !== 'user') {
        console.warn('[leaderboard] Cannot save friend match: no registered player session.');
        return;
    }

    try {
        const response = await fetch('api/leaderboard.php?action=save-friend', {
            method: 'POST',
            headers: csrfHeaders({ 'Content-Type': 'application/json' }),
            credentials: 'same-origin',
            body: JSON.stringify({ friendName, playerScore, playerCorrect, friendScore, friendCorrect })
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
            throw new Error(data.message || `Server returned HTTP ${response.status}`);
        }
    } catch (error) {
        console.error('[leaderboard] Friend match save failed:', error);
    }
}

async function loadLeaderboard(mode = 'global') {
    currentLbMode = mode;

    const tabGlobal = document.getElementById('lb-tab-global');
    const tabMine   = document.getElementById('lb-tab-mine');
    if (tabGlobal) tabGlobal.classList.toggle('active', mode === 'global');
    if (tabMine)   tabMine.classList.toggle('active',   mode === 'mine');

    const list = document.getElementById('lb-list');
    if (!list) return;

    list.innerHTML = '<div class="lb-loading">⏳ Loading scores...</div>';

    try {

        const response = await fetch(`api/leaderboard.php?action=get&mode=${mode}`, {
            credentials: 'same-origin'
        });

        const data = await response.json();

        if (!data.success) {
            list.innerHTML = `<div class="lb-loading">⚠️ ${data.message}</div>`;
            return;
        }

        const entries = data.entries;
        const friendMatches = data.friendMatches || [];

        if ((!entries || entries.length === 0) && friendMatches.length === 0) {
            const msg = mode === 'mine'
                ? "You haven't played any games yet. Play now to get on the board!"
                : 'No scores yet. Be the first to play!';
            list.innerHTML = `<div class="lb-loading">${msg}</div>`;
            return;
        }

        list.innerHTML = '';

        (entries || []).forEach((entry, index) => {
            const rank      = index + 1;
            const rankLabel = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank;
            const isMe      = entry.username === currentUser;
            const displayName = entry.display_name || entry.username;

            const entryEl = document.createElement('div');
            entryEl.className = 'lb-entry' + (isMe ? ' mine' : '');
            entryEl.setAttribute('aria-label', `Rank ${rank}: ${displayName} — ${entry.score} points`);

            entryEl.innerHTML = `
                <span class="lb-rank rank-${Math.min(rank, 4)}">${rankLabel}</span>
                <span class="lb-user">${escapeHtml(displayName)}${isMe ? ' 👤' : ''}</span>
                <div class="lb-right">
                    <div class="lb-score">${entry.score.toLocaleString()} pts</div>
                    <div class="lb-date">${escapeHtml(entry.date || '')}</div>
                </div>
            `;

            entryEl.style.animationDelay = (index * 0.05) + 's';
            list.appendChild(entryEl);
        });

        if (friendMatches.length > 0) {
            const heading = document.createElement('h3');
            heading.className = 'friend-match-heading';
            heading.textContent = 'Play with a friend results';
            list.appendChild(heading);

            friendMatches.forEach(match => {
                const matchEl = document.createElement('div');
                matchEl.className = 'lb-entry friend-match-entry mine';
                matchEl.innerHTML = `
                    <span class="lb-user">${escapeHtml(match.player_name)} vs ${escapeHtml(match.friend_name)}</span>
                    <div class="friend-match-details">
                        <span>${Number(match.player_score).toLocaleString()} – ${Number(match.friend_score).toLocaleString()} pts</span>
                        <span>${Number(match.player_correct)}/10 – ${Number(match.friend_correct)}/10 correct</span>
                        <strong>${escapeHtml(match.winner === 'Draw' ? 'Draw' : `${match.winner} won`)}</strong>
                    </div>
                    <div class="lb-right">
                        <div class="lb-date">${escapeHtml(match.date || '')}</div>
                    </div>
                `;
                list.appendChild(matchEl);
            });
        }

    } catch (error) {
        list.innerHTML = `<div class="lb-loading">⚠️ Could not load scores: ${escapeHtml(error.message)}</div>`;
        console.error('[leaderboard] Load error:', error);
    }
}

async function loadMenuStats() {
    if (!currentUser || !['user', 'admin'].includes(currentRole)) return;

    const usernameEl = document.getElementById('menu-username');
    if (usernameEl) usernameEl.textContent = currentUser;

    try {

        const response = await fetch('api/leaderboard.php?action=stats', {
            credentials: 'same-origin'
        });

        const data = await response.json();

        if (data.success) {
            const bestEl  = document.getElementById('stat-best');
            const gamesEl = document.getElementById('stat-games');
            const rankEl  = document.getElementById('stat-rank');

            if (bestEl)  bestEl.textContent  = data.bestScore   > 0 ? data.bestScore.toLocaleString() : '—';
            if (gamesEl) gamesEl.textContent = data.gamesPlayed > 0 ? data.gamesPlayed                : '—';
            if (rankEl)  rankEl.textContent  = data.rank        ? `#${data.rank}`                      : '—';
        }
    } catch (error) {

        console.warn('[leaderboard] Could not load stats:', error.message);
    }
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g,  '&amp;')
        .replace(/</g,  '&lt;')
        .replace(/>/g,  '&gt;')
        .replace(/"/g,  '&quot;')
        .replace(/'/g,  '&#039;');
}
