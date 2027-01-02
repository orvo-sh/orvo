---
title: Reduce noisy alerts
seoTitle: How to reduce noisy alerts and alert fatigue
description: Tune Orvo evaluation windows, scope filters, repeat notifications, and incident dismissals to eliminate alert fatigue.
updated: 2026-12-31
order: 7
previous: guides/create-useful-alerts
next: guides/production-best-practices
---

# Reduce noisy alerts

When an alert fires repeatedly without requiring action, adjust the rule inside **Monitoring → Alerts** using the exact controls that govern evaluation frequency and scope.

## 1. Smooth brief spikes with **Over**

In the rule's **Condition** tab, **Over** sets the rolling evaluation window (`1–1440` minutes). A `1`- or `2`-minute window pages on single-request blips or rolling restarts; increasing **Over** to `5–15` minutes requires a sustained breach across multiple 1-minute evaluation cycles.

## 2. Isolate staging and noisy endpoints with **Filters**

Open the **Filters** tab and restrict the rule using **Only include** or **Exclude** lists:

- Scope `deployment.environment` to **Only include** `production` so staging deploys and preview environments do not trigger production incidents.
- Scope `service.name`, `operation.name` (on `$request.*` rules), or `container.name` to focus on customer-facing services rather than healthchecks or background experiments.
- Add up to `20` custom attribute filters if only a specific route or tenant tier should page.

## 3. Control reminder spam with **Repeat notification every**

Because Orvo enforces one open incident per rule and entity, repeat breaches do not open duplicate incidents—but **Repeat notification every** re-sends notifications while an incident stays open (`1–10080` minutes). Increase the interval (for example `30` or `60` minutes), or leave the field blank (**Disabled**) to notify only on open and recovery.

## 4. Split destinations by urgency

Every firing rule opens a `critical` incident, so separate high-urgency rules from informational ones using **Notifications**: route customer-facing checkout or API rules to your primary on-call Slack channel or paging webhook, and route capacity rules to an ops email list or secondary channel.

## 5. Dismiss non-actionable incidents and audit recurring rules

- When an open incident is expected maintenance or a false positive, click **Dismiss** (choosing **Expected**, **False positive**, **Not actionable**, or **Other**). Dismissing suppresses repeat incidents for that source key until the underlying metric recovers.
- Review **Incidents → Dismissed** regularly: any rule appearing repeatedly should either have its threshold/window raised, its **Filters** narrowed, or be disabled.

## Next steps

- [Alerts](/docs/product/alerts): Full alert rule settings, `No data` behavior, and delivery retries.
- [Create useful alerts](/docs/guides/create-useful-alerts): Starter thresholds for `$request.*` and container metrics.
- [Incidents](/docs/product/incidents): How **Resolve** and **Dismiss** suppression behave.
