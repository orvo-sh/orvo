<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { deleteAppCommand, updateAppCommand } from "$lib/api/apps.remote";
  import { MAX_UPLOAD_FILE_SIZE_BYTES } from "$lib/constants";
  import { uploadFile } from "$lib/upload-file";
  import {
    Avatar,
    AvatarFallback,
    AvatarImage,
  } from "@repo/components/ui/avatar";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { Button } from "@repo/components/ui/button";
  import { Field, FieldLabel } from "@repo/components/ui/field";
  import { Input } from "@repo/components/ui/input";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconBox,
    IconDeviceFloppy,
    IconUpload,
    IconX,
  } from "@tabler/icons-svelte";
  import { onDestroy, onMount } from "svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  let appName = $state(data.currentApp?.name ?? "");
  let logo = $state<string | null>(data.currentApp?.logo ?? null);
  let logoPreviewUrl = $state<string | null>(null);
  let logoInput = $state<HTMLInputElement | null>(null);
  let uploadingLogo = $state(false);
  let saving = $state(false);
  let error = $state("");
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
  let deleteOpen = $state(false);
  let confirmationName = $state("");
  let deleting = $state(false);

  const deleteApp = async () => {
    if (
      !data.currentApp ||
      deleting ||
      confirmationName !== data.currentApp.name
    )
      return;
    deleting = true;
    try {
      const result = await deleteAppCommand({
        id: data.currentApp.id,
        name: confirmationName,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      deleteOpen = false;
      toast.success("App deleted.");
      const nextApp = data.apps.find((app) => app.id !== data.currentApp?.id);
      // Both branches are resolved; the rule does not follow conditional expressions.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      await goto(nextApp ? resolve(`/a/${nextApp.id}`) : resolve("/apps/new"), {
        invalidateAll: true,
      });
    } catch {
      toast.error("Failed to delete app. Please try again.");
    } finally {
      deleting = false;
    }
  };

  const revokeLogoPreviewUrl = () => {
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    logoPreviewUrl = null;
  };

  const saveLogo = async (nextLogo: string | null) => {
    if (!data.currentApp) {
      toast.error("App not found.");
      return;
    }

    saving = true;
    const result = await settleCommand(
      updateAppCommand({
        id: data.currentApp.id,
        name: data.currentApp.name,
        logo: nextLogo,
      }),
    );

    if (!result.success) {
      revokeLogoPreviewUrl();
      toast.error(result.error);
      saving = false;
      return;
    }

    logo = nextLogo;
    await invalidateAll();
    revokeLogoPreviewUrl();
    toast.success(nextLogo ? "App logo updated." : "App logo removed.");
    saving = false;
  };

  const clearLogo = async () => {
    revokeLogoPreviewUrl();
    error = "";
    if (logoInput) logoInput.value = "";
    await saveLogo(null);
  };

  const handleLogoInput = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) return;

    error = "";

    if (!file.type.startsWith("image/")) {
      error = "Please upload an image file.";
      input.value = "";
      return;
    }

    if (file.size > MAX_UPLOAD_FILE_SIZE_BYTES) {
      error = "Please upload an image smaller than 10 MB.";
      input.value = "";
      return;
    }

    revokeLogoPreviewUrl();
    logoPreviewUrl = URL.createObjectURL(file);
    uploadingLogo = true;

    try {
      const uploadedLogo = await uploadFile(file);
      await saveLogo(uploadedLogo);
    } catch (uploadError) {
      revokeLogoPreviewUrl();
      error =
        uploadError instanceof Error
          ? uploadError.message
          : "Failed to upload app logo.";
    } finally {
      uploadingLogo = false;
      input.value = "";
    }
  };

  const saveAppName = async () => {
    if (!data.currentApp) {
      error = "App not found.";
      return;
    }

    error = "";

    if (uploadingLogo) {
      error = "Wait for the logo upload to finish.";
      return;
    }

    if (appName.trim().length < 2) {
      error = "App name must be at least 2 characters.";
      return;
    }

    saving = true;

    const result = await settleCommand(
      updateAppCommand({
        id: data.currentApp.id,
        name: appName.trim(),
      }),
    );

    if (!result.success) {
      error = result.error;
      saving = false;
      return;
    }

    await invalidateAll();
    revokeLogoPreviewUrl();
    toast.success("App name updated.");
    saving = false;
  };

  onDestroy(revokeLogoPreviewUrl);
