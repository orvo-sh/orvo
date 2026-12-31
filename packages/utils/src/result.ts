const ok = <T>(data: T): Result<T> => ({
  success: true,
  data
});

/** `code` is for callers that must tell failures apart; `error` is the text people see. */
const err = <T = never>(error: string, code?: 'not_found'): Result<T> => ({
  success: false,
  error,
  ...(code && { code })
});

type Result<T> =
  | { success: true; data: T }
  | { success: false; error: string; code?: 'not_found' };

const allOk = <T extends Result<any>>(arr: T[]): arr is Extract<T, { success: true }>[] => {
  return arr.every((item) => item != null && item.success === true);
};

export { allOk, err, ok, type Result };
