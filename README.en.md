# dsh-agent-blackbox

[中文](README.md) · English

DeepSeek Harness plugin that opens the
[agent-blackbox](https://github.com/JasperPengC/agent-blackbox) dashboard in the
sidebar: inspect retry and reliability evidence, replay tool timing and session
timelines, and review cross-session cost. It mounts inside the host process — no
extra process, no extra port.

[![npm](https://img.shields.io/npm/v/dsh-agent-blackbox?label=npm&color=4f7cff)](https://www.npmjs.com/package/dsh-agent-blackbox)
[![ci](https://github.com/JasperPengC/dsh-agent-blackbox/actions/workflows/ci.yml/badge.svg)](https://github.com/JasperPengC/dsh-agent-blackbox/actions/workflows/ci.yml)
![license](https://img.shields.io/badge/license-MIT-green)

![Panel replay](https://raw.githubusercontent.com/JasperPengC/agent-blackbox/main/docs/playback-dark.gif)

<sub>Shared dashboard renderer · synthetic multi-agent session · [light recording](https://raw.githubusercontent.com/JasperPengC/agent-blackbox/main/docs/playback-light.gif) · [light retry-evidence screenshot](https://raw.githubusercontent.com/JasperPengC/dsh-agent-blackbox/main/docs/panel-light.png) · [reliability page screenshot](https://raw.githubusercontent.com/JasperPengC/dsh-agent-blackbox/main/docs/reliability-dark.png)</sub>

## Install

Version **0.4.0** bundles **agent-blackbox-core@0.4.0** and includes retry evidence,
reliability scans and snapshot comparison, trustworthy tool results, parse diagnostics, failure navigation, and resizable panels. The command below installs the plugin from npm.

```bash
dsh plugin --profile desktop add dsh-agent-blackbox
```

Restart DSH, then open *Blackbox* from the sidebar. It can also be installed from
*Settings → Plugin market* by searching `agent-blackbox`. It is also listed in the dshmarket catalog ([awesome-dsh-plugin.com](https://awesome-dsh-plugin.com/p/JasperPengC/dsh-agent-blackbox/)).

The published package bundles the compiled core (`core/`) and renderer (`web/`),
so no separate agent-blackbox install or local build is required.

For development, link the checkout:

```bash
git clone https://github.com/JasperPengC/dsh-agent-blackbox.git
cd dsh-agent-blackbox
dsh plugin --profile desktop add link:$PWD
npm test
```

## What you get

- **Live**: sessions that are still being written refresh incrementally
- **Replay**: timeline zoom and brush, tool waterfall, event inspector
- **Layout**: drag visible grips to resize the side panels and bottom timeline; narrow drawers and the phone-width metrics rail remain adjustable, with keyboard controls and local size preferences
- **Inspection**: separate confirmed success, confirmed failure, returned-without-recorded-outcome, and pending counts, plus parse diagnostics and failure navigation
- **Retries and reliability**: inspect DSH retry phases and later activity evidence; scan local logs for reliability patterns and export or compare anonymous snapshots
- **Attribution**: per-agent tools, tokens, cost and blocking relationships
- **Overview**: cost ranking across sessions, grouped by runtime and project

## How it works

The plugin mounts the core HTTP router under the host's own web server at
`/blackbox`, so the panel is same-origin with DSH and needs no extra port. The host
half (`lib/index.js`) registers the router inside the host process; the browser
half (`lib/client.js`) registers the sidebar entry and panel. Both reuse the same
renderer as agent-blackbox. Everything is local: the plugin only reads local
session files and makes no network requests.

Reliability coverage keeps DSH raw events opaque whenever their meaning cannot be
validated safely. Strict-schema projections retain only redacted event type and
native sequence; compaction errors, session IDs, team identities and message
content are discarded. `compaction/prune`, `goal/change`, `subagent/descriptor` and
`team/task` now also have closed-schema projections. Prune additionally requires a
matching current-surface span, an immediately adjacent replace and matching source
sequence citations. Nested shapes, state values or relationships outside the
validated schema remain opaque for the entire event type, so an incomplete scan is
never presented as “no issues found.” Production logs still have no qualifying
retry-positive sample; a controlled isolated DSH-runtime sample cannot replace it.

When a tool result has no explicit success/failure marker, the UI says “Returned; outcome not recorded.” It is not treated as a parse error or inferred as success. The tool waterfall and timeline use tool-category colors; red is reserved for explicit failures, and pending calls have a separate state.

Reliability scans run in a dedicated worker and read DSH sessions in full. A session
counts as complete only when the file snapshot stays unchanged, the reader reaches
the EOF captured at scan start, and no truncated or unconsumed leading data remains.
Files that grow during a scan or do not reach a stable EOF surface as source-integrity
or decoder issues and block a complete-coverage conclusion. Ordinary session browsing
keeps its 24 MB threshold and reads only the final 8 MB of larger sessions, so its
coverage differs from the DSH reliability scan.

## Development

```bash
npm test                                                    # host smoke tests
node scripts/sync-core.mjs --from /path/to/agent-blackbox    # refresh core/web
```

`core/` and `web/` are build output from the main repository; do not edit them by hand.

## Requirements and limitations

- The install declaration uses the open floor `engines.dsh: >=0.2.0-rc.2` and optional `peerDependencies: *`; DSH provides the runtime, so npm should not fetch it during installation. This does not mean every future runtime has passed acceptance. Tested versions: DSH NEXT `0.3.0-rc.3` desktop; official `0.4.0-rc.2` CLI/Web and isolated desktop; and the latest `0.4.1-alpha.2` isolated Web profile. With the current `dsh-agent-blackbox@0.4.0` tarball, alpha.2 passed sidebar, iframe, overview/compare/reliability routes, page and console error checks, and standalone splitter keyboard adjustment; embed mode hides splitters by design. The theme control remains “Follow host”; dynamic host switching is covered by the existing theme regression suite. The alpha desktop instance was not tested separately.
- Ordinary browsing reads only the final 8 MB of sessions larger than 24 MB; the DSH reliability scan runs in a worker, reads the full session and requires a stable EOF for complete coverage
- Cost estimates need a local pricing file; unknown models are excluded
- Restart DSH after upgrading the plugin
- Embedded pages follow DSH's theme by default, independently of saved standalone preferences
- `0.4.0-rc.2` passed isolated CLI/Web-profile install and 1280×720 rendering. In isolated Harness Dev `0.4.0-rc.2-29eaced`, a dynamic local Codex session displayed a non-empty tool waterfall and timeline in a Blackbox panel about 520 CSS px wide; the root and body had no page-level horizontal overflow. Desktop-host light/dark theme following was also verified, and the controlled retry-positive session displayed one card out of one in the isolated desktop UI. Production logs still have no real retry-positive sample. The current DSH NEXT `2.0.29-next` / runtime `0.3.0-rc.3` has separate desktop-host evidence; each result applies only to its runtime.
- Reliability comparisons block conclusions while opaque raw records, decoder issues, source-integrity issues, or an unread tail remain. Approval, image-offload and compaction-prune events are projected only after relationship checks on a stable complete source; other DSH markers also require strict nested-schema validation. Deprecated team roster/mailbox records retain only a redacted type and native seq; message bodies are discarded, and queued/delivered pairing is never inferred. The absence of a production retry-positive record does not prove that production retries are correct.

## Related repositories

- [agent-blackbox](https://github.com/JasperPengC/agent-blackbox) — main project:
  session event model, dashboard, CLI and HTTP API

## Community

Promoted in the [LINUX DO](https://linux.do) community.

## Links

- npm: https://www.npmjs.com/package/dsh-agent-blackbox
- Issues: https://github.com/JasperPengC/dsh-agent-blackbox/issues
