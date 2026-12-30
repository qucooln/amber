<script lang="ts">
  import type { Snippet } from 'svelte';
  import { provideKeptTab, type Address, type KeptTab } from './kept-tabs.svelte.ts';
  import type { Tab } from './nav-model.ts';

  // n5: one kept tab's page (TabHost). Hidden, it stays laid out where it was (its scroll kept: `display: none` would
  // drop it), not painted, out of reach of taps, the keyboard and assistive tech
  type Props = { tab: Tab; active: boolean; url: Address; children: Snippet };
  let { tab, active, url, children }: Props = $props();

  const kept: KeptTab = {
    get tab() {
      return tab;
    },
    get active() {
      return active;
    },
    get url() {
      return url;
    },
  };
  provideKeptTab(kept);
</script>

<div
  class="n5-kept-tab"
  data-n5-tab-root={tab}
  data-n5-tab-hidden={active ? undefined : ''}
  inert={!active}
  aria-hidden={active ? undefined : 'true'}
>
  {@render children()}
</div>

<!-- shown, in its place as the route's page would be; hidden, out of the flow over the screen, the same size (pages
     are as tall as the screen: ShellFrame), so nothing in it moves -->
<style>
  .n5-kept-tab[data-n5-tab-hidden] {
    position: absolute;
    inset: 0;
    visibility: hidden;
    pointer-events: none;
  }
</style>
