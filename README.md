<div align="center">

<img src="src-tauri/icons/128x128.png" width="96" alt="P.D.C.C. logo">

# P.D.C.C.

**Personal Desktop Control Center**

System monitoring, storage insight and everyday tools for Windows, in one lightweight app.

[![Latest release](https://img.shields.io/github/v/release/Raldexx/FRIDAY?style=flat-square&label=release)](https://github.com/Raldexx/FRIDAY/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Raldexx/FRIDAY/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Raldexx/FRIDAY/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20x64-0078D4?style=flat-square)
![Built with](https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri%202-333333?style=flat-square)

[**Download**](https://github.com/Raldexx/FRIDAY/releases/latest) · [Features](#features) · [Privacy](#privacy) · [Development](#development) · [Support](#support)

</div>

---

<table>
<tr>
<td width="50%"><img src="docs/screenshots/dark.png" alt="P.D.C.C. dashboard in the dark theme"></td>
<td width="50%"><img src="docs/screenshots/light.png" alt="P.D.C.C. dashboard in the light theme"></td>
</tr>
<tr>
<td align="center">Dark</td>
<td align="center">Light</td>
</tr>
</table>

## Overview

P.D.C.C. brings the information and utilities you reach for during the day into a single window that stays out of the way. It reads system metrics natively in Rust, draws its interface with React, and lowers its own memory and processor use while hidden in the tray.

> P.D.C.C. was previously released as **F.R.I.D.A.Y.** Upgrading keeps your settings and notes. See [Upgrading from F.R.I.D.A.Y.](#upgrading-from-friday)

## Features

| Area | What you get |
|---|---|
| **Dashboard** | Live CPU, RAM, GPU, network and disk cards with 60-second history |
| **Profiles** | Separate layouts that can switch by time, running program, song or game |
| **Insights** | Hardware report and configurable alerts |
| **Storage** | Folder and drive analysis that only reads |
| **Applications** | Running apps, launcher and Windows startup management |
| **Tools** | Notes, image editing, local AI upscaling, file sorting, world clock |

### Monitoring

- Eight cards (CPU, RAM, GPU, Network, Disk, Spotify, Processes, Notes) that can be reordered, resized or hidden.
- Values turn yellow from 75 % and gradually red.
- Reports over the last 5, 15 or 60 minutes with minimum, average and maximum values.
- Windows notifications when CPU, RAM, disk or temperature stays above your limit. Off by default.
- A sensor that cannot be read shows “No data” rather than an estimate.

### Profiles and automation

- Ready-made and custom profiles, up to 12, also selectable from the tray menu.
- Each profile remembers its cards, appearance and navigation bar position.
- Game tracking with a report after each session.

### Storage and applications

- **Storage analyzer:** largest folders, file types and files.
- **Application manager:** see what is running, start programs and turn startup entries on or off.

### Tools

- **Images:** filters and adjustments, AI upscaling (Real-ESRGAN) that runs on your computer, and sorting a folder by file type (copy or move).
- **Notes** and a searchable **world clock**.
- **Spotify:** current track and history, with optional Web API connection.

### Interface

- Navigation bar that can be dragged to any edge of the window.
- Compact and wide window layouts.
- Graphite dark theme, light grey and blue light theme, or your own picture.
- English, Turkish and Spanish.
- Idle screen, always-on-top option and Eco, Normal and Turbo sampling modes.

## Installation

1. Open the [latest release](https://github.com/Raldexx/FRIDAY/releases/latest).
2. Download `PDCC_<version>_x64-setup.exe` (recommended) or the `.msi` package.
3. Run the installer.

The installer is not code-signed, so Windows SmartScreen may show a warning on first launch. Download only from this repository’s Releases page.

**Requirements:** Windows 10 or 11 (x64) with the Microsoft Edge WebView2 runtime. Some readings, such as temperatures, depend on your hardware and may require administrator rights.

### Updates

The app checks GitHub for a newer version at start-up and installs it only after you confirm. Update packages are cryptographically signed. The check can be turned off in Settings.

### Upgrading from F.R.I.D.A.Y.

- **Installed with `setup.exe`:** the old application is removed automatically.
- **Installed with `.msi`:** uninstall F.R.I.D.A.Y. yourself. Do not choose to delete application data.

## Privacy

Your settings and notes are stored on your computer. P.D.C.C. has no account system and no telemetry. It connects to the internet only for:

| Service | Purpose | When |
|---|---|---|
| GitHub | Update check and download | At start-up; can be turned off |
| wttr.in | Weather | While the app is running |
| Spotify | Track details | Only if you connect your account |

As with any web request, these services can see your IP address. Settings can be exported to a file and restored.

## Spotify setup (optional)

Basic track detection works without an account. For extra details:

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard/) with the Web API enabled.
2. Add the redirect URI `http://127.0.0.1:8888/callback`.
3. Enter the client ID in P.D.C.C. and connect. PKCE is used, so no client secret is needed.

## Development

**Prerequisites:** [Node.js](https://nodejs.org/), [Rust](https://rustup.rs/), Git and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
git clone https://github.com/Raldexx/FRIDAY.git
cd FRIDAY
npm ci
npm run tauri dev
```

| Command | Purpose |
|---|---|
| `npm test` | Frontend tests (Vitest) |
| `cargo test` (in `src-tauri`) | Backend tests |
| `npm run tauri build` | Installers in `src-tauri/target/release/bundle/` |

Release builds also create signed update files, so they need the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` environment variables. Forks should use their own key pair and update endpoint.

### Architecture

| Layer | Technology | Responsibility |
|---|---|---|
| Backend (`src-tauri/`) | Rust, Tauri 2, Tokio, sysinfo | Metrics, Windows integration, files, updates |
| Frontend (`src/`) | React 18, TypeScript, Tailwind CSS | Interface, settings, localisation |

The two communicate through Tauri commands.

### Continuous integration

`ci.yml` tests and builds every pull request to `main`, including a Windows compile check. `build.yml` publishes a release when a `v*` tag is pushed.

## Contributing

1. Open an [issue](https://github.com/Raldexx/FRIDAY/issues) before starting a large change.
2. Create a branch and keep the change focused.
3. Make sure the tests pass.
4. Open a pull request against `main`.

## Support

Report bugs and request features through [GitHub Issues](https://github.com/Raldexx/FRIDAY/issues). Include your Windows version, steps to reproduce and, if possible, the log file:

```text
%APPDATA%\com.raldexx.friday\logs\pdcc.log
```

The log is limited in size and does not contain your notes, settings or keys.

## Security

Please do not report vulnerabilities in public issues. See the [Security Policy](SECURITY.md).

## License

Released under the [MIT License](LICENSE). Third-party components keep their own licenses.

---

<div align="center">

Developed by [Raldexx](https://github.com/Raldexx)

</div>
