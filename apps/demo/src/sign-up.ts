const SIGN_UP_URL = 'https://app.orvo.sh/sign-up';
const SETUP_GUIDE_URL = 'https://orvo.sh/docs/getting-started/send-your-first-telemetry';
const TRIAL_TERMS = '14 days free, no card required.';

const limits = new Set<string>();

/**
 * Registers a message for something only a real workspace can do. The demo's
 * toast turns these into a sign-up prompt instead of an error.
 */
const demoLimit = (message: string) => {
  limits.add(message);
  return message;
};

const isDemoLimit = (message: unknown) => typeof message === 'string' && limits.has(message);

export { demoLimit, isDemoLimit, SETUP_GUIDE_URL, SIGN_UP_URL, TRIAL_TERMS };
