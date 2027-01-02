import type { parseServerEnv } from "./env";

/**
 * What this deployment can do, derived from its configuration. Sent to every page, so it
 * holds only booleans. Hiding a control is never the check: services enforce their own.
 */
const getCapabilities = (config: ReturnType<typeof parseServerEnv>) => {
  const { selfHosted, scoutCredits } = config.deployment;
  return {
    billing: config.stripe !== null,
    email: config.email !== null,
    /** Feedback is sent to Orvo, so self-hosted installs link to GitHub instead. */
    feedback: !selfHosted,
    github: config.github !== undefined,
    /** Orvo Cloud always has Scout; a missing key there is an outage to report, not hide. */
    scout: !selfHosted || (Boolean(config.openai.apiKey) && scoutCredits > 0),
    slack: Boolean(config.slack.clientId && config.slack.clientSecret),
    statusPages: !selfHosted || config.statusPages.storage !== null,
    uploads: Boolean(config.storage && config.cdnBaseUrl),
    /** Checks run from Orvo Cloud's probers, which a self-hosted install does not have. */
    uptime: !selfHosted,
  };
};

type Capabilities = ReturnType<typeof getCapabilities>;

export { getCapabilities };
export type { Capabilities };
