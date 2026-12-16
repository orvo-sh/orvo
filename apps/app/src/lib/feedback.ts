import { env } from "$env/dynamic/public";

let client: Promise<NonNullable<Window["sey"]>> | undefined;

const getFeedbackClient = () => {
  if (client) return client;
  client = (async () => {
    if (!env.PUBLIC_SEY_WORKSPACE_ID) {
      throw new Error("Feedback is not configured yet.");
    }
    if (!window.sey) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        const timeout = window.setTimeout(() => {
          script.remove();
          reject(new Error("Could not load feedback. Please try again."));
        }, 15000);
        script.src = "https://cdn.sey.so/client.js";
        script.onload = () => {
          clearTimeout(timeout);
          resolve();
        };
        script.onerror = () => {
          clearTimeout(timeout);
          script.remove();
          reject(new Error("Could not load feedback. Please try again."));
        };
        document.head.append(script);
      });
    }
    if (!window.sey?.submitFeedback) {
      throw new Error(
        "Feedback is temporarily unavailable. Please try again later.",
      );
    }
    await window.sey.init({ workspaceId: env.PUBLIC_SEY_WORKSPACE_ID });
    return window.sey;
  })().catch((error) => {
    client = undefined;
    throw error;
  });
  return client;
};

export { getFeedbackClient };
