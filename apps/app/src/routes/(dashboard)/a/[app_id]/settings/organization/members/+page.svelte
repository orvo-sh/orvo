<script lang="ts">
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { authClient } from "$lib/auth-client";
  import * as Avatar from "@repo/components/ui/avatar";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import { Spinner } from "@repo/components/ui/spinner";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconCopy,
    IconDotsVertical,
    IconTrash,
    IconX,
  } from "@tabler/icons-svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  // Starts closed and opens from the URL after mount; a writable $derived would open it during SSR.
  // eslint-disable-next-line svelte/prefer-writable-derived
  let inviteDialogOpen = $state(false);
  let inviting = $state(false);
  let removingMemberId = $state("");
  let cancelingInvitationId = $state("");
  let inviteEmail = $state("");
  let inviteRole = $state<"member" | "admin" | "owner">("member");
  let inviteAppAccessMode = $state<"all" | "selected">("all");
  let inviteAppIds = $state<string[]>([]);
  let error = $state("");
  let inviteLink = $state("");
  const members = $derived(data.members);
  const invitations = $derived(data.invitations);

  const getInitials = (value: string) =>
    value
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("");

  const clearInviteQuery = async () => {
    if (page.url.searchParams.get("invite") === "1") {
      // Drops the query from the current route.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      await goto(page.url.pathname, {
        replaceState: true,
        noScroll: true,
      });
    }
  };

  const getInviteLink = (invitationId: string) =>
    new URL(resolve(`/invite/${invitationId}`), page.url.origin).toString();

  const copyInviteLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Invite link copied.");
    } catch {
      inviteLink = link;
    }
  };

  const invite = async () => {
    if (!data.currentOrganization) {
      error = "Organization not found.";
      return;
    }

    error = "";

    if (inviteEmail.trim().length === 0) {
      error = "Email is required.";
      return;
    }

    if (inviteAppAccessMode === "selected" && inviteAppIds.length === 0) {
      error = "Select at least one app for this invitation.";
      return;
    }

    inviting = true;

    const result = await authClient.organization.inviteMember({
      email: inviteEmail.trim(),
      role: inviteRole,
      organizationId: data.currentOrganization.id,
      appAccessMode: inviteAppAccessMode,
      appIds: JSON.stringify(
        inviteAppAccessMode === "selected" ? inviteAppIds : [],
      ),
    });

    if (result.error) {
      error = result.error.message || "Failed to invite member.";
      inviting = false;
      return;
    }

    inviteDialogOpen = false;
    inviteEmail = "";
    inviteRole = "member";
    inviteAppAccessMode = "all";
    inviteAppIds = [];
    inviting = false;
    await invalidateAll();
    await clearInviteQuery();
    if (data.capabilities.email) toast.success("Invitation sent.");
    else inviteLink = getInviteLink(result.data.id);
  };

  const removeMember = async (memberId: string) => {
    if (!data.currentOrganization) {
      return;
    }

    removingMemberId = memberId;

    const result = await authClient.organization.removeMember({
      memberIdOrEmail: memberId,
      organizationId: data.currentOrganization.id,
    });

    removingMemberId = "";

    if (result.error) {
      toast.error(result.error.message || "Failed to remove member.");
      return;
    }

    await invalidateAll();
    toast.success("Member removed.");
  };

  const leaveOrganization = async (memberId: string) => {
    if (!data.currentOrganization) return;

    removingMemberId = memberId;
    try {
      const result = await authClient.organization.leave({
        organizationId: data.currentOrganization.id,
      });
      if (result.error) {
        toast.error(result.error.message || "Failed to leave organization.");
        return;
      }

      toast.success("You left the organization.");
      await goto(resolve("/organizations"), { invalidateAll: true });
    } catch {
      toast.error("Failed to leave organization.");
    } finally {
      removingMemberId = "";
    }
  };

  const cancelInvitation = async (invitationId: string) => {
    cancelingInvitationId = invitationId;

    const result = await authClient.organization.cancelInvitation({
      invitationId,
    });

    cancelingInvitationId = "";

    if (result.error) {
      toast.error(result.error.message || "Failed to cancel invitation.");
      return;
    }

    await invalidateAll();
    toast.success("Invitation canceled.");
  };

  $effect(() => {
    inviteDialogOpen = page.url.searchParams.get("invite") === "1";
  });

  $effect(() => {
    if (!inviteDialogOpen) {
      void clearInviteQuery();
    }
  });
