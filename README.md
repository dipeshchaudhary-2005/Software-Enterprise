# BananaBrain 🍌

A browser-based math puzzle game built for CIS046-3 Software For Enterprise.

Built with: **HTML5 · CSS3 · Vanilla JavaScript · PHP 8**

---

## How to Run

1. Install **PHP 8.1 or later** with the cURL and MongoDB extensions, and install Composer.
2. Create a MongoDB Atlas database user and allow your current IP in Atlas **Network Access**.
3. In PowerShell, from the project root, set the Atlas URI and database name before starting the server:
   ```
   $env:BB_MONGODB_URI = 'mongodb+srv://<db_user>:<url_encoded_password>@<cluster-host>/'
   $env:BB_MONGODB_DATABASE = 'bananabrain'
   .\start-server.bat
   ```
   Keep the URI private; do not put it in JavaScript or commit it. The URI is only available to processes started from that PowerShell window.
4. Open your browser and visit: **http://localhost:8000**

Install project dependencies from the project root with `composer install`. If Composer is not on PATH, use the Composer PHAR installed for this Windows account:

```
& 'C:\xampp\php\php.exe' "$env:LOCALAPPDATA\Composer\composer.phar" install
```

### Where things go

- **`frontend/`** contains everything that makes up the part you see and use in your browser: the page, styles, and game scripts.
- **`backend/`** contains the PHP server and API endpoints. MongoDB Atlas stores accounts, sessions, scores, guests, and friend matches; profile avatar files remain local.
- **`README.md`**, **`start-server.bat`**, and **`.gitignore`** stay at the project root. The launcher starts PHP using the backend router, which connects the frontend to the backend.

### Admin account setup

There is no default admin account. The admin account is bootstrapped from server environment variables. In PowerShell, choose a unique username and a strong password of at least 8 characters before starting PHP:

```powershell
$env:BB_ADMIN_USERNAME = "your_admin_name"
$env:BB_ADMIN_PASSWORD = "use-a-long-unique-password"
.\start-server.bat
```

The account is created automatically on the first API request. Keep these values private and do not commit them. There is no public admin signup or role toggle. If the configured username already exists, its password must match the configured password before it receives admin access. Administrators can use the dashboard but cannot play or submit scores.

---

## Project Structure

```
Banana Api/
├── frontend/               # Browser interface (what players see and use)
│   ├── index.html          # Main game page
│   ├── css/
│   │   └── style.css       # Colors, layout, and themes
│   └── js/
│       ├── auth.js         # Login, registration, and sessions
│       ├── profile.js      # Player profile and avatar
│       ├── game.js         # Game rules, timer, and puzzle display
│       ├── leaderboard.js  # Scores and player statistics
│       ├── admin.js        # Admin dashboard interface
│       └── app.js          # Page navigation and shared UI
│
├── backend/                # Server functionality (runs with PHP)
│   ├── router.php          # Connects browser pages/assets to PHP API; protects private data
│   ├── api/
│   │   ├── helpers.php     # Shared MongoDB connection, collections, and sessions
│   │   ├── auth.php        # Registration, login, logout, and session checks
│   │   ├── banana.php      # Puzzle API proxy and validation
│   │   ├── guests.php      # Records names and completed games for guest players
│   │   ├── profile.php     # Registered-user profile and avatar operations
│   │   ├── leaderboard.php # Score saving and statistics
│   │   └── admin.php       # Admin-only account and score overview
│   └── data/
│       ├── avatars/            # Uploaded profile pictures (local file storage)
│       ├── .htaccess           # Additional protection for Apache hosting
│       ├── friend_matches.json # Legacy data file; not read by the current API
│       ├── guests.json         # Legacy data file; not read by the current API
│       ├── scores.json         # Legacy data file; not read by the current API
│       ├── sessions.json       # Legacy data file; not read by the current API
│       └── users.json          # Legacy data file; not read by the current API
│
├── start-server.bat        # One-click PHP server launcher
├── README.md               # Project guide
└── .gitignore              # Files Git should not save
```

---

## Game modes

- **Difficulty:** Choose Easy (30 seconds per puzzle), Medium (45 seconds), or Hard (60 seconds) after selecting Play. You can also change difficulty during a puzzle; the timer resets to the new level's full duration. The countdown begins after the puzzle image loads; a timeout shows the answer and advances to the next puzzle.
- **Players:** Registered players can choose single-player or alternating two-player turns on the same device. Each player has separate lives, streaks, and score for the round. Guests are restricted to single-player.
- **Guest:** Enter a display name to play without registering. Guest scores are not submitted to the leaderboard. After a round completes, guest names and completed-game counts appear separately in the admin dashboard; friend-mode participants are recorded there as guests too.
- **Profile:** Registered users can edit their display name and upload a JPEG, PNG, or WebP profile picture (up to 256 KB). Login usernames remain fixed; guest profiles are not editable.
- **Appearance:** Use the theme button to switch between dark and light mode; the choice is saved in the browser.
- **Admin dashboard:** Shows all registered accounts, guest/test player names and game counts, single-player score summaries, and recorded friend-match results. Admins can block or unblock regular accounts from playing, or delete an account along with its saved scores, friend matches, and sessions. Administrator accounts cannot be managed this way. Guest logins are shown as "Guest (no login)." Dashboard access and play restrictions are enforced by the PHP API.
- **Friend-match leaderboard:** Registered players can see their own friend-match scores and winner under My Scores. Friend results are also available to administrators in the admin dashboard; they are not added to the public global leaderboard.

