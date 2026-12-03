// Claude assistance was used in developing this file.
'use strict';

let currentUser = null;
let currentRole = null;
let currentDisplayName = null;

const GUEST_KEY = 'bb_guest_name';

localStorage.removeItem('bb_token');

function csrfHeaders(headers = {}) {
    const match = document.cookie.match(/(?:^|;\s*)bb_csrf=([^;]+)/);
    if (!match) return headers;
    return { ...headers, 'X-CSRF-Token': decodeURIComponent(match[1]) };
}

document.addEventListener('DOMContentLoaded', checkExistingSession);

async function checkExistingSession() {
    try {

        // Fetch API documentation: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API
        const response = await fetch('api/auth.php?action=check', {
            credentials: 'same-origin'
        });

        const data = await response.json();

        if (response.ok && data.success) {

            currentUser = data.username;
            currentRole = data.role || 'user';
            currentDisplayName = data.displayName || data.username;
            showAuthenticatedHome();
        } else {

            restoreGuestOrShowAuth();
        }
    } catch (error) {

        console.warn('[auth] Session check failed:', error.message);
        showView('auth');
    }
}

function restoreGuestOrShowAuth() {
    const guestName = sessionStorage.getItem(GUEST_KEY);
    if (guestName) {
        currentUser = guestName;
        currentRole = 'guest';
        currentDisplayName = guestName;
        updateMenuIdentity();
        showView('menu');
        return;
    }
    currentUser = null;
    currentRole = null;
    currentDisplayName = null;
    clearProfileAvatar();
    showView('auth');
}

function updateMenuIdentity() {
    const isGuest = currentRole === 'guest';
    const usernameEl = document.getElementById('menu-username');
    const logoutButton = document.getElementById('btn-logout');
    const stats = document.querySelector('.menu-stats');
    const adminButton = document.getElementById('btn-admin-nav');
    const leaderboardButton = document.getElementById('btn-leaderboard-nav');
    const profileButton = document.getElementById('btn-edit-profile');
    const playButton = document.getElementById('btn-play');
    const playerModeSelect = document.getElementById('player-mode-select');
    const isAdmin = currentRole === 'admin';
    const isRegistered = currentRole === 'user' || currentRole === 'admin';
    const friendModeOption = playerModeSelect?.querySelector('option[value="friend"]');
    if (usernameEl) usernameEl.textContent = `${currentDisplayName || currentUser || 'Player'}${isGuest ? ' (Guest)' : ''}`;
    if (logoutButton) logoutButton.textContent = isGuest ? '↩ Exit' : '⏏ Logout';
    if (logoutButton) logoutButton.setAttribute('aria-label', isGuest ? 'Exit guest session' : 'Logout');
    if (stats) stats.classList.toggle('hidden', isGuest || isAdmin);
    if (adminButton) adminButton.classList.toggle('hidden', currentRole !== 'admin');
    if (leaderboardButton) leaderboardButton.classList.toggle('hidden', isGuest || isAdmin);
    if (playButton) playButton.classList.toggle('hidden', isAdmin);
    const howToButton = document.getElementById('btn-how');
    if (howToButton) howToButton.classList.toggle('hidden', isAdmin);
    if (friendModeOption) friendModeOption.disabled = isGuest;
    if (isGuest && playerModeSelect) playerModeSelect.value = 'single';
    toggleFriendName();
    document.querySelectorAll('.menu-hero, .game-options').forEach(element => {
        element.classList.toggle('hidden', isAdmin);
    });
    if (profileButton) profileButton.classList.toggle('hidden', !isRegistered || isAdmin);
    const profileForm = document.getElementById('form-profile');
    if (profileForm && (!isRegistered || isAdmin)) profileForm.classList.add('hidden');
    const gameoverLeaderboard = document.getElementById('btn-go-leaderboard');
    if (gameoverLeaderboard) gameoverLeaderboard.classList.toggle('hidden', isGuest);
    if (isRegistered && !isAdmin) loadProfile();
    else clearProfileAvatar();
}

function showAuthenticatedHome() {
    updateMenuIdentity();
    showView(currentRole === 'admin' ? 'admin' : 'menu');
}

function toggleGuestForm() {
    const form = document.getElementById('form-guest');
    const input = document.getElementById('guest-name');
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) input.focus();
}

async function startGuest(event) {
    event.preventDefault();
    const name = document.getElementById('guest-name').value.trim();
    const errorEl = document.getElementById('guest-error');
    if (!name || name.length > 24) {
        showErrorMsg(errorEl, 'Enter a name between 1 and 24 characters.');
        return;
    }
    if (/[\u0000-\u001f\u007f]/.test(name)) {
        showErrorMsg(errorEl, 'Please use a name without control characters.');
        return;
    }

    let sessionResponse;
    let sessionData;
    try {
        sessionResponse = await fetch('api/auth.php?action=check', {
            credentials: 'same-origin'
        });
        sessionData = await sessionResponse.json();
    } catch (error) {
        // Guest play remains available in static previews without the PHP backend.
        console.warn('[auth] Could not check for a registered session before guest mode:', error);
    }

    if (sessionResponse && sessionResponse.ok && sessionData && sessionData.success) {
        try {
            const response = await fetch('api/auth.php?action=logout', {
                method: 'POST',
                headers: csrfHeaders(),
                credentials: 'same-origin'
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || `Server returned HTTP ${response.status}`);
            }
        } catch (error) {
            showErrorMsg(errorEl, 'Could not start guest mode. Please try again.');
            console.error('[auth] Could not clear the registered session for guest mode:', error);
            return;
        }
    }

    sessionStorage.setItem(GUEST_KEY, name);
    currentUser = name;
    currentRole = 'guest';
    currentDisplayName = name;
    updateMenuIdentity();
    showView('menu');
}

