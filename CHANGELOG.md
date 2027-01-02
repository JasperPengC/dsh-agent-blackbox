# Changelog

## [0.4.0] - 2027-01-02

### Added

- Resize the metrics rail, event inspector, and bottom timeline with pointer splitters. The narrow inspector drawer can be resized from its left edge, and the phone-width metrics rail from its bottom edge. Visible grips and wider hit areas make resizing easier to discover; keyboard controls adjust or restore sizes, preferences remain local, and the center stage fills the remaining space.

### Changed

- Bundled `agent-blackbox-core@0.4.0` with the latest tool-outcome, complete-session loading, decoder retry, and resizable-panel updates.
- Keep the full-session flag on event, tool, retry, and session-list requests after choosing to read the complete session. Native decode errors now show their concrete cause and offer an explicit retry.
- Tool results without an explicit success/failure marker are labeled as returned with
  the outcome unrecorded. They are not presented as parse failures or counted as success.
- Completed tool waterfall and timeline spans use tool-category colors; explicit failures
  remain red, while pending calls keep a distinct state.

## [0.3.0] - 2027-01-01

### Added

- Bundled `agent-blackbox-core@0.3.0` and its renderer, including retry diagnostics,
  the reliability page and local snapshot comparison.
- Added strict DSH `compaction/summary` model-call and `developer/message` tool-registry
  projections; unsupported raw shapes stay visible as incomplete coverage.
- Added schema- and context-checked approval/image-offload projections, plus redacted
  native-seq markers for deprecated DSH team roster/mailbox records. Opaque raw and
  source-integrity issues continue to block incomplete comparisons.
- Added strict, payload-free markers for catalogued DSH compaction start/end,
  session end-seed and delivery-accepted events. Added closed-schema projections for
  compaction-prune, goal-change, subagent-descriptor and team-task records. Prune also
  validates its current-surface span, the immediately adjacent replace and source-seq
  citations. Unknown nested shapes, invalid relationships or malformed records keep
  the whole event type opaque; successful markers retain only type and native sequence.
- DSH reliability scans now run in a worker and read complete sessions, while ordinary
  browsing keeps the 8 MB tail window for sessions larger than 24 MB. A scan reports
  complete coverage only after a stable EOF check; source changes, truncation or
  unread leading data remain visible as incomplete evidence.
- Kept the package self-contained and added an installed-tarball route/static-asset smoke check.
- Marked the host-provided DSH peer as optional so npm does not try to resolve a stable
  `@deepseek-ai/dsh` release when the registry only publishes prerelease builds.

### Verification boundary

- The DSH `0.4.0-rc.2` CLI/Web profile passed route installation and 1280×720 rendering.
  In isolated Harness Dev `0.4.0-rc.2-29eaced`, a roughly 520 CSS px Blackbox panel displayed
  a non-empty tool waterfall and timeline from a dynamic local Codex session, with no
  page-level horizontal overflow. Desktop-host theme following also passed, and the controlled
  retry-positive session displayed one card out of one in the isolated desktop UI. Production
  logs still have no real retry-positive sample; see the README and repository acceptance record.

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
