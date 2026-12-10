# Orvo Agent

[![CI](https://github.com/orvo-sh/orvo/actions/workflows/agent-ci.yml/badge.svg)](https://github.com/orvo-sh/orvo/actions/workflows/agent-ci.yml)

Orvo Agent is Orvo's small, curated OpenTelemetry Collector distribution for
host monitoring. It collects host CPU, memory, load, disk, filesystem, network,
paging, and process metrics and sends them to Orvo over OTLP/HTTP.

## Install

Open **Hosts** in Orvo, select **Add host**, and run the generated one-time
command on a Linux server. Enrollment creates a dedicated ingestion key and
configures the agent automatically.

Production installation currently supports systemd-based Linux hosts on amd64
and arm64. The generated command pins a release version, downloads its installer
and artifacts from GitHub Releases, verifies the archive's SHA-256 digest,
enrolls the host, and starts the service as the unprivileged `orvo-agent` user.

Useful commands after installation:

```bash
sudo orvo-agentctl status
sudo orvo-agentctl doctor
sudo orvo-agentctl upgrade
sudo orvo-agentctl uninstall
```

## Develop locally

Go 1.25 or newer is required. On macOS or Linux, run the agent in the foreground
against an OTLP endpoint:

```bash
ORVO_OTLP_ENDPOINT=http://localhost:4318 \
ORVO_INGESTION_KEY=ing_your_key \
make dev
```

This uses a temporary configuration and state directory. Press `Ctrl+C` to stop
it. Build and test independently with:

```bash
make test
make build
```

The build produces `build/orvo-agent` and `build/orvo-agentctl`. The collector
components and their pinned versions are defined in `builder-config.yaml`.

## Releases

The agent ships from [Orvo GitHub Releases](https://github.com/orvo-sh/orvo/releases)
under its own `agent-vX.Y.Z` tags, independent of app deployments.

1. Add `apps/agent/releases/vX.Y.Z.md` and update the agent changelog.
2. Run **Agent Release** from `main` with the version. Leave **publish** off for a
   build-only rehearsal. This runs the tests and uploads both Linux archives.
3. Once the monorepo is public and ready for the release, run the same workflow
   with **publish** on. It tags the exact checked-out commit, verifies the
   uploaded assets in a draft, then publishes the release.

The installer and updater use the monorepo release assets. Verify a download
with the release's `checksums.txt`.

## License

Orvo Agent is licensed under the [GNU Affero General Public License v3.0](LICENSE).

## Security

Do not include enrollment tokens, ingestion keys, telemetry payloads, or other
secrets in issues or logs. Report security problems privately to
`security@orvo.sh`.
