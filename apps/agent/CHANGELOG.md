# Changelog

All notable Orvo Agent changes are documented here. Releases follow semantic
versioning while the project is pre-1.0.

## 0.1.5 - Monorepo release

- Build and distribute the agent from the Orvo monorepo.

## Unreleased

## 0.1.4 - 2026-11-29

### Changed

- Move the agent source, builds, installer, and updates to `orvo-sh/agent`.
- Keep public agent releases independent of the private Orvo product repository.

## 0.1.3 - 2026-09-27

### Added

- Add `orvo-agentctl upgrade` for checksummed in-place upgrades that preserve
  the host identity and ingestion credentials.
- Report the running agent version through host telemetry so Orvo can identify
  installations with an available update.

## 0.1.2 - 2026-09-27

### Fixed

- Restart an existing agent service after enrollment so upgrades load the new
  binary and ingestion credentials immediately.

## 0.1.1 - 2026-08-20

### Changed

- Install pinned agent versions directly from checksummed GitHub Release assets.
- Publish the installer alongside each agent release.

## 0.1.0 - 2026-08-05

### Added

- Curated OpenTelemetry Collector distribution for Linux host metrics.
- Automatic one-time enrollment with dedicated Orvo ingestion credentials.
- Persistent on-disk export queue with retry and bounded memory usage.
- Linux amd64 and arm64 installation through a systemd service.
- Management commands for local development, status, diagnostics, and removal.
- Checksummed release archives and GitHub build-provenance attestations.
