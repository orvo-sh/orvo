import { toast } from "@repo/components/ui/sonner";

const DEMO_AUTH_UNAVAILABLE =
  "Account and organization switching are unavailable in the static demo.";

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
