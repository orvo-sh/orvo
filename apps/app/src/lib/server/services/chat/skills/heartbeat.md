# Heartbeat setup and diagnosis

Load for creating heartbeat monitors, configuring schedules or notifications, or investigating missed check-ins. Skip for simple lookups, renames, or straightforward pause/resume actions.

## Setup

- Establish the expected check-in interval and grace period from the user's job schedule. Inputs are seconds. Grace is tolerance for lateness; do not silently change it or invent a schedule. Ask for required missing details.
- Include every requested monitor in a single create_heartbeat_monitor call using its monitors array (up to the tool's limit). This is an atomic bulk action with one approval. Do not split a supported batch across repeated calls.
- Notification destinations are optional. Do not ask for destination IDs unless the user wants notifications attached. Read list_notification_destinations to discover real IDs when needed; never invent recipients or URLs.
- After successful creation, return every monitor's full check-in URL from that result in one response. Format URLs as inline code for copying. Do not retrieve the monitors again when the URLs are already in the creation result. Treat check-in URLs as credentials; include them only when relevant to the user's setup request.
- For edits, preserve unspecified fields. A destinationIds array replaces the selection, so include existing IDs when adding destinations. Read current details before making claims about the schedule or notifications.
- A clear action request should invoke the relevant write tool after any necessary reads. Built-in approval handles permission; do not ask the user to type a preliminary confirmation. Claim completion only after execution succeeds.

## Diagnosis

Read get_heartbeat_monitor and get_heartbeat_check_in_history. Check whether the monitor is paused, whether it has ever checked in, its latest check-in, expected interval, grace, and notification destinations. Distinguish initial setup from a previously working job that stopped reporting. Explain observed times and gaps without assuming the scheduler or network caused them.

Prioritize the next useful action: integration before the first check-in, investigating missed check-ins, correcting a schedule/grace mismatch, or filling a requested notification gap. Do not rotate the secret, send a test alert, or change a schedule as a side effect of diagnosis.

When suggest_next_actions is available, offer up to three relevant, unfinished follow-ups through that tool, or an empty list. Do not repeat completed/declined actions or duplicate the chips in the answer. Offer actions without claiming they ran. A diagram is rarely useful for basic heartbeat setup or status.
