<script lang="ts" generics="Item">
  import { Button } from "@repo/components/ui/button";
  import type { Snippet } from "svelte";

  let {
    items,
    scope,
    children,
  }: {
    items: Item[];
    scope: string;
    children: Snippet<[Item[]]>;
  } = $props();

  const pageSize = 15;
  let selectedPage = $state(1);
  const totalPages = $derived(Math.max(1, Math.ceil(items.length / pageSize)));
  const currentPage = $derived(Math.min(selectedPage, totalPages));

  $effect(() => {
    void scope;
    selectedPage = 1;
  });

  $effect(() => {
    if (selectedPage > totalPages) selectedPage = totalPages;
  });
</script>

<div class="-m-1 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-1">
  {@render children(
    items.slice((currentPage - 1) * pageSize, currentPage * pageSize),
  )}
  <nav aria-label="Pagination" class="flex shrink-0 justify-end gap-1.5 px-1">
    <Button
      variant="outline"
      disabled={currentPage <= 1}
      onclick={() => (selectedPage = currentPage - 1)}
    >
      Prev
    </Button>
    <Button
      variant="outline"
      disabled={currentPage >= totalPages}
      onclick={() => (selectedPage = currentPage + 1)}
    >
      Next
    </Button>
  </nav>
</div>
