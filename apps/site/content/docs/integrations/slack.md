---
title: Slack
seoTitle: Slack alerts and Scout AI integration
description: Connect Slack for alert notifications, interactive Resolve and Ask Scout buttons, and Scout threads in channels or DMs.
updated: 2026-12-31
order: 1
previous: guides/production-best-practices
next: integrations/email
---

# Slack

Connect Slack to receive alert and heartbeat notifications in channels, trigger **Resolve** or **Ask Scout** directly from incident cards, and mention `@Orvo` or DM the bot to investigate your app.

## 1. Connect your Slack workspace

1. Open **Settings → Integrations → Scout for Slack** and click **Connect Slack**.
2. Approve the Slack OAuth prompt (OAuth state expires after `10` minutes). Requested scopes: `app_mentions:read`, `chat:write`, `channels:history`, `channels:read`, `groups:history`, `groups:read`, and `im:history`.
3. In Slack, invite `@Orvo` (`/invite @Orvo`) to **every public or private channel** you want to use—Orvo only lists non-archived channels where the bot is already a member.

:::info
If more than one Orvo app is connected to the same Slack workspace (`slackTeamId`), Slack Scout blocks direct `@Orvo` / DM investigations because it cannot disambiguate which app you intend. Keep one active Slack connection per workspace.
:::

## 2. Create a Slack notification destination

Channel selection and test messages live under **Settings → Notification destinations**, not on the Scout for Slack settings page:

1. Open **Settings → Notification destinations** and click **Add destination**.
2. Choose **Slack**, enter a destination name (`2–64` characters), refresh/select your Slack channel from the list, and save.
3. Open the destination's menu and click **Test destination** (disabled until a channel is selected).
4. Attach the destination to your rules in [Alerts](/docs/product/alerts) or [Heartbeats](/docs/product/heartbeats).

## Interactive notifications and Slack Scout

- **Alert notifications:** Open alert messages include recent deployment context (from the preceding `2` hours) plus three interactive buttons: **Ask Scout**, **Resolve** (opens a confirmation modal and resolves the incident directly without requiring Slack-to-Orvo account linking), and **View in Orvo**. Resolved and recovered notifications include **View in Orvo**.
- **Investigating in channels and DMs:** Mention `@Orvo` in a channel or DM the app directly to stream answers back into the Slack thread. On your first Slack Scout query, Orvo prompts you to link your Slack user to your Orvo account and verifies organization membership before executing any approval-gated changes.
- **Slack Scout vs. web Scout:** Slack Scout shares the same telemetry read tools and 13 approval-gated write tools (**Approve** / **Cancel** buttons) as web [Scout](/docs/product/scout), formatted compactly (`3–8` lines) without Mermaid diagrams or live browser dashboard/rule editors.

## Self-hosted operator setup

Orvo Cloud users do not configure a Slack app. If you **self-host** Orvo, create a Slack app with `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and `SLACK_SIGNING_SECRET` (verified via HMAC-SHA256 with a 5-minute replay window) and configure all three URLs:

| Slack app setting | URL & configuration |
| --- | --- |
| **OAuth & Permissions → Redirect URLs** | `https://YOUR_ORVO_ORIGIN/api/integrations/slack/callback` |
| **Event Subscriptions → Request URL** | `https://YOUR_ORVO_ORIGIN/api/integrations/slack/events` (subscribe to `app_mention`, `message.channels`, `message.groups`, `message.im`) |
| **Interactivity & Shortcuts → Request URL** | `https://YOUR_ORVO_ORIGIN/api/integrations/slack/actions` (required for **Ask Scout**, **Resolve**, and Scout **Approve**/**Cancel** buttons) |

## Troubleshooting

- **Target channel is missing from the dropdown.** Run `/invite @Orvo` inside that Slack channel (required for both public and private channels) and refresh the channel list inside **Settings → Notification destinations**.
- **Test destination is disabled.** Edit the Slack destination and select a channel first.
- **`@Orvo` mentions in Slack report multiple apps or fail to respond.** Check that only one Orvo app is connected to that Slack workspace, and on self-hosted instances confirm both `/events` and `/actions` URLs are reachable over HTTPS.
- **Scout approval fails in Slack.** Confirm your Slack user is linked to an active member of the Orvo organization.

## Next steps

- [Alerts](/docs/product/alerts): Attach Slack destinations to metric threshold rules.
- [Heartbeats](/docs/product/heartbeats): Send missed and recovered cron alerts to Slack.
- [Scout](/docs/product/scout): Compare web Scout live editors with Slack Scout.
- [Email](/docs/integrations/email) · [Webhooks](/docs/integrations/webhooks): Configure additional notification destinations.
