'use strict';

function showView(viewName) {
    if (currentRole === 'admin' && ['game', 'gameover', 'menu', 'leaderboard'].includes(viewName)) {
        showView('admin');
        return;
    }
    if (viewName === 'admin' && currentRole !== 'admin') {
        showView(currentRole ? 'menu' : 'auth');
        return;
    }
    if (viewName === 'leaderboard' && currentRole === 'guest') {
        showView('menu');
        return;
    }

    document.querySelectorAll('.view').forEach(view => {
        view.classList.remove('active');
    });

    const target = document.getElementById('view-' + viewName);
    if (!target) {
        console.error('[app] Unknown view:', viewName);
        return;
    }

    target.classList.add('active');

    switch (viewName) {
        case 'leaderboard':

            loadLeaderboard(currentLbMode || 'global');
            break;

        case 'menu':

            loadMenuStats();
            break;

        case 'admin':
            loadAdminDashboard();
            break;

        case 'auth':

            const loginForm    = document.getElementById('form-login');
            const registerForm = document.getElementById('form-register');
            if (loginForm)    loginForm.reset();
            if (registerForm) registerForm.reset();
            break;
    }
}

function toggleTheme() {
    const nextTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem('bb_theme', nextTheme);
    const button = document.getElementById('theme-toggle');
    button.textContent = nextTheme === 'light' ? '🌙 Dark' : '☀️ Light';
    button.setAttribute('aria-label', `Switch to ${nextTheme === 'light' ? 'dark' : 'light'} mode`);
}

document.documentElement.dataset.theme = localStorage.getItem('bb_theme') === 'light' ? 'light' : 'dark';

document.addEventListener('DOMContentLoaded', function initializeThemeButton() {
    const button = document.getElementById('theme-toggle');
    if (button) {
        const isLight = document.documentElement.dataset.theme === 'light';
        button.textContent = isLight ? '🌙 Dark' : '☀️ Light';
        button.setAttribute('aria-label', `Switch to ${isLight ? 'dark' : 'light'} mode`);
    }
});

function showHowToPlay() {
    const modal = document.getElementById('how-to-play-modal');
    if (modal) modal.classList.remove('hidden');
}

function closeModal() {
    const modal = document.getElementById('how-to-play-modal');
    if (modal) modal.classList.add('hidden');
    const difficultyModal = document.getElementById('difficulty-modal');
    if (difficultyModal) difficultyModal.classList.add('hidden');
}

document.addEventListener('keydown', function onGlobalKeydown(event) {
    if (event.key === 'Escape') {
        closeModal();
    }
});

window.addEventListener('resize', function onWindowResize() {
    const canvas = document.getElementById('confetti-canvas');
    if (canvas) {
        canvas.width  = window.innerWidth;
        canvas.height = window.innerHeight;
    }
});
