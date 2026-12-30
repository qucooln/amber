![Amber](docs/amber/cover.svg)

<p align="center">
  <a href="docs/amber/README.zh-Hans.md">简体中文</a> ·
  <a href="docker/amber/README.md#en">Installation</a> ·
  <a href="#timeline-and-rings">Timeline and rings</a> ·
  <a href="#search-and-filters">Search and filters</a> ·
  <a href="#import-and-culling">Import and culling</a> ·
  <a href="#screensaver">Screensaver</a> ·
  <a href="#mobile-web">Mobile web</a>
</p>

**Amber** is a self-hosted photo and video library for desktop and mobile browsers. Store originals on your own NAS or server and run semantic search and face recognition locally.

Amber builds on [Immich](https://github.com/immich-app/immich) with a circular timeline, memory card imports, side-by-side photo comparisons and color-corrected previews of Log footage.

> **0.3.0 preview** supports [a fresh installation](docker/amber/README.md#en) with Docker Compose on Linux x86_64. Use sample media and a new directory. Keep existing Immich databases and photo libraries separate. Maps and machine learning are disabled by default. The kit excludes the model service image and weights.
>
> Amber maintainers integrate and test upstream changes. Administrators should follow Amber release notes for upgrades. Never replace the Amber image with an Immich image.

![Amber on desktop with albums on the left, a timeline below the photos and a breakdown of colors, cameras and locations on the right](docs/amber/media/en/day.jpg)

## Timeline and rings

On first use, turn on **Settings → Photos → New photos page**. Return to **Photos** to see all four views.

Switch directly between **Rings, Years, Months and Days**. The timeline at the bottom of the desktop view shows how many items you shot each month. Drag across it to filter the library to a date range.

In Rings, each circle represents one year, with the newest year on the outside. Align the months to compare photos taken at the same time of year across your library.

<p align="center">
  <img src="docs/amber/media/en/years.webp" width="720" alt="The year grid folds into rings. Moving along a ring previews each photo in the center.">
</p>

Hover to pause a ring and drag along it to preview photos. Click to open the year or hold `Shift` and click to open a photo directly.

## Search and filters

Press `⌘ K` or `Ctrl K` on desktop and type **Paris sunset last year**. Amber turns “last year” into a date range, matches Paris against places in your library and uses a vision model to find sunsets. Remove the location filter to see sunsets from the entire year.

![Search filters for camera, resolution, frame rate, color, duration and date above the photo grid](docs/amber/media/en/filters.jpg)

- Once you’ve named someone, search by **name, location and date** together.
- Filter video by **camera, resolution, frame rate, color profile and duration**. For example, find 4K clips shot at 60 fps on a specific camera.
- Save filters such as location, camera and star rating as **rule collections** under Lenses in the sidebar. New imports appear in the collection when they match.

Visual search requires machine learning and a completed index. The model determines which languages you can search in.

## Import and culling

Preview the files on a memory card before importing. Amber preselects new files and keeps uploading while you browse the library in the same tab.

Paired **Live Photos** have their own badge. You can play the motion clip and filter Live Photos separately from regular videos.

Select a group of photos on desktop and press `C` to start culling. Press `G` to compare up to four shots side by side.

![The culling view with a large preview, a filmstrip and keyboard shortcuts](docs/amber/media/en/cull.jpg)

| Action                       | Keys          |
| ---------------------------- | ------------- |
| Previous or next photo       | `←`, `→`      |
| Keep, reject or clear a flag | `P`, `X`, `U` |
| Rate or clear a rating       | `1`–`5`, `0`  |

Rejecting a photo only flags it. The original stays in your library. Add selected photos and videos to an album or export them to an **editing project**. On export, Amber copies the originals into the project folder and verifies each copy.

## Screensaver

Open the screensaver from Rings. Choose albums, dates, favorites or media types, or select individual photos and videos. Both layouts use the same selection.

![The Rings screensaver with nine years of photos from 2018 to 2026, a central preview and a mix of portrait and landscape images on either side](docs/amber/media/en/screensaver.jpg)

- **Rings** (`1`) displays the current photo in the center and highlights its thumbnail on the ring. Photos on either side pan and zoom independently.
- **Photo wall** (`2`) arranges portrait and landscape shots to fit the screen. Multiple videos can play side by side with audio muted.

For DJI D-Log and Apple Log footage, the screensaver applies your configured lookup table (LUT) or falls back to a built-in color transform. Playback leaves the original files unchanged.

## Mobile web

Drag the time ruler to jump to a date in your phone’s browser. Swipe left or right to move between photos, or swipe up to inspect the time, location, camera, lens and exposure settings.

<p align="center">
  <img src="docs/amber/media/en/phone.jpg" width="30%" alt="Photos grouped by date with a time ruler on the right">
  <img src="docs/amber/media/en/phone-view.jpg" width="30%" alt="A single photo in the mobile viewer">
  <img src="docs/amber/media/en/phone-info.jpg" width="30%" alt="Capture settings, location and file details">
</p>

---

Amber is an independently maintained fork of [Immich v4.0.0](https://github.com/immich-app/immich/tree/v4.0.0), licensed under [AGPL-3.0](LICENSE). Thanks to the Immich community for its work.

[Edit project folders](docs/amber/project-folders.md#en) · [Development setup](docs/docs/developer/setup.md#server-and-web-apps) · [Versioning (in Chinese)](docs/amber/development.md) · [Sample library and photo credits](docs/amber/media/credits.md)
