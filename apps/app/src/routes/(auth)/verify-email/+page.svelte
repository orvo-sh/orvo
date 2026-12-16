<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { authClient } from "$lib/auth-client";
  import { OrvoLogo } from "@repo/components/icons/orvo-logo";
  import { Button } from "@repo/components/ui/button";
  import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
  } from "@repo/components/ui/field";
  import {
    InputOTP,
    InputOTPGroup,
    InputOTPSeparator,
    InputOTPSlot,
  } from "@repo/components/ui/input-otp";
  import { toast } from "@repo/components/ui/sonner";

  let { data } = $props();

  let otp = $state("");
  let loading = $state(false);
  let loadingResendOTP = $state(false);
  let secondsUntilResend = $state(0);
  let error = $state("");

  $effect(() => {
    if (secondsUntilResend <= 0) return;

    const interval = setInterval(() => {
      if (secondsUntilResend <= 1) {
        secondsUntilResend = 0;
        clearInterval(interval);
        return;
      }

      secondsUntilResend -= 1;
    }, 1000);

    return () => clearInterval(interval);
  });

  const handleVerify = async () => {
    loading = true;
    error = "";

    await authClient.emailOtp
      .verifyEmail(
        {
          email: data.email,
          otp,
        },
        {
          onSuccess: async () => {
            // The server load guarantees a same-origin callback path.
            // eslint-disable-next-line svelte/no-navigation-without-resolve
            await goto(data.callback);
          },
          onError: (ctx) => {
            error = ctx.error.message;
            loading = false;
          },
        },
      )
      .catch(() => {
        error = "An unexpected error occurred. Please try again.";
        loading = false;
      });
  };

  const handleResendOtp = async () => {
    loadingResendOTP = true;
    await authClient.emailOtp.sendVerificationOtp(
      {
        email: data.email,
        type: "email-verification",
      },
      {
        onSuccess: () => {
          secondsUntilResend = 120;
          loadingResendOTP = false;
          toast.success("Verification email sent.");
        },
        onError: (ctx) => {
          loadingResendOTP = false;
          if (ctx.response?.status === 429) {
            const retryAfter = ctx.response.headers.get("X-Retry-After");
            secondsUntilResend = Number(retryAfter ?? 120);
            return;
          }
          toast.error("Failed to send verification email.", {
            description: ctx.error.message,
          });
        },
      },
    );
  };
</script>

<svelte:head><title>Verify your email · Orvo</title></svelte:head>

<div class="flex flex-col gap-6">
  <form
    id="verify-email-form"
    onsubmit={(event) => {
      event.preventDefault();
      handleVerify();
    }}
  >
    <FieldGroup>
      <div class="flex flex-col items-center gap-3 text-center">
        <OrvoLogo class="size-12" />
        <div class="space-y-1">
          <h1 class="text-xl font-semibold">Verify your email</h1>
          <FieldDescription>
            We sent a code to <b>{data.email}</b>. Enter it below to confirm
            your email.
            <Button
              variant="link"
              size="sm"
              class="h-fit p-0 text-sm"
              onclick={() => {
                authClient.signOut().then(() => {
                  const target = `${resolve("/sign-up")}?callback=${encodeURIComponent(data.callback)}`;
                  // eslint-disable-next-line svelte/no-navigation-without-resolve
                  goto(target);
                });
              }}
            >
              Not your email?
            </Button>
          </FieldDescription>
        </div>
      </div>

      <Field>
        <InputOTP
          maxlength={6}
          id="verify-email-otp"
          bind:value={otp}
          class="items-center justify-center"
        >
          {#snippet children({ cells })}
            <InputOTPGroup>
              {#each cells.slice(0, 3) as cell (cell)}
                <InputOTPSlot {cell} />
              {/each}
            </InputOTPGroup>
            <InputOTPSeparator />
            <InputOTPGroup>
              {#each cells.slice(3, 6) as cell (cell)}
                <InputOTPSlot {cell} />
              {/each}
            </InputOTPGroup>
          {/snippet}
        </InputOTP>
      </Field>

      <div class="grid gap-3">
        <FieldError>{error}</FieldError>

        <Field>
          <Button
            id="verify-email-submit-button"
            type="submit"
            {loading}
            class="w-full"
          >
            Verify email
          </Button>
        </Field>
        <Field>
          <Button
            id="resend-otp-button"
            type="button"
            loading={loadingResendOTP}
            disabled={secondsUntilResend > 0}
            onclick={handleResendOtp}
            class="w-full"
            variant="outline"
          >
            Resend OTP
            {#if secondsUntilResend > 0}
              <span>
                ({secondsUntilResend}s)
              </span>
            {/if}
          </Button>
        </Field>
      </div>
    </FieldGroup>
  </form>
</div>
