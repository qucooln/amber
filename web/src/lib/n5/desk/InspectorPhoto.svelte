<script lang="ts">
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import { Route } from '#lib/route.ts';
  import { locale } from '#lib/stores/preferences.store.ts';
  import { copyToClipboard, getAssetMediaUrl, getPeopleThumbnailUrl } from '#lib/utils.ts';
  import { getByteUnitString } from '#lib/utils/byte-units.ts';
  import { getCameraName } from '#lib/utils/camera-utils.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { AssetMediaSize, updateAsset, type AssetResponseDto } from '@immich/sdk';
  import {
    mdiCheck,
    mdiChevronRight,
    mdiClose,
    mdiContentCopy,
    mdiHeart,
    mdiHeartOutline,
    mdiStar,
    mdiStarOutline,
  } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import { tauOf } from '../lens/year-layout.ts';
  import RingMini from '../viewer/info/RingMini.svelte';
  import {
    KIND_LABEL,
    copiesLine,
    exposureChips,
    lensName,
    loadAssetInfo,
    photoKinds,
    type AssetInfo,
    type AssetKind,
  } from '../viewer/info/asset-info.ts';
  import InspectorMap from './InspectorMap.svelte';
  import { loadCullFlags, saveCullFlag, type CullFlag } from './cull.svelte.ts';

  // n5 (the inspector on one photo): the photo; its file and size; what kind
  // of picture it is (a screenshot, a portrait, …: server/src/n5/info/kinds.ts); keep / reject, stars and favorite;
  // when, the camera and lens, the four exposure numbers (a video's length); where, with a little map; the people and
  // the tags; the file (path, size, the albums it is in); its copies and their checks; its stack; and where it is on the
  // rings. The design's events, similar photos and what a model sees in it wait for those (no data yet)
  // kind: the most telling of its kinds, for the inspector's title
  type Props = { asset: AssetResponseDto; kind?: AssetKind };
  let { asset, kind = $bindable() }: Props = $props();

  let info = $state<{ id: string; value?: AssetInfo }>();
  let flag = $state<CullFlag | undefined>();
  let rating = $state(0);
  let favorite = $state(false);
  $effect(() => {
    const id = asset.id;
    const controller = new AbortController();
    info = { id };
    rating = asset.exifInfo?.rating ?? 0;
    favorite = asset.isFavorite;
    flag = undefined;
    loadAssetInfo(id, controller.signal)
      .then((value) => {
        if (info?.id === id) {
          info = { id, value };
        }
      })
      .catch(() => {});
    loadCullFlags([id])
      .then((flags) => {
        if (asset.id === id) {
          flag = flags[id];
        }
      })
      .catch(() => {});
    return () => controller.abort();
  });

  const exif = $derived(asset.exifInfo);
  const kinds = $derived<AssetKind[]>(photoKinds(asset, info?.id === asset.id ? info.value?.kinds : undefined));
  $effect(() => {
    if (kind !== kinds[0]) {
      kind = kinds[0];
    }
  });
  const extension = $derived(asset.originalFileName.split('.').pop()?.toUpperCase() ?? '');
  const size = $derived(exif?.fileSizeInByte ? getByteUnitString(exif.fileSizeInByte, $locale) : '');
  const shot = $derived.by(() => {
    const date = new Date(asset.localDateTime);
    const day = date.toLocaleDateString($locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short',
      timeZone: 'UTC',
    });
    const time = date.toLocaleTimeString($locale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    });
    return `${day} · ${time}`;
  });
  const camera = $derived(exif?.make || exif?.model ? getCameraName(exif.make, exif.model) : '');
  const lens = $derived(lensName(exif, $n5t, $locale));
  const chips = $derived(exposureChips(exif, $locale));
  // a video's length (upstream's duration: milliseconds)
  const duration = $derived.by(() => {
    if (asset.type !== 'VIDEO' || !asset.duration) {
      return '';
    }
    const total = Math.round(asset.duration / 1000);
    const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    const rest = `${hours ? String(minutes).padStart(2, '0') : minutes}:${String(seconds).padStart(2, '0')}`;
    return hours ? `${hours}:${rest}` : rest;
  });
  const dimensions = $derived(
    exif?.exifImageWidth && exif.exifImageHeight ? `${exif.exifImageWidth} × ${exif.exifImageHeight}` : '',
  );
  const place = $derived([exif?.city ?? exif?.state, exif?.country].filter(Boolean).join(' · '));
  const point = $derived(
    typeof exif?.latitude === 'number' && typeof exif.longitude === 'number'
      ? { lat: exif.latitude, lng: exif.longitude }
      : undefined,
  );
  const coordinates = $derived(
    point
      ? `${Math.abs(point.lat).toFixed(2)}°${point.lat >= 0 ? 'N' : 'S'} ${Math.abs(point.lng).toFixed(2)}°${point.lng >= 0 ? 'E' : 'W'}`
      : '',
  );
  const people = $derived((asset.people ?? []).filter((person) => !person.isHidden));
  const tags = $derived(asset.tags ?? []);
  const year = $derived(Number(asset.localDateTime.slice(0, 4)));
  const tau = $derived(tauOf(asset.localDateTime));
  const yearMonth = $derived(
    new Date(asset.localDateTime).toLocaleDateString($locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }),
  );
  const copies = $derived(info?.value ? copiesLine(info.value.copies, $n5t, $locale) : undefined);
  const DOT = { good: 'bg-[#34c759]', wait: 'bg-n5-accent', bad: 'bg-[#ff453a]', unknown: 'bg-n5-faint' };

  const mark = async (next: CullFlag) => {
    const before = flag;
    flag = flag === next ? undefined : next;
    try {
      await saveCullFlag([asset.id], flag ?? null);
    } catch (error) {
      flag = before;
      handleError(error, $n5t('n5_cull_failed'));
    }
  };
  const rate = async (stars: number) => {
    const before = rating;
    rating = rating === stars ? 0 : stars;
    try {
      await updateAsset({ id: asset.id, updateAssetDto: { rating } });
    } catch (error) {
      rating = before;
      handleError(error, $n5t('n5_cull_failed'));
    }
  };
  const toggleFavorite = async () => {
    const before = favorite;
    favorite = !favorite;
    try {
      await updateAsset({ id: asset.id, updateAssetDto: { isFavorite: favorite } });
    } catch (error) {
      favorite = before;
      handleError(error, $n5t('n5_cull_failed'));
    }
  };
