import {
  toast as baseToast,
  Toaster
} from '../../../../packages/components/src/lib/components/ui/sonner/index';
import { isDemoLimit, SIGN_UP_URL } from '../sign-up';

type Show = typeof baseToast.error;

const orSignUp =
  (show: Show): Show =>
  (message, options) =>
    isDemoLimit(message)
      ? baseToast(message, {
          id: 'demo-limit',
          duration: 8000,
          action: {
            label: 'Start free trial',
            onClick: () => window.open(SIGN_UP_URL, '_blank', 'noopener')
          }
        })
      : show(message, options);

const toast = Object.assign(
  (...args: Parameters<typeof baseToast>) => baseToast(...args),
  baseToast,
  { error: orSignUp(baseToast.error), info: orSignUp(baseToast.info) }
);

export { toast, Toaster };
