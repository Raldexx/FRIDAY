# Security Policy

## Supported Versions

Only the latest release of F.R.I.D.A.Y. is actively maintained and receives security updates.

| Version | Supported |
|---------|-----------|
| 4.x (latest) | ✅ |
| 3.x and older | ❌ |

---

## Scope

F.R.I.D.A.Y. is a **local desktop application** — it does not run a server, expose network ports, or transmit personal data to any remote service. The attack surface is intentionally minimal.

### In scope

- Privilege escalation via system action commands (`shutdown`, `restart`, `sleep`)
- Unsafe use of Windows API (`winapi` / `EnumWindows`) allowing process injection or data leakage
- Tauri IPC command exposure — unauthorized frontend → backend command invocation
- Dependency vulnerabilities in Rust crates (`sysinfo`, `reqwest`, `winapi`, `tauri`) or npm packages
- Malicious input via Tauri `invoke()` calls leading to unintended system behavior

### Out of scope

- Vulnerabilities in WebView2, Chromium, or the underlying OS
- Physical access attacks
- Issues in versions that are no longer supported (3.x and older)
- Social engineering

---

## Data & Privacy

F.R.I.D.A.Y. collects **no personal data** and makes **no telemetry calls**.

| What | Where it goes |
|------|--------------|
| CPU / RAM / GPU / Disk stats | Local display only — never leaves the device |
| Network speed | Local display only |
| Spotify track info | Read from Windows window title, displayed locally, never transmitted |
| Spotify Web API (optional) | Only after you connect your own Spotify account (PKCE login). Requests go to Spotify's servers to read the current track and playback state. |
| Updates | At start-up the app asks GitHub whether a newer release exists (your IP is visible to GitHub). Nothing is installed without your confirmation, and only signed downloads are accepted. Can be turned off in Settings. |
| Weather | Fetched from [wttr.in](https://wttr.in) — your IP is sent to wttr.in as part of the HTTP request. No other data is sent. |
| App config / notes | Stored as JSON files in the app data folder (`settings.json`, `notes.json`, `secrets.json`; the optional Spotify login is in `spotify_auth.json`) — local only |
| Error log | `logs/friday.log` in the app data folder, capped at about 1.5 MB, local only. Contains error messages, never notes, settings or keys |

---

## Hardening

- **Content Security Policy.** The window may only load its own scripts and styles. Remote scripts, frames, plugins and network requests from the page are blocked; images may come from `https:` (Spotify album art). The policy is in `src-tauri/tauri.conf.json`.
- **Minimal window permissions.** `src-tauri/capabilities/default.json` lists only what the frontend really calls: minimize, maximize, close, drag and always-on-top. The shell plugin (which can open links and run programs) is not part of the app.
- **Fixed lists instead of free text.** `system_action` accepts only a known set of actions, and the data files can only be addressed by three fixed names, so a name can never point outside the app data folder.
- **Errors in a log, not on screen.** Failures are written to a size-capped local log file. See *Data & Privacy*.

---

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Report security issues privately via one of these methods:

1. **GitHub Private Vulnerability Reporting** *(preferred)*
   Go to: `Security` → `Advisories` → `Report a vulnerability`

2. **Email**
   If GitHub's private reporting is unavailable, contact the maintainer directly through the GitHub profile.

### What to include

- A clear description of the vulnerability
- Steps to reproduce
- Potential impact (what an attacker could achieve)
- Your suggested fix, if any

### Response timeline

| Stage | Target time |
|-------|-------------|
| Acknowledgement | Within 72 hours |
| Initial assessment | Within 7 days |
| Fix or mitigation | Within 30 days for critical, 90 days for others |

---

## Known Limitations

### Unsafe Rust code

The Spotify detection feature uses `unsafe` Rust to call Windows API functions (`EnumWindows`, `GetWindowTextW`, `OpenProcess`). This code:

- Runs with the **same privileges as the user** who launched F.R.I.D.A.Y. (no elevation)
- Only reads window titles — it does not inject code or modify other processes
- Is isolated to `src-tauri/src/spotify.rs` in the `find_spotify_title()` function

This is a known architectural limitation. A future version may replace this with a safer alternative (e.g. Windows Accessibility API or a dedicated COM interface).

### System actions

The `system_action` Tauri command can trigger `shutdown`, `restart`, and `sleep`. These commands:

- Are only invokable from the F.R.I.D.A.Y. frontend (same machine, same user)
- Require explicit user confirmation in the UI before execution
- Run with user-level privileges — no UAC elevation

### Stored keys are not encrypted

The optional Spotify login (`spotify_auth.json`) and anything saved in `secrets.json` are plain JSON files in the app data folder. They are protected only by your Windows user account: a program running as you can read them.

### No code signing

Released `.exe` and `.msi` files are currently **not code-signed**. Windows Defender SmartScreen may warn on first launch. This is a known limitation of the current CI/CD setup and will be addressed in a future release.

---

## Dependencies

Security-relevant dependencies are listed below. Please report vulnerabilities in these upstream — we will update our dependency versions promptly.

| Package | Type | Purpose |
|---------|------|---------|
| `tauri` v2 | Rust | Desktop framework & IPC |
| `sysinfo` v0.33 | Rust | System metrics |
| `reqwest` v0.12 | Rust | HTTP (weather fetch) |
| `winapi` v0.3 | Rust | Windows Spotify detection |
| `@tauri-apps/api` v2 | npm | Frontend ↔ Rust bridge |

To audit current dependency versions, run:
```bash
cargo audit        # Rust
npm audit          # Node
```
