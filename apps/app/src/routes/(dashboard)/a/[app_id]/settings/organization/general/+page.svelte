<script lang="ts">
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { deleteOrganizationCommand } from "$lib/api/organizations.remote";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { authClient } from "$lib/auth-client";
  import { Button } from "@repo/components/ui/button";
  import { Field, FieldLabel } from "@repo/components/ui/field";
  import { Input } from "@repo/components/ui/input";
  import { toast } from "@repo/components/ui/sonner";
  import { IconDeviceFloppy } from "@tabler/icons-svelte";
  import { onMount } from "svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  let name = $state(data.currentOrganization?.name ?? "");
  let saving = $state(false);
  let error = $state("");
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
  let deleteOpen = $state(false);
  let confirmationName = $state("");
  let deleting = $state(false);

  const deleteOrganization = async (event: MouseEvent) => {
    event.preventDefault();
    if (deleting || confirmationName !== data.currentOrganization?.name) return;
    deleting = true;
    try {
      const result = await deleteOrganizationCommand({
        name: confirmationName,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      deleteOpen = false;
      toast.success("Organization deleted.");
      await goto(resolve("/organizations"), { invalidateAll: true });
    } catch {
      toast.error("Failed to delete organization. Please try again.");
    } finally {
      deleting = false;
    }
  };

  const save = async () => {
    if (!data.currentOrganization) {
      error = "Organization not found.";
      return;
    }

    error = "";

    if (name.trim().length < 2) {
      error = "Organization name must be at least 2 characters.";
      return;
    }

    saving = true;

    const result = await authClient.organization.update({
      organizationId: data.currentOrganization.id,
      data: {
        name: name.trim(),
      },
    });

    if (result.error) {
      error = result.error.message || "Failed to update organization.";
      saving = false;
      return;
    }

    await invalidateAll();
    toast.success("Organization updated.");
    saving = false;
  };
</script>

<div class="flex w-full max-w-2xl flex-col gap-10">
  <section class="space-y-4">
    <Field>
      <FieldLabel for="organization-name">Organization name</FieldLabel>
      <div class="flex items-center gap-2">
        <Input
          id="organization-name"
          bind:value={name}
          minlength={2}
          maxlength={64}
          placeholder="Organization name"
        />

        <Button type="button" variant="outline" loading={saving} onclick={save}>
          <IconDeviceFloppy data-slot="button-icon" />
          Save
        </Button>
      </div>
    </Field>

    {#if error}
      <p class="text-sm text-destructive">{error}</p>
    {/if}
  </section>
  {#if data.canDeleteOrganization}
    <section class="space-y-3 border-t pt-6">
      <h2 class="text-sm font-medium">Delete organization</h2>
      <p class="text-sm text-muted-foreground">
        Remove this organization, its apps, and their live telemetry.
      </p>
      <Button
        variant="destructive"
        disabled={!mounted}
        data-testid="delete-organization"
        onclick={() => {
          confirmationName = "";
          deleteOpen = true;
        }}
      >
        Delete organization
      </Button>
    </section>
  {/if}
</div>

<AlertDialog.Root bind:open={deleteOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete organization?</AlertDialog.Title>
      <AlertDialog.Description>
        This cannot be undone. All members will lose access when deletion
        completes.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <Field>
      <FieldLabel for="delete-organization-name"
        >Type {data.currentOrganization?.name} to confirm</FieldLabel
      >
      <Input
        id="delete-organization-name"
        bind:value={confirmationName}
        disabled={deleting}
        autocomplete="off"
        data-testid="delete-organization-name"
      />
    </Field>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleting}>Cancel</AlertDialog.Cancel>
      <Button
        variant="destructive"
        loading={deleting}
        disabled={confirmationName !== data.currentOrganization?.name ||
          deleting}
        onclick={deleteOrganization}
        data-testid="confirm-delete-organization"
      >
        Delete organization
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