function toggleFriendName() {
    const playerModeSelect = document.getElementById('player-mode-select');
    if (currentRole === 'guest' && playerModeSelect.value === 'friend') {
        playerModeSelect.value = 'single';
    }
    const isFriendMode = currentRole !== 'guest' && playerModeSelect.value === 'friend';
    const nameGroup = document.getElementById('friend-name-group');
    nameGroup.classList.toggle('hidden', !isFriendMode);
}

function switchTab(tab) {
    const loginForm    = document.getElementById('form-login');
    const registerForm = document.getElementById('form-register');
    const tabLogin     = document.getElementById('tab-login');
    const tabRegister  = document.getElementById('tab-register');

    const isLogin = tab === 'login';

    loginForm.classList.toggle('hidden', !isLogin);
    registerForm.classList.toggle('hidden', isLogin);

    tabLogin.classList.toggle('active', isLogin);
    tabRegister.classList.toggle('active', !isLogin);

    tabLogin.setAttribute('aria-selected', String(isLogin));
    tabRegister.setAttribute('aria-selected', String(!isLogin));

    clearAllErrors();
}

async function handleLogin(event) {
    event.preventDefault();
    clearAllErrors();

    const username  = document.getElementById('login-username').value.trim();
    const password  = document.getElementById('login-password').value;
    const errorEl   = document.getElementById('login-error');
    const submitBtn = document.getElementById('btn-login');

    if (!username || !password) {
        showErrorMsg(errorEl, 'Please enter your username and password.');
        return;
    }

    setLoading(submitBtn, true);

    try {

        const response = await fetch('api/auth.php?action=login', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body:    JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (data.success) {
            sessionStorage.removeItem(GUEST_KEY);
            currentUser = data.username;
            currentRole = data.role || 'user';
            currentDisplayName = data.displayName || data.username;

            showAuthenticatedHome();
        } else {
            showErrorMsg(errorEl, data.message || 'Login failed. Please try again.');
        }
    } catch (error) {
        showErrorMsg(errorEl, 'Could not connect to the server. Is PHP running? (Run start-server.bat)');
        console.error('[auth] Login error:', error);
    } finally {
        setLoading(submitBtn, false);
    }
}

async function handleRegister(event) {
    event.preventDefault();
    clearAllErrors();

    const username  = document.getElementById('reg-username').value.trim();
    const password  = document.getElementById('reg-password').value;
    const confirm   = document.getElementById('reg-confirm').value;
    const errorEl   = document.getElementById('reg-error');
    const submitBtn = document.getElementById('btn-register');

    if (!username || !password) {
        showErrorMsg(errorEl, 'Please fill in all fields.');
        return;
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        showErrorMsg(errorEl, 'Username must be 3–20 characters (letters, numbers, underscores).');
        return;
    }
    if (password.length < 6) {
        showErrorMsg(errorEl, 'Password must be at least 6 characters.');
        return;
    }
    if (password !== confirm) {
        showErrorMsg(errorEl, 'Passwords do not match.');
        return;
    }

    setLoading(submitBtn, true);

    try {

        const response = await fetch('api/auth.php?action=register', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body:    JSON.stringify({ username, password })
        });

        const data = await response.json();

        if (data.success) {
            sessionStorage.removeItem(GUEST_KEY);
            currentUser = data.username;
            currentRole = data.role || 'user';
            currentDisplayName = data.displayName || data.username;

            showAuthenticatedHome();
        } else {
            showErrorMsg(errorEl, data.message || 'Registration failed. Please try again.');
        }
    } catch (error) {
        showErrorMsg(errorEl, 'Could not connect to the server. Is PHP running? (Run start-server.bat)');
        console.error('[auth] Register error:', error);
    } finally {
        setLoading(submitBtn, false);
    }
}

async function handleLogout() {
    if (currentRole === 'user' || currentRole === 'admin') {
        try {
            const response = await fetch('api/auth.php?action=logout', {
                method: 'POST',
                headers: csrfHeaders(),
                credentials: 'same-origin'
            });
            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data.message || `Server returned HTTP ${response.status}`);
            }
        } catch (error) {
            console.error('[auth] Server logout failed; keeping the session active:', error);
            return;
        }
    }

    currentUser = null;
    currentRole = null;
    currentDisplayName = null;
    clearProfileAvatar();
    sessionStorage.removeItem(GUEST_KEY);
    showView('auth');
}

function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    if (input) {
        input.type = input.type === 'password' ? 'text' : 'password';
    }
}

function showErrorMsg(el, message) {
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
}

function clearAllErrors() {
    ['login-error', 'reg-error'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = '';
            el.classList.add('hidden');
        }
    });
}

function setLoading(button, isLoading) {
    if (!button) return;
    button.disabled = isLoading;
    const textEl   = button.querySelector('.btn-text');
    const loaderEl = button.querySelector('.btn-loader');
    if (textEl)   textEl.style.opacity   = isLoading ? '0.5' : '1';
    if (loaderEl) loaderEl.classList.toggle('hidden', !isLoading);
}
