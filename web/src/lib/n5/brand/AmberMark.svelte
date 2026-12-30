<script lang="ts">
  // n5: the Amber mark (an aperture in an amber disc) — the app icon, the sidebar, the login page
  interface Props {
    size?: number;
    class?: string;
  }

  let { size = 24, class: className = '' }: Props = $props();
  // gradient ids unique per mark, there can be several on a page
  const uid = $props.id();
</script>

<svg
  width={size}
  height={size}
  class={className}
  aria-hidden="true"
  xmlns="http://www.w3.org/2000/svg"
  viewBox="0 0 1024 1024"
>
  <defs>
    <linearGradient id="shell-{uid}" x1=".25" y1="0" x2=".65" y2="1">
      <stop stop-color="#241e16" /><stop offset=".6" stop-color="#100f0d" /><stop offset="1" stop-color="#080809" />
    </linearGradient>
    <linearGradient id="gold-{uid}" x1=".14" y1=".04" x2=".86" y2=".98">
      <stop stop-color="#ffe2a0" /><stop offset=".44" stop-color="#efa83f" /><stop
        offset=".82"
        stop-color="#d38828"
      /><stop offset="1" stop-color="#a6661d" />
    </linearGradient>
    <path id="blade-{uid}" d="M512 396 706.6 283.7 A300 300 0 0 1 807 566.3 L612.5 454Z" />
  </defs>
  <path
    d="M512 0C821 0 1024 0 1024 512S821 1024 512 1024 0 1024 0 512 203 0 512 0Z"
    fill="url(#shell-{uid})"
    stroke="#ffffff"
    stroke-opacity=".13"
    stroke-width="10"
  />
  <g transform="translate(512 512) scale(1.113) translate(-512 -512)">
    <circle cx="512" cy="512" r="300" fill="url(#gold-{uid})" />
    <g fill="#fff4db">
      <use href="#blade-{uid}" opacity=".11" />
      <use href="#blade-{uid}" transform="rotate(120 512 512)" opacity=".16" />
      <use href="#blade-{uid}" transform="rotate(240 512 512)" opacity=".15" />
    </g>
    <path
      d="M612.5 454 807 566.3M612.5 570V794.7M512 628 317.4 740.3M411.5 570 217 457.7M411.5 454V229.3M512 396 706.6 283.7"
      stroke="#100e0a"
      stroke-linecap="round"
      stroke-width="27"
    />
    <path
      d="M512 396 612.5 454V570L512 628 411.5 570V454Z"
      fill="#100e0a"
      stroke="#100e0a"
      stroke-width="18"
      stroke-linejoin="round"
    />
  </g>
</svg>
