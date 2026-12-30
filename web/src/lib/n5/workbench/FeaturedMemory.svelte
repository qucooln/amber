<script lang="ts">
  import { Icon } from '@immich/ui';
  import { mdiPlay } from '@mdi/js';
  import { n5t } from '../i18n.ts';

  // n5: the one memory at the top of the photos page (upstream shows a row of them): a cinematic strip with when,
  // where and how many, and a button to play it
  export type Memory = {
    title: string;
    href: string;
    src: string;
    // the day the memory is from, YYYY-MM-DD
    date: string;
    images: number;
    videos: number;
    place: string | null;
  };

  interface Props {
    memory: Memory | undefined;
  }

  let { memory }: Props = $props();

  const count = (images: number, videos: number) => {
    if (images > 0 && videos > 0) {
      return $n5t('n5_wb_photos_stats', { images, videos });
    }
    return videos > 0 ? $n5t('n5_wb_videos_only', { videos }) : $n5t('n5_wb_photos_only', { images });
  };
</script>

{#if memory}
  <section data-n5-featured class="relative mx-1 mb-1 h-37.5 overflow-hidden rounded-lg bg-n5-surface-2">
    <img src={memory.src} alt="" class="absolute inset-0 size-full object-cover" />
    <div class="absolute inset-0 bg-linear-to-r from-black/85 via-black/45 to-black/10"></div>
    <div class="absolute inset-y-4 inset-s-4 flex flex-col text-white">
      <span data-n5-featured-kicker class="text-[11.5px] tracking-[3px] text-white/65">
        {$n5t('n5_wb_memories', { title: memory.title })}
      </span>
      <h2 class="mt-1.5 text-[27px] leading-tight font-light tracking-wide">
        {memory.place ?? memory.date.replaceAll('-', '.')}
      </h2>
      <span data-n5-featured-count class="mt-0.5 font-mono text-[11.5px] text-white/65 tabular-nums">
        {count(memory.images, memory.videos)}
      </span>
    </div>
    <a
      data-n5-featured-play
      href={memory.href}
      class="absolute inset-e-3.5 bottom-3.5 flex h-8 items-center gap-1.5 rounded-lg border border-white/30 px-3 text-[13.5px] text-white backdrop-blur-sm hover:bg-white/10"
    >
      <Icon icon={mdiPlay} size="1em" aria-hidden />
      {$n5t('n5_wb_play_memory')}
    </a>
  </section>
{/if}
