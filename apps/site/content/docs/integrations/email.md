---
title: Email
seoTitle: Email alert notifications
description: Configure email notification destinations, recipient caps, subject formats, and retry behavior.
updated: 2026-12-31
order: 2
previous: integrations/slack
next: integrations/webhooks
---

# Email

Add email destinations to deliver alert and missed-heartbeat notifications directly to up to **5** recipients per destination.

## Configure an email destination

1. Open **Settings → Notification destinations**.
2. Click **Add destination** and choose **Email**.
3. Enter a **Name** (`2–64` characters).
4. Review or edit the **Recipients** list (up to `5` addresses, max `320` characters each; creating a new destination pre-fills up to `5` verified organization owner emails; press `Enter` or `Space` to add addresses).
5. Save the destination, then open its row menu and click **Test destination**.
6. Attach the destination in [Alerts](/docs/product/alerts) or [Heartbeats](/docs/product/heartbeats).

## Delivery behavior and subject formats

- **Sender:** Emails are sent via Resend from `Orvo <no-reply@mail.orvo.sh>`, one individual email per recipient.
- **Disabling:** Disabling a destination stops outbound emails immediately while keeping the destination attached to rules and monitors.
- **Retries:** Failed notification deliveries retry at **1 minute**, **5 minutes**, and **15 minutes** (four total attempts). **Test destination** executes synchronously once without retries.

| Event | Email subject |
| --- | --- |
| Alert opened | `Alert opened: <ruleName>` *(includes recent deployment summary if deployed within the prior 2h)* |
| Alert repeat notification | `Alert still firing: <ruleName>` |
| Alert resolved | `Alert resolved: <ruleName>` |
| Heartbeat missed | `Heartbeat missed: <heartbeatName>` |
| Heartbeat recovered | `Heartbeat recovered: <heartbeatName>` |
| Destination test | `Notification destination test: <destinationName>` |
| Heartbeat monitor test (Scout) | `Heartbeat test alert: <heartbeatName>` |

## Troubleshooting

- **Cannot add a sixth recipient.** Each email destination accepts up to `5` recipients—create a second destination or use a team distribution alias.
- **Test email not received.** Check spam/quarantine for `no-reply@mail.orvo.sh`, verify the destination is enabled, and confirm the address in **Settings → Notification destinations**.

## Next steps

- [Alerts](/docs/product/alerts): Configure repeat notification intervals and alert destinations.
- [Heartbeats](/docs/product/heartbeats): Receive missed and recovered cron notifications.
- [Slack](/docs/integrations/slack): Send interactive incident cards to Slack channels.
- [Webhooks](/docs/integrations/webhooks): Automate downstream paging or ticketing via HTTP POST.
