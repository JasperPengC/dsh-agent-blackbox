# Changelog

## [0.2.0] - 2026-12-05

### Added

- Bundled core v0.2.1: explicit successful / failed / unknown tool results,
  pending calls, unknown-cost comparison, parse diagnostics and failure navigation.

### Fixed

- The panel now follows DSH's resolved light/dark theme immediately, including
  system preference changes. Saved standalone themes no longer override the host.
- Theme changes redraw the existing page without reloading or losing replay state.
- Core fixes for cross-session call pairing, safe query sequences and live refresh
  while paused are included.

### Verification

- Theme regression tests cover host switching, saved preferences, temporary URL
  overrides and transparent host backgrounds. Node 22/24 CI runs host and theme tests.
- The plugin remains self-contained; no separate core package installation is needed.

## [0.1.2] - 2026-10-26

### Fixed

- The event list stayed empty after opening or switching a session until a tab was
  clicked; switching sessions now also restores follow-latest.
- Focus-mode playback near the end of a session showed `跳过 Infinity:NaN:NaN`.

### Changed

- Bundled core and renderer refreshed from agent-blackbox main.

## [0.1.1] - 2026-10-25

First release from this repository.

### Changed

- The plugin is now developed and published from its own repository; the bundled
  core (`core/`) and renderer (`web/`) are synced from the agent-blackbox main
  repository.
- npm metadata points at this repository.

### Added

- Host smoke tests (`npm test`) and CI on Node 22/24.
- `scripts/sync-core.mjs` for maintainers refreshing the bundled core.

## [0.1.0] - 2026-10-25

### Added

- Sidebar entry and full-size panel for the agent-blackbox dashboard inside
  DeepSeek Harness.
- Live session monitoring, timeline replay, per-agent attribution and the
  cross-session cost overview, all served from the host process.
- Self-contained package: compiled core and renderer are bundled.
- Bundled synthetic fixture used when no local session exists.
