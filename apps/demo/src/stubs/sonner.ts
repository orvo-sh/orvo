import { track } from '@repo/analytics';
import {
  toast as baseToast,
  Toaster
} from '../../../../packages/components/src/lib/components/ui/sonner/index';
import { isDemoLimit, SIGN_UP_URL } from '../sign-up';

type Show = typeof baseToast.error;

const orSignUp =
  (show: Show): Show =>
  (message, options) => {
    if (!isDemoLimit(message)) return show(message, options);
    track('demo_limit_reached', { limit: message });
    return baseToast(message, {
      id: 'demo-limit',
      duration: 8000,
      action: {
        label: 'Start free trial',
        onClick: () => {
          track('signup_clicked', { placement: 'demo_limit' });
          window.open(SIGN_UP_URL, '_blank', 'noopener');
        }
      }
    });
  };

const toast = Object.assign(
  (...args: Parameters<typeof baseToast>) => baseToast(...args),
  baseToast,
  { error: orSignUp(baseToast.error), info: orSignUp(baseToast.info) }
);

export { toast, Toaster };