</script>

<div class="flex w-full max-w-2xl flex-col gap-12">
  {#if data.capabilities.uploads}
    <section>
      <Field>
        <FieldLabel>App logo</FieldLabel>
        <div class="flex items-center gap-4">
          <Avatar class="size-16 rounded-lg border after:hidden">
            <AvatarImage
              src={logoPreviewUrl ?? logo ?? undefined}
              alt={appName || "App logo"}
              class="rounded-lg object-cover"
            />
            <AvatarFallback class="rounded-lg">
              <IconBox class="size-5" />
            </AvatarFallback>
          </Avatar>

          <div class="space-y-2">
            <div class="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                loading={uploadingLogo}
                disabled={saving}
                onclick={() => logoInput?.click()}
              >
                <IconUpload data-slot="button-icon" />
                {logo ? "Change logo" : "Upload logo"}
              </Button>

              {#if logo && !uploadingLogo && !saving}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={uploadingLogo || saving}
                  onclick={clearLogo}
                >
                  <IconX data-slot="button-icon" />
                  Remove
                </Button>
              {/if}
            </div>

            <p class="text-sm text-muted-foreground">
              PNG, JPG, GIF, SVG, or WebP up to 10 MB.
            </p>
          </div>
        </div>

        <input
          bind:this={logoInput}
          type="file"
          accept="image/*"
          class="hidden"
          onchange={(event) => void handleLogoInput(event)}
        />
      </Field>
    </section>{/if}

  <section>
    <Field>
      <FieldLabel for="app-name">App name</FieldLabel>
      <div class="flex items-center gap-2">
        <Input
          id="app-name"
          bind:value={appName}
          minlength={2}
          maxlength={64}
          placeholder="App name"
        />

        <Button
          type="button"
          variant="outline"
          loading={saving}
          disabled={uploadingLogo}
          onclick={saveAppName}
        >
          <IconDeviceFloppy data-slot="button-icon" />
          Save
        </Button>
      </div>
    </Field>

    {#if error}
      <p class="text-sm text-destructive">{error}</p>
    {/if}
  </section>
  {#if data.canDeleteApp}
    <section class="space-y-3 border-t pt-6">
      <h2 class="text-sm font-medium">Delete app</h2>
      <p class="text-sm text-muted-foreground">
        Remove this app and its live telemetry.
      </p>
      <Button
        variant="destructive"
        disabled={!mounted || saving || uploadingLogo}
        data-testid="delete-app"
        onclick={() => {
          confirmationName = "";
          deleteOpen = true;
        }}>Delete app</Button
      >
    </section>
  {/if}
</div>

<AlertDialog.Root bind:open={deleteOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete app?</AlertDialog.Title>
      <AlertDialog.Description
        >This cannot be undone. The app, its configuration, and live telemetry
        will be deleted.</AlertDialog.Description
      >
    </AlertDialog.Header>
    <Field>
      <FieldLabel for="delete-app-name"
        >Type {data.currentApp?.name} to confirm</FieldLabel
      >
      <Input
        id="delete-app-name"
        bind:value={confirmationName}
        disabled={deleting}
        autocomplete="off"
        data-testid="delete-app-name"
      />
    </Field>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleting}>Cancel</AlertDialog.Cancel>
      <Button
        variant="destructive"
        loading={deleting}
        disabled={confirmationName !== data.currentApp?.name || deleting}
        onclick={deleteApp}
        data-testid="confirm-delete-app">Delete app</Button
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
