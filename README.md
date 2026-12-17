# F.R.I.D.A.Y.
...
### A Modern Desktop Companion

F.R.I.D.A.Y. is a Windows desktop application that brings system monitoring, productivity utilities, media integration, and desktop customization together in a unified interface.

Built with **Rust, Tauri 2, React, and TypeScript**, it combines native system capabilities with a modern frontend architecture to deliver a responsive and lightweight desktop experience.

<p align="center">
  <a href="https://github.com/Raldexx/FRIDAY">
    <img src="https://img.shields.io/github/stars/Raldexx/FRIDAY?style=flat-square" alt="GitHub Stars">
  </a>
  <a href="https://github.com/Raldexx/FRIDAY/releases">
    <img src="https://img.shields.io/github/v/release/Raldexx/FRIDAY?style=flat-square" alt="Latest Release">
  </a>
  <a href="https://github.com/Raldexx/FRIDAY/actions">
    <img src="https://img.shields.io/github/actions/workflow/status/Raldexx/FRIDAY/build.yml?style=flat-square" alt="Build Status">
  </a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#technology-stack">Technology Stack</a> ·
  <a href="#project-structure">Project Structure</a> ·
  <a href="#contributing">Contributing</a>
</p>

---

## Overview

F.R.I.D.A.Y. is designed to simplify everyday desktop interactions by combining frequently used utilities into a single application.

Instead of switching between multiple applications for system information, media tracking, file operations, and productivity tasks, users can access these tools through one consistent interface.

The project focuses on:

- Native desktop integration.
- Responsive and intuitive user interfaces.
- Lightweight application architecture.
- Windows 10 / 11 support.
- Practical everyday functionality.
- Customization and accessibility.

## Features

### System Monitoring

Monitor important system metrics through a centralized dashboard.

- Real-time CPU utilization.
- RAM usage and memory statistics.
- GPU temperature monitoring, depending on hardware support.
- Disk usage and available storage.
- Network download and upload speeds.
- System uptime.
- Top CPU-consuming processes.
- Historical performance charts.
- Interactive metric cards with 60-second history.

### Custom Dashboard

Arrange the main screen the way you want it.

- Nine cards: CPU, RAM, GPU, Network, Disk, Spotify, Processes, Notes and Timer.
- Show or hide each card, and make it half or full width.
- Drag cards into any order. Move-earlier and move-later buttons work from the keyboard.
- Profiles: three ready layouts (Standard, Minimal, Monitor) plus your own, up to 12. A ready profile can be put back to its original layout at any time.

### Hardware Insights

A report on how your computer behaved over the last 5, 15 or 60 minutes.

- Minimum, average and maximum for CPU, RAM, CPU temperature, GPU temperature and download speed, each with a small chart.
- Disk usage.
- A sensor that cannot be read shows "No data" instead of a made-up number.

### Smart Notifications

Windows notifications when something stays too high for too long.

- Rules for CPU, RAM, disk and temperature.
- A notification appears only when the value stays above the limit for a set time (30 seconds by default), and the same alert is not repeated until a cooldown has passed (10 minutes by default).
- Off by default. Works while the window is hidden in the tray.

### Media Integration

Access currently playing music information directly from the desktop.

- Spotify playback detection.
- Current track and artist information.
- Album artwork support.
- Playback progress information through optional API integration.
- Music visualizer.
- Recently played session history.

Spotify Web API integration is optional. Basic playback detection does not require a Spotify developer application.

### Image Tools

Built-in image processing utilities for common editing tasks.

**Image Editor**
- Grayscale conversion.
- Color inversion.
- Sepia filter.
- Blur.
- Brightness adjustment.
- Contrast adjustment.
- Live preview.

**Image Upscaling**
- Lanczos resampling.
- 2x, 3x, and 4x scaling.
- Browser-side processing.

### File Management

Organize files through a centralized interface.

- File categorization.
- Image, video, audio, document, code, archive, and application detection.
- File copying and moving operations.
- Simplified file organization workflow.

### Productivity Tools

A collection of lightweight tools for everyday tasks.

**Notes**
- Create, edit, and delete notes.
- Persistent local storage.
- Quick access to saved content.

**Timer & Stopwatch**
- Independent countdown and stopwatch modes.
- System notifications when countdowns finish.

**World Clock**
- Local time across 20 major cities.
- Searchable city list.
- Live time updates.