## Four Themes Addressed

### 1. Version Control
- Git tracks changes to the project. The repository has `main` and `feature/play-with-friend` branches; the feature branch includes the same-device alternating two-player mode, while guests are restricted to single-player.
- Frontend and backend code is divided into modules, which helps keep related responsibilities organized. This is code organization, while Git branches and commits track changes to that code.
- In the video, show the actual branch and commit history and explain how you used it to develop and integrate the friend-play feature.

### 2. Event-Driven Programming
Events used in this project:
| Event | Source | Handler |
|---|---|---|
| `DOMContentLoaded` | Browser | `checkExistingSession()` |
| `submit` (form) | Login/Register form | `handleLogin()`, `handleRegister()` |
| `keydown` (Enter) | Document | `submitAnswer()` |
| `input` | Answer field | Digit sanitiser |
| `change` | Player mode/difficulty selectors | Friend-name visibility and difficulty update |
| `setInterval` tick | Timer | `onTimerTick()` |
| `setTimeout` | Feedback and image retry | Continue round or retry puzzle |
| `img.onload` | Puzzle image | `onPuzzleImageLoaded()` |
| `img.onerror` | Puzzle image | `onPuzzleImageError()` |
| `requestAnimationFrame` | Browser | Confetti animation loop |
| `click` | All buttons | Various handlers |
| `resize` | Window | Canvas resize |
| `keydown` (Escape) | Document | `closeModal()` |

### 3. Interoperability
```
[Browser JS]
     │  Fetch API — HTTP GET — JSON
     ▼
[backend/api/banana.php]  ←── Server-side proxy and validation
     │  cURL — HTTPS GET
     ▼
[Banana API]  (https://marcconrad.com/uob/banana/)
     │  JSON: { question: "<base64 image>", solution: <int> }
     ▼
[backend/api/banana.php]  ←── Parses and validates response
     │  JSON response
     ▼
[Browser JS]  ←── Renders puzzle image + stores solution
```

**Protocols used:** HTTP between the local browser and PHP server; HTTPS from PHP to the external API; JSON for API messages; cURL and Fetch API as HTTP clients.
**External API:** Banana API by Marc Conrad — https://marcconrad.com/uob/banana/doc.php

The PHP proxy requests the API's base64 image response, validates it, and returns it as an image data URI. If the API instead returns an approved HTTPS image URL, the proxy accepts that URL. If the PHP proxy is unavailable, guest play tries the official HTTPS API directly; registered-player requests require the PHP proxy.

### 4. Virtual Identity
- **Registration:** Username + BCRYPT-hashed password stored in the MongoDB `users` collection
- **Login:** `password_verify()` checks the submitted password against the stored hash
- **Session token:** Generated using `random_bytes(32)` (64-character hex representation of 256 bits of random data)
- **Session cookie:** Token is stored in an `HttpOnly`, `SameSite=Lax` cookie and is not readable by JavaScript
- **Authenticated requests:** The browser sends the cookie automatically on same-origin requests; state-changing requests also include a CSRF token
- **Logout:** The MongoDB session is invalidated and the browser's session and CSRF cookies are expired
- **Session expiry:** 24-hour TTL enforced server-side
- **Transport security:** Cookies are marked `Secure` on HTTPS deployments; local HTTP development does not set that flag
- **Guest identity:** Display name stored in browser `sessionStorage`; guests do not receive an account or leaderboard score.
- **Admin identity:** Provisioned from private server environment variables; the API verifies the admin role for dashboard access.

MongoDB Atlas stores application records in separate collections. The session token is never exposed to frontend JavaScript or stored in `localStorage`. The JSON files listed in `backend/data/` are legacy files and are not read by the current API; this project does not include a migration script. Uploaded profile pictures are stored locally in `backend/data/avatars/`.

---

## External Resources & References

| Source | Used For | Reference in Code |
|---|---|---|
| Banana API by Marc Conrad | Puzzle images and solutions | `backend/api/banana.php`, `frontend/js/game.js` |
| MongoDB PHP Library | Atlas database connection and collection operations | `backend/api/helpers.php`, `composer.json` |
| PHP password_hash docs | BCRYPT password hashing | `backend/api/auth.php` |
| PHP random_bytes docs | Secure session token generation | `backend/api/helpers.php` |
| Google Fonts — Outfit | Typography | `frontend/index.html` |
| OWASP Authentication Cheat Sheet | Authentication and session guidance | `backend/api/helpers.php` (comment) |
| MDN Web Docs — Fetch API | HTTP requests from JavaScript | `frontend/js/auth.js`, `frontend/js/game.js`, `frontend/js/leaderboard.js` |

---

## Academic Declaration

This project was produced for CIS046-3 Software For Enterprise at the University of Bedfordshire.

- The Banana API is provided by Marc Conrad (University of Bedfordshire)
- MDN Web Docs Fetch API documentation is cited alongside the JavaScript API requests
- Claude assisted with `frontend/js/auth.js`, `frontend/js/leaderboard.js`, `frontend/js/game.js`, `frontend/js/profile.js`, and all PHP files in `backend/`. File-level comments identify these AI-assisted files; the remaining frontend source files were written by the author.
- External resources and documentation are listed above and cited in comments near their use in the source code.