</script>

<div class="photo" data-n5-ins-photo>
  <img
    class="pv"
    src={getAssetMediaUrl({ id: asset.id, size: AssetMediaSize.Preview, cacheKey: asset.thumbhash })}
    alt={asset.originalFileName}
  />
  <h3><span class="name">{asset.originalFileName}</span><span class="size">{size}</span></h3>
  <div class="kinds" data-n5-ins-kinds>
    {#each kinds as kind (kind)}<span class="kind">{$n5t(KIND_LABEL[kind])}</span>{/each}
    {#if extension}<span class="ext">{extension}</span>{/if}
  </div>

  <div class="marks" data-n5-ins-marks>
    <button
      type="button"
      class="flag keep"
      class:on={flag === 'pick'}
      aria-pressed={flag === 'pick'}
      onclick={() => mark('pick')}
    >
      <PhotoIcon icon={mdiCheck} size={15} />{$n5t('n5_cull_pick')}
    </button>
    <button
      type="button"
      class="flag reject"
      class:on={flag === 'reject'}
      aria-pressed={flag === 'reject'}
      onclick={() => mark('reject')}
    >
      <PhotoIcon icon={mdiClose} size={15} />{$n5t('n5_cull_reject')}
    </button>
    <span class="stars">
      {#each [1, 2, 3, 4, 5] as stars (stars)}
        <button
          type="button"
          class:on={rating >= stars}
          aria-label={$n5t('n5_ins_stars', { count: stars })}
          aria-pressed={rating === stars}
          onclick={() => rate(stars)}
        >
          <PhotoIcon icon={rating >= stars ? mdiStar : mdiStarOutline} size={16} />
        </button>
      {/each}
    </span>
    <button
      type="button"
      class="heart"
      class:on={favorite}
      aria-label={$n5t('n5_ins_favorite')}
      aria-pressed={favorite}
      onclick={toggleFavorite}
    >
      <PhotoIcon icon={favorite ? mdiHeart : mdiHeartOutline} size={18} />
    </button>
  </div>

  <dl class="kv">
    <dt>{$n5t('n5_ins_shot')}</dt>
    <dd>{shot}</dd>
    <dt>{$n5t('n5_ins_camera')}</dt>
    <dd>
      {#if camera}
        <a href={Route.search({ make: exif?.make ?? undefined, model: exif?.model ?? undefined })}>{camera}</a>
      {:else}<span class="muted">{$n5t('n5_info_no_camera')}</span>{/if}
    </dd>
    {#if lens}
      <dt>{$n5t('n5_ins_lens')}</dt>
      <dd>{lens}</dd>
    {/if}
    {#if duration}
      <dt>{$n5t('n5_ins_duration')}</dt>
      <dd>{duration}</dd>
    {/if}
  </dl>
  {#if chips.length > 0}
    <div class="exif4" data-n5-ins-exposure>
      {#each chips as chip (chip)}<span>{chip}</span>{/each}
    </div>
  {:else if asset.type !== 'VIDEO'}
    <div class="exif4 none" data-n5-ins-exposure>{$n5t('n5_info_no_exposure')}</div>
  {/if}

  <section data-n5-ins-place>
    <h5>{$n5t('n5_ins_place')}</h5>
    {#if point}
      <InspectorMap id={asset.id} lat={point.lat} lng={point.lng} />
    {/if}
    <p>
      {place || (point ? '' : $n5t('n5_ins_no_gps'))}
      {#if coordinates}<span class="muted mono">{coordinates}</span>{/if}
    </p>
  </section>

  {#if people.length > 0}
    <section data-n5-ins-people>
      <h5>{$n5t('n5_ins_people')}</h5>
      <div class="faces">
        {#each people as person (person.id)}
          <a href={Route.viewPerson(person)} title={person.name}>
            <img src={getPeopleThumbnailUrl(person)} alt="" />
            {#if person.name}<span>{person.name}</span>{/if}
          </a>
        {/each}
      </div>
    </section>
  {/if}

  {#if tags.length > 0}
    <section data-n5-ins-tags>
      <h5>{$n5t('n5_ins_tags')}</h5>
      <div class="tagrow">
        {#each tags as tag (tag.id)}<a href={Route.tags({ path: tag.value })}>{tag.value}</a>{/each}
      </div>
    </section>
  {/if}

  <section>
    <h5>{$n5t('n5_info_file')}</h5>
    <dl class="kv">
      <dt>{$n5t('n5_ins_path')}</dt>
      <dd class="mono path">
        <span>{asset.originalPath}</span>
        {#if asset.originalPath}
          <button
            type="button"
            onclick={() => void copyToClipboard(asset.originalPath)}
            aria-label={$n5t('n5_copy_path')}
            title={$n5t('n5_copy_path')}
          >
            <PhotoIcon icon={mdiContentCopy} size={15} />
          </button>
        {/if}
      </dd>
      {#if dimensions}
        <dt>{$n5t('n5_ins_size')}</dt>
        <dd>{dimensions}</dd>
      {/if}
      <dt>{$n5t('n5_ins_albums')}</dt>
      <dd data-n5-ins-albums>
        {#if info?.value?.albums?.length}
          {#each info.value.albums as album, index (album.id)}{#if index > 0}、{/if}<a href={Route.viewAlbum(album)}>
              {album.name}
            </a>{/each}
        {:else if info?.value}
          <span class="muted">{$n5t('n5_ins_no_albums')}</span>
        {/if}
      </dd>
    </dl>
  </section>

  <section data-n5-ins-copies>
    <h5>{$n5t('n5_ins_copies')}</h5>
    {#if copies}
      <p class="copies"><span class="dot {DOT[copies.tone]}"></span>{copies.main}</p>
      {#each copies.notes as note (note)}<p class="muted note">{note}</p>{/each}
    {/if}
  </section>

  {#if asset.stack?.assetCount && asset.stack.assetCount > 1}
    <section data-n5-ins-stack>
      <h5>{$n5t('n5_ins_stack', { count: asset.stack.assetCount })}</h5>
    </section>
  {/if}

  <section data-n5-ins-ring>
    <h5>{$n5t('n5_ins_on_rings')}</h5>
    <button
      type="button"
      class="rings"
      data-n5-ins-locate
      title={$n5t('n5_ins_locate')}
      onclick={() => dispatchEvent(new CustomEvent('n5-locate-ring', { detail: { id: asset.id, year, asset } }))}
    >
      <RingMini years={info?.value?.years ?? [year]} {year} {tau} label={$n5t('n5_info_ring', { year })} />
      <span>{yearMonth}</span>
      <PhotoIcon icon={mdiChevronRight} size={16} />
    </button>
  </section>
</div>

<style>
  .photo {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 12.5px;
  }
  .pv {
    width: 100%;
    max-height: 300px;
    border-radius: 10px;
    object-fit: contain;
    background: color-mix(in srgb, var(--n5-fg) 5%, transparent);
  }
  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    font-size: 15px;
    font-weight: 700;
  }
  h3 .name {
    flex: 1;
    min-width: 0;
    word-break: break-all;
  }
  h3 .size {
    flex: none;
    font-size: 12px;
    font-weight: 500;
    color: var(--n5-muted);
  }
  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: -4px;
  }
  .kinds span {
    padding: 1px 7px;
    border-radius: 5px;
    font-size: 11.5px;
    background: color-mix(in srgb, var(--n5-fg) 7%, transparent);
  }
  .kinds .kind:first-child {
    background: color-mix(in srgb, var(--n5-accent) 18%, transparent);
    color: var(--n5-fg);
  }
  .kinds .ext {
    color: var(--n5-muted);
    font-family: var(--font-mono, ui-monospace, monospace);
  }
  .marks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .flag {
    display: flex;
    align-items: center;
    gap: 3px;
    height: 26px;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 12px;
    color: var(--n5-muted);
    box-shadow: inset 0 0 0 0.5px var(--n5-line);
  }
  .flag:not(.on):hover {
    color: var(--n5-fg);
    background: var(--n5-surface);
  }
  .marks button:focus-visible,
  .path button:focus-visible,
  .rings:focus-visible {
    outline: 2px solid var(--n5-accent-line);
    outline-offset: 1px;
  }
  .flag.keep.on {
    background: color-mix(in srgb, #34c759 20%, transparent);
    color: var(--n5-fg);
  }
  .flag.reject.on {
    background: color-mix(in srgb, #ff453a 20%, transparent);
    color: var(--n5-fg);
  }
  .stars {
    display: flex;
    margin-inline-start: 2px;
  }
  .stars button,
  .heart {
    display: grid;
    place-items: center;
    width: 22px;
    height: 26px;
    border-radius: 6px;
    color: var(--n5-muted);
  }
  .stars button.on,
  .stars button:hover {
    color: var(--n5-accent);
  }
  .heart {
    margin-inline-start: auto;
  }
  .heart.on,
  .heart:hover {
    color: #ff453a;
  }
  .kv {
    display: grid;
    grid-template-columns: 52px 1fr;
    gap: 5px 10px;
    margin: 0;
  }
  .kv dt {
    color: var(--n5-muted);
  }
  .kv dd {
    min-width: 0;
    margin: 0;
  }
  .kv a:hover,
  .faces a:hover span,
  .tagrow a:hover {
    text-decoration: underline;
  }
  .exif4 {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    overflow: hidden;
    border-radius: 8px;
    box-shadow: inset 0 0 0 0.5px var(--n5-line);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .exif4 span {
    padding: 6px 4px;
    text-align: center;
    white-space: nowrap;
  }
  .exif4 span + span {
    border-inline-start: 0.5px solid var(--n5-line);
  }
  .exif4.none {
    display: block;
    padding: 7px 10px;
    color: var(--n5-muted);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 10px;
    border-top: 0.5px solid var(--n5-line);
  }
  section h5 {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--n5-faint);
  }
  section p {
    margin: 0;
  }
  .muted {
    color: var(--n5-muted);
  }
  .mono {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 11.5px;
  }
  p .mono {
    margin-inline-start: 6px;
  }
  .path {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 4px;
    word-break: break-all;
  }
  .path button {
    padding: 3px;
    border-radius: 5px;
    color: var(--n5-muted);
  }
  .path button:hover,
  .rings:hover,
  .rings:focus-visible {
    color: var(--n5-nav-active);
    background: var(--n5-accent-bg);
  }
  .faces {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .faces a {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .faces img {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    object-fit: cover;
  }
  .tagrow {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .tagrow a {
    padding: 1px 7px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--n5-fg) 7%, transparent);
  }
  .copies {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
  }
  .note {
    padding-inline-start: 13px;
    font-size: 11.5px;
  }
  .rings span {
    flex: 1;
    text-align: start;
  }
  .rings {
    display: flex;
    padding-inline-end: 6px;
    border-radius: 10px;
    align-items: center;
    gap: 12px;
    color: var(--n5-muted);
  }
</style>