### Idle Mode

A minimal overlay that activates after a period of inactivity.

- Automatic activation after 15 minutes.
- Digital clock.
- CPU and RAM indicators.
- GPU temperature information when available.
- Return to the main interface through user interaction.

### Application Customization

Configure the application according to individual preferences.

- Light and dark themes.
- English, Turkish, and Spanish localization.
- Always-on-top window mode.
- Start with system.
- Eco, Normal, and Turbo performance modes.
- Custom artist themes.
- Optional background photo rotation.
- Interactive application tour.

### System Actions

Access common operating system operations.

- Restart.
- Shutdown.
- Sleep.
- Open Task Manager.
- Restart and shutdown ask for a second tap to confirm.
- If an action cannot be started, the reason is shown in the window and written to the log.

### Desktop Experience

The interface is designed around a clean and consistent desktop experience.

- Custom frameless window.
- Custom window controls.
- Resizable application window.
- Square-corner interface.
- Smooth transitions and animations.
- Native desktop functionality.

---

## Supported Platforms

F.R.I.D.A.Y. is a Windows-only application.

| Operating System | Architecture |
|---|---|
| Windows 10 / 11 | x64 |

Feature availability may depend on your hardware. For example, the GPU and CPU temperature can only be shown when the hardware reports them, and reading the CPU temperature may need administrator rights on some computers. A value that cannot be read is shown as "No data" (or "N/A").

---

## Technology Stack

F.R.I.D.A.Y. uses a hybrid architecture that combines a native Rust backend with a React-based frontend.

| Technology | Role |
|---|---|
| Rust | Native backend |
| Tauri 2 | Desktop application framework |
| React 18 | User interface |
| TypeScript | Type-safe frontend development |
| Tailwind CSS | Styling |
| Framer Motion | UI animations |
| Lucide React | Icon system |
| Vite | Frontend build tooling |
| sysinfo | System information |
| Tokio | Asynchronous runtime |

---

## Installation

### Prerequisites

To build F.R.I.D.A.Y. from source, install the following tools:

