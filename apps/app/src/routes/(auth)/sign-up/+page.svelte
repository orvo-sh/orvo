<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { GitHubIcon } from "@repo/components/icons/github";
  import { OrvoLogo } from "@repo/components/icons/orvo-logo";
  import { Button } from "@repo/components/ui/button";
  import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldSeparator,
  } from "@repo/components/ui/field";
  import { Input } from "@repo/components/ui/input";

  import { authClient, getFriendlyErrorMessage } from "$lib/auth-client";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  let name = $state("");
  let email = $state((() => data.invitationEmail)());
  let password = $state("");
  let error = $state((() => data.error)());
  let loading = $state(false);
  let githubLoading = $state(false);

  const handleSubmit = async () => {
    loading = true;
    error = "";

    await authClient.signUp
      .email(
        // The server checks the invitation named by this path on invite-only instances.
        { name, email, password, callbackURL: data.callback },
        {
          onSuccess: async () => {
            if (!data.capabilities.email) {
              // Without email there is nothing to verify, so sign-up is complete.
              // eslint-disable-next-line svelte/no-navigation-without-resolve
              await goto(data.callback, { invalidateAll: true });
              return;
            }
            const target = `${resolve("/verify-email")}?email=${encodeURIComponent(email)}&callback=${encodeURIComponent(data.callback)}`;
            // eslint-disable-next-line svelte/no-navigation-without-resolve
            await goto(target);
          },
          onError: (ctx) => {
            error =
              getFriendlyErrorMessage(ctx.error.code) ?? ctx.error.message;
            loading = false;
          },
        },
      )
      .catch(() => {
        error = "An unexpected error occurred. Please try again.";
        loading = false;
      });
  };

  const handleGithubSignIn = async () => {
    githubLoading = true;
    error = "";

    await authClient.signIn
      .social({
        provider: "github",
        callbackURL: data.callback,
        errorCallbackURL: `/sign-up?callback=${encodeURIComponent(data.callback)}`,
      })
      .catch(() => {
        error = "Unable to continue with GitHub right now. Please try again.";
        githubLoading = false;
      });
  };
</script>

<svelte:head><title>Create your account · Orvo</title></svelte:head>

{#if data.invitationRequired}
  <div class="flex flex-col items-center gap-3 text-center">
    <OrvoLogo class="size-14" />
    <div class="space-y-1">
      <h1 class="text-xl font-semibold">You need an invitation</h1>
      <FieldDescription>
        Ask an owner of this Orvo instance to invite you, then open the link
        they send.
      </FieldDescription>
    </div>
    <Button href={resolve("/sign-in")} variant="outline">Sign in</Button>
  </div>
{:else}
  <div class="flex flex-col gap-6">
    <form
      id="sign-up-form"
      onsubmit={(event) => {
        event.preventDefault();
        handleSubmit();
      }}
    >
      <FieldGroup>
        <div class="flex flex-col items-center gap-3 text-center">
          <OrvoLogo class="size-14" />
          <div class="space-y-1">
            <h1 class="text-xl font-semibold">Create your account</h1>
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <FieldDescription>
              Already have an account? <a
                href={`${resolve("/sign-in")}?callback=${encodeURIComponent(data.callback)}`}
                class="text-primary">Sign in</a
              >
            </FieldDescription>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </div>
        </div>

        {#if data.capabilities.github}
          <Field>
            <Button
              id="sign-up-github-button"
              type="button"
              variant="outline"
              class="w-full"
              loading={githubLoading}
              onclick={handleGithubSignIn}
            >
              <GitHubIcon data-slot="button-icon" class="size-4" />
              Continue with GitHub
            </Button>
          </Field>

          <FieldSeparator>OR</FieldSeparator>{/if}

        <div class="grid gap-3">
          <Field>
            <FieldLabel for="sign-up-name">Name</FieldLabel>
            <Input
              id="sign-up-name"
              type="text"
              bind:value={name}
              placeholder="What should we call you?"
              required
            />
          </Field>

          <Field>
            <FieldLabel for="sign-up-email">Email</FieldLabel>
            <Input
              id="sign-up-email"
              type="email"
              bind:value={email}
              placeholder="you@example.com"
              readonly={data.invitationEmail.length > 0}
              required
            />
          </Field>

          <Field>
            <FieldLabel for="sign-up-password">Password</FieldLabel>
            <Input
              id="sign-up-password"
              type="password"
              bind:value={password}
              placeholder="••••••••"
              required
            />
          </Field>

          <FieldError>{error}</FieldError>

          <Field class="gap-6">
            <Button
              id="sign-up-submit-button"
              type="submit"
              disabled={githubLoading}
              {loading}
              class="w-full"
            >
              Sign up
            </Button>
            {#if !data.deployment.selfHosted}<FieldDescription
                class="text-center text-balance"
              >
                By continuing, you agree to our <a
                  href="https://orvo.sh/legal/terms-of-service"
                  >Terms of Service</a
                >,
                <a href="https://orvo.sh/legal/privacy-policy">Privacy Policy</a
                >
                and
                <a href="https://orvo.sh/legal/dpa">Data Processing Agreement</a
                >.
              </FieldDescription>{/if}
          </Field>
        </div>
      </FieldGroup>
    </form>
  </div>
{/if}
