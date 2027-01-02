---
title: Hosts
seoTitle: Monitor Linux hosts
description: How to add a Linux server to Orvo, read its CPU, memory, disk, and load, and get an alert when it runs out.
updated: 2027-01-02
order: 9
previous: product/heartbeats
next: product/incidents
---

# Hosts

The **Hosts** page under **Monitoring → Hosts** shows a live inventory of Linux servers enrolled with Orvo Agent, along with CPU, memory, disk, load, and writable filesystem usage.

<figure>
  <img src="/docs/screenshots/product/hosts.webp" alt="Hosts inventory listing enrolled Linux servers with Reporting and Not reporting statuses plus live CPU, Memory, Disk, and Load metrics" loading="lazy" />
  <figcaption>The Hosts inventory showing enrolled Linux hosts, reporting states, and live resource summaries.</figcaption>
</figure>

## Requirements and what Orvo collects

Orvo Agent supports **Linux** servers running **`systemd`** on **`amd64` (`x86_64`)** or **`arm64` (`aarch64`)** and requires `root` or `sudo` privileges to install.

Orvo Agent is an OpenTelemetry Collector distribution configured with the `host_metrics` receiver scraping every **30 seconds** across `cpu`, `load`, `memory`, `disk`, `filesystem` (excluding `/dev/*`, `/proc/*`, `/sys/*`, `/run/*`, `/var/lib/docker/*`, and `/var/lib/containers/*`), `network`, `paging`, `processes`, and `system`. Samples buffer to disk in `/var/lib/orvo-agent/queue` and export over OTLP HTTP with `entity_kind = 'host'`, `host.id`, `host.name`, `os.type`, `host.arch`, `orvo.agent.version`, and `deployment.environment`.

## Add a host

1. Open **Monitoring → Hosts** and click **Add host**.
2. Enter a **Display name** (up to `80` characters) and **Environment** (up to `64` characters, defaults to `production`).
3. Click **Generate command**, copy the one-time install command, and run it on the Linux server.

Each enrollment token is **single-use** and expires after **15 minutes**. A host appears in the Hosts inventory only after the agent finishes enrolling. Re-enrolling the same server (`host.id`) updates its existing record and automatically revokes its previous ingestion key.

On the server, `orvo-agentctl` provides local diagnostics and lifecycle commands: `status`, `doctor` (validates config, outbound OTLP TCP reachability, and local health at `127.0.0.1:13133`), `upgrade`, and `uninstall --purge`.

## Reporting status

Both the Hosts list and detail views auto-refresh every **10 seconds**. Filter the list using the **All**, **Reporting**, **Not reporting**, and **No data** tabs (`15` hosts per page, sorted alphabetically):

| List tab | Status badge | Condition |
| --- | --- | --- |
| **Reporting** | **Reporting** | Telemetry received within the last **2 minutes** (`≤ 120s`). |
| **Not reporting** | **Not reporting** | Host previously reported, but last metric is older than **2 minutes**. |
| **No data** | **Awaiting first data** | Enrolled less than **15 minutes** ago; no metrics received yet. |
| **No data** | **No recent data** | Enrolled **15+ minutes** ago with no metrics received. |
| — | **Unavailable** / **Status unavailable** | Temporary failure loading host telemetry. |

When a host runs an older agent release than the current version, Orvo displays an **Agent update available** badge and banner.

## Host list and detail view

- **List view:** While a host is **Reporting**, each row shows live 90-second summaries for **CPU**, **Memory**, **Disk** (with used/total tooltip), and **Load (1m)** alongside its environment, OS/architecture, and relative last-reported time.
- **Detail view:** Switch between **1h** (default, 1-minute buckets), **4h** (5-minute buckets), **24h** (30-minute buckets), and **7d** (2-hour buckets) to inspect four charts—**CPU utilization**, **Memory utilization**, **Disk space used**, and **1 minute load average**—plus a **Filesystems** table (**Mount point**, **Usage**, **Used / total** for mounted `rw` devices while reporting) and **Host details** (**System hostname**, **Host ID**, **Operating system**, **Architecture**, **Agent version**, **Latest agent version**, **Installed**, **Reported environment**).

## Alert on a host

Hosts doesn't send notifications itself. Create a rule in [Alerts](/docs/product/alerts) on the metrics the agent sends:

| To catch | Metric and measure | Condition | Filters |
| --- | --- | --- | --- |
| High CPU | `system.cpu.utilization`, **Average** | `< 10%` over `10` minutes | `state` is `idle`, `host.name` is your host |
| High memory | `system.memory.utilization`, **Average** | `> 90%` over `10` minutes | `state` is `used`, `host.name` is your host |

CPU is reported as a share of time in each `state`, so a busy server is one with little `idle` time left.

Threshold rules need data, so neither of these fires when a server goes down. To hear about that, run a small cron job on the server that checks in with a [Heartbeat](/docs/product/heartbeats) every minute.

## Edit or delete a host

Open `⋯` (**Manage host**) on a host detail page:

- **Edit:** Updates **Display name** and **Environment** stored in Orvo. As noted in the dialog, the installed agent keeps its locally configured `deployment.environment` in `/etc/orvo-agent/config.yaml`.
- **Delete:** Revokes the host's dedicated ingestion key and removes it from Hosts while preserving existing telemetry until normal [Retention](/docs/concepts/retention) ends. Deleting a host in Orvo does not uninstall the service from the Linux server—run `sudo orvo-agentctl uninstall --purge` on the host to remove local binaries, config, and queue files.

## Query host metrics from an assistant

The Hosts list and detail pages do not include a header **Open Scout** button or dedicated host inventory MCP tools, but you can query ingested `system.*` metrics through [Scout](/docs/product/scout) or the [MCP server](/docs/integrations/mcp) using `query_metrics`, or plot them with the **Infrastructure monitoring** template in [Custom dashboards](/docs/product/dashboards).

## Troubleshooting

- **"Install command expired"** / **"The enrollment token is invalid, expired, or already used."** Enrollment commands expire after 15 minutes and work once; open **Add host** and generate a fresh command.
- **Host shows "Awaiting first data", "No recent data", or "Not reporting".** SSH into the server and run `sudo orvo-agentctl status` and `sudo orvo-agentctl doctor` to verify `orvo-agent.service` is running and can reach the OTLP ingest endpoint.
- **"No writable filesystems are reporting."** The **Filesystems** table only lists mounted `rw` filesystems with a non-empty device name while the host is **Reporting**.
- **"Host telemetry is unavailable."** Click **Retry** to re-fetch host metrics from ClickHouse.

## Next steps

- [Metrics](/docs/product/metrics): Explore individual `system.*` host metrics over longer presets.
- [Custom dashboards](/docs/product/dashboards): Create an **Infrastructure monitoring** dashboard across hosts.
- [Alerts](/docs/product/alerts): Learn how rules, filters, and notifications work.
- [Production best practices](/docs/guides/production-best-practices): Combine host telemetry with service traces and alerts.
