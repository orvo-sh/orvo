let client: Promise<NonNullable<Window["sey"]>> | undefined;

const getFeedbackClient = () => {
  if (client) return client;
  client = (async () => {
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
    await window.sey.init({ workspaceId: "01kxej06psnmgwv7c2rz3ea3s2" });
    return window.sey;
  })().catch((error) => {
    client = undefined;
    throw error;
  });
  return client;
};

export { getFeedbackClient };