- [Node.js](https://nodejs.org/)
- [Rust](https://rustup.rs/)
- Cargo
- Git

Depending on your operating system, additional Tauri development dependencies may be required.

Refer to the [official Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/).

Verify your installations:

```bash
node --version
npm --version
rustc --version
cargo --version
```

### Clone the Repository

```bash
git clone https://github.com/Raldexx/FRIDAY.git
cd FRIDAY
```

### Install Dependencies

```bash
npm install
```

### Run in Development Mode

```bash
npm run tauri dev
```

This starts the development environment and launches the desktop application.

---

## Building from Source

Create a production build using:

```bash
npm run tauri build
```

The installers are written to:

```text
src-tauri/target/release/bundle/
```

Two formats are produced: NSIS (`.exe` setup) and MSI.

The first production build may take longer because Rust dependencies need to be compiled.

---

## Spotify Integration

F.R.I.D.A.Y. supports basic playback detection and optional Spotify Web API integration.

### Basic Playback Detection

Playback information is read from the Spotify window through the Windows API (WinAPI).

### Spotify Web API Setup

Additional Spotify information can be accessed by connecting a Spotify developer application.

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard/).
2. Create an application.
3. Enable the Spotify Web API.
4. Configure the following redirect URI:

```text
http://127.0.0.1:8888/callback
```

5. Configure the application in F.R.I.D.A.Y.
6. Connect your Spotify account.

F.R.I.D.A.Y. uses PKCE authentication, so a client secret is not required for this authorization flow.

---

## Project Structure

The project separates the frontend interface from the native desktop backend.

```text
FRIDAY/
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── build.yml
│
├── src/
│   ├── components/
│   │   ├── dashboard/
│   │   ├── modals/
│   │   ├── ui/
│   │   ├── ArtistBackground.tsx
│   │   ├── ErrorBoundary.tsx
│   │   ├── MetricCard.tsx
│   │   ├── ChartModal.tsx
│   │   ├── SpotifyPanel.tsx
│   │   └── TranslatorCard.tsx
│   │
│   ├── hooks/
│   ├── i18n/
│   ├── lib/
│   ├── store/
│   │   ├── storage.ts
│   │   └── system.ts
│   │
│   ├── assets/
│   ├── App.tsx
│   └── index.css
│
├── src-tauri/
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs
│   │   ├── alerts.rs
│   │   ├── applog.rs
│   │   ├── engine.rs
│   │   ├── error.rs
│   │   ├── insights.rs
│   │   ├── metrics.rs
│   │   ├── process_icon.rs
│   │   ├── spotify.rs
│   │   ├── spotify_api.rs
│   │   ├── storage.rs
│   │   ├── system_info.rs
│   │   ├── system_actions.rs
│   │   ├── files.rs
│   │   ├── active_window.rs
│   │   ├── auto_mode.rs
│   │   └── weather.rs
│   │
│   ├── capabilities/
│   ├── icons/
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── package.json
├── vite.config.ts
├── vitest.config.ts
└── README.md
```

---

## Development

F.R.I.D.A.Y. is developed using a modular architecture.

### Frontend

The frontend is responsible for:

- Rendering the application interface.
- Managing component state.
- Displaying system information.
- Handling user interactions.
- Providing application settings and customization.

### Backend

The Rust backend handles native functionality, including:

- System information retrieval.
- Operating system integration.
- Native desktop operations.
- File-related functionality.
- Communication between the frontend and the operating system.

### Frontend-Backend Communication

The frontend communicates with native Rust functionality through Tauri commands and its application API.

This separation keeps interface logic and system-level operations independent.

### Tests

```bash
npm test                      # frontend tests (Vitest)
cd src-tauri && cargo test    # backend tests
```

Frontend tests sit next to the code they cover (`*.test.ts`) and run without a browser or the Tauri runtime. They cover the helper functions, the log throttling, and the storage layer, including the one-time move of old `localStorage` data into the data files.

Backend tests cover, among others, the metrics engine, the data files, the log file, the error type and the Spotify login. Code that only exists on Windows (`#[cfg(windows)]`) is compiled by the Windows job in CI, but it is not covered by tests yet.

---

## Continuous Integration

F.R.I.D.A.Y. uses GitHub Actions. The workflows live in:

```text
.github/workflows/
```

| Workflow | Runs on | What it does |
|---|---|---|
| `ci.yml` | every push and pull request to `main` | Frontend: runs the tests and the production build. Backend: runs the Rust tests on Linux, and compiles the Rust code on Windows so the Windows-only code is checked too (the tests themselves are not run on Windows). |
| `build.yml` | tags starting with `v`, or manually | Builds the Windows installers and publishes the GitHub Release. The release name comes from the version in `src-tauri/tauri.conf.json`, so raise it before pushing the tag. |

See the [Actions tab](https://github.com/Raldexx/FRIDAY/actions) for workflow executions.

---

## Contributing

Contributions are welcome.

Whether you want to report a bug, suggest an improvement, or contribute code, your input is appreciated.

### Contribution Workflow

1. Fork the repository.
2. Create a dedicated branch for your changes.
3. Implement your changes.
4. Test your implementation.
5. Submit a Pull Request.

For larger changes, consider opening an issue first to discuss the proposed implementation.

### Reporting Issues

Use [GitHub Issues](https://github.com/Raldexx/FRIDAY/issues) to report bugs or suggest new features.

Please include relevant information such as:

- Operating system and version.
- Steps to reproduce the issue.
- Expected behavior.
- Actual behavior.
- Relevant logs or screenshots.

The app keeps a small log of errors at `%APPDATA%\com.raldexx.friday\logs\friday.log` (older entries in `friday.log.1` and `friday.log.2`). It is capped at about 1.5 MB in total and never contains your notes, settings or keys. Attaching it to an issue helps a lot.

---

## Security

Security is an important part of maintaining a reliable desktop application.

Please avoid publishing sensitive information, credentials, or private data in public issues.

For security-related concerns, use the repository's private vulnerability reporting options when available.

---

## License

See the repository's `LICENSE` file for licensing information.

---

## Acknowledgements

F.R.I.D.A.Y. is built on top of several open-source technologies and libraries.

Special thanks to the maintainers and contributors of the tools that make this project possible.

---

<p align="center">
  <strong>F.R.I.D.A.Y.</strong>
  <br>
  A modern desktop companion.
  <br><br>
  <a href="https://github.com/Raldexx/FRIDAY">Repository</a>
  ·
  <a href="https://github.com/Raldexx/FRIDAY/issues">Issues</a>
  ·
  <a href="https://github.com/Raldexx">Developer</a>
</p>