</script>

<div class="flex w-full max-w-4xl flex-col gap-8">
  {#if error && !inviteDialogOpen}
    <p class="text-sm text-destructive" role="alert">{error}</p>
  {/if}

  <section>
    <h2 class="sr-only">Active members</h2>
    {#if members.length === 0}
      <div
        class="flex flex-col items-center pt-[5%] text-sm text-muted-foreground"
      >
        No members found.
      </div>
    {:else}
      <Card.Root class="gap-0 divide-y rounded-xl p-0 shadow-xs">
        {#each members as member (member.id)}
          <div class="flex items-center gap-2 px-2 py-2">
            <div
              class="flex min-w-0 flex-1 items-center gap-3 px-2 py-0.5 pt-0.75"
            >
              <Avatar.Root class="size-10 border after:hidden">
                <Avatar.Image
                  src={member.user?.image ?? undefined}
                  alt={member.user?.name ?? ""}
                />
                <Avatar.Fallback id={member.user?.id ?? member.id}>
                  {getInitials(member.user?.name ?? member.user?.email ?? "M")}
                </Avatar.Fallback>
              </Avatar.Root>
              <div class="flex min-w-0 flex-col gap-1">
                <div class="text-sm font-medium">
                  {member.user?.name ?? member.user?.email}
                </div>
                <div
                  class="flex flex-wrap gap-0.75 gap-y-1 text-[0.8rem] text-muted-foreground"
                >
                  {member.user?.email} ·
                  <span class="font-medium text-secondary-foreground"
                    >{member.role}</span
                  >
                </div>
              </div>
            </div>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}
                  <Button
                    {...props}
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open actions for ${member.user?.name ?? member.user?.email}`}
                  >
                    {#if removingMemberId === member.id}<Spinner
                        class="size-3.5"
                      />{:else}<IconDotsVertical />{/if}
                  </Button>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" class="w-44">
                <DropdownMenu.Item
                  variant="destructive"
                  disabled={removingMemberId.length > 0}
                  onSelect={() =>
                    void (member.user.id === data.user.id
                      ? leaveOrganization(member.id)
                      : removeMember(member.id))}
                >
                  <IconTrash />
                  {member.user.id === data.user.id
                    ? "Leave organization"
                    : "Remove member"}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        {/each}
      </Card.Root>
    {/if}
  </section>

  {#if invitations.length > 0}
    <section class="space-y-2">
      <h2 class="text-sm font-medium">Pending invitations</h2>
      <Card.Root class="gap-0 divide-y rounded-xl p-0 shadow-xs">
        {#each invitations as invitation (invitation.id)}
          <div class="flex items-center gap-2 px-2 py-2">
            <div
              class="flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-0.5 pt-0.75"
            >
              <div class="text-sm font-medium">{invitation.email}</div>
              <div
                class="flex flex-wrap gap-0.75 gap-y-1 text-[0.8rem] text-muted-foreground"
              >
                <span class="font-medium text-secondary-foreground"
                  >{invitation.role}</span
                >
                ·
                <span class="font-medium text-secondary-foreground"
                  >{invitation.appAccessMode === "selected"
                    ? "Selected apps"
                    : "All apps"}</span
                >
                · {data.capabilities.email ? "Sent" : "Created"}
                <span class="font-medium text-secondary-foreground"
                  >{new Date(invitation.createdAt).toLocaleString()}</span
                >
              </div>
            </div>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}
                  <Button
                    {...props}
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open actions for ${invitation.email}`}
                  >
                    {#if cancelingInvitationId === invitation.id}<Spinner
                        class="size-3.5"
                      />{:else}<IconDotsVertical />{/if}
                  </Button>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" class="w-44">
                <DropdownMenu.Item
                  onSelect={() =>
                    void copyInviteLink(getInviteLink(invitation.id))}
                >
                  <IconCopy /> Copy invite link
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  variant="destructive"
                  disabled={cancelingInvitationId.length > 0}
                  onSelect={() => void cancelInvitation(invitation.id)}
                >
                  <IconX /> Cancel invitation
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        {/each}
      </Card.Root>
    </section>
  {/if}
</div>

<Dialog.Root bind:open={inviteDialogOpen}>
  <Dialog.Content class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Invite member</Dialog.Title>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-2">
        <Label for="invite-email">Email</Label>
        <Input
          id="invite-email"
          bind:value={inviteEmail}
          type="email"
          placeholder="name@company.com"
        />
      </div>

      <div class="space-y-2">
        <Label for="invite-app-access">App access</Label>
        <Select.Root type="single" bind:value={inviteAppAccessMode}>
          <Select.Trigger id="invite-app-access" class="w-full bg-background">
            {inviteAppAccessMode === "all" ? "All apps" : "Selected apps"}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="all" label="All apps" />
            <Select.Item value="selected" label="Selected apps" />
          </Select.Content>
        </Select.Root>
      </div>

      {#if inviteAppAccessMode === "selected"}
        <div class="space-y-2">
          <Label for="invite-apps">Selected apps</Label>
          <Select.Root type="multiple" bind:value={inviteAppIds}>
            <Select.Trigger id="invite-apps" class="w-full bg-background">
              {inviteAppIds.length === 0
                ? "Choose apps"
                : `${data.apps.find((app) => app.id === inviteAppIds[0])?.name ?? "Selected app"}${inviteAppIds.length > 1 ? ` + ${inviteAppIds.length - 1} more` : ""}`}
            </Select.Trigger>
            <Select.Content class="max-h-44">
              {#each data.apps as app (app.id)}
                <Select.Item value={app.id} label={app.name} />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
      {/if}

      <div class="space-y-2">
        <Label for="invite-role">Role</Label>
        <Select.Root type="single" bind:value={inviteRole}>
          <Select.Trigger id="invite-role" class="w-full bg-background">
            {inviteRole === "member"
              ? "Member"
              : inviteRole === "admin"
                ? "Admin"
                : "Owner"}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="member" label="Member" />
            <Select.Item value="admin" label="Admin" />
            <Select.Item value="owner" label="Owner" />
          </Select.Content>
        </Select.Root>
      </div>

      {#if error}
        <p class="text-sm text-destructive">{error}</p>
      {/if}
    </div>

    <Dialog.Footer>
      <Button
        type="button"
        variant="outline"
        onclick={() => (inviteDialogOpen = false)}
      >
        Cancel
      </Button>
      <Button type="button" loading={inviting} onclick={invite}>
        {data.capabilities.email ? "Send invite" : "Create invite link"}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<Dialog.Root
  bind:open={() => inviteLink.length > 0, (open) => !open && (inviteLink = "")}
>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Share this invite link</Dialog.Title>
      <Dialog.Description>
        Send it to the person you invited. It only works for their email
        address.
      </Dialog.Description>
    </Dialog.Header>
    <Input
      value={inviteLink}
      readonly
      aria-label="Invite link"
      onfocus={(event) => event.currentTarget.select()}
    />
    <Dialog.Footer>
      <Button type="button" onclick={() => void copyInviteLink(inviteLink)}>
        <IconCopy data-slot="button-icon" />
        Copy link
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
