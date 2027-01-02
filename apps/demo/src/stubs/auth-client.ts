import { toast } from "@repo/components/ui/sonner";

import { demoLimit } from "../sign-up";

const DEMO_AUTH_UNAVAILABLE = demoLimit(
  "Manage your account in your own workspace.",
);

const authClient = {
  signOut: async () => {
    toast.info(DEMO_AUTH_UNAVAILABLE);
  },
  organization: {
    setActive: async (
      _input?: unknown,
      callbacks?: { onError?: (ctx: { error: { message: string } }) => void },
    ) => {
      if (callbacks?.onError) {
        callbacks.onError({ error: { message: DEMO_AUTH_UNAVAILABLE } });
      } else {
        toast.info(DEMO_AUTH_UNAVAILABLE);
      }
    },
  },
};

export { authClient };
