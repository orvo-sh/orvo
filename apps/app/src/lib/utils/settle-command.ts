import { err, type ServiceResult } from "@repo/utils";

/**
 * Turns a remote command that rejects (offline, a server error) into a failed result,
 * so handlers show one error path and always leave their busy state.
 */
const settleCommand = <T>(command: Promise<ServiceResult<T>>) =>
  command.catch(() =>
    err<T>("Something went wrong. Check your connection and try again."),
  );

export { settleCommand };
