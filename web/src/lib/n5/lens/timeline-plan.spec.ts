import { ViewportProximity } from '#lib/managers/timeline-manager/internal/intersection-support.svelte.ts';
import { TimelineDay } from '#lib/managers/timeline-manager/timeline-day.svelte.ts';
import { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
import { TimelineMonth } from '#lib/managers/timeline-manager/timeline-month.svelte.ts';
import { ViewerAsset } from '#lib/managers/timeline-manager/viewer-asset.svelte.ts';
import { factory } from '#test/unit/factories.ts';
import { AssetOrderBy } from '@immich/sdk';
import { planTimeline, timelineNow } from './timeline-plan.ts';

describe('lens timeline transitions', () => {
  let manager: TimelineManager;
  let month: TimelineMonth;

  beforeEach(() => {
    manager = new TimelineManager();
    manager.topSectionHeight = 37;
    manager.isScrollingOnLoad = true;
    month = new TimelineMonth(manager, { year: 2026, month: 5 }, 0, true);
    manager.months = [month, new TimelineMonth(manager, { year: 2026, month: 4 }, 52, false)];
    month.timelineDays = [[1.5], [0.5], [1, 0.75, 1.25, 2, 0.5, 1.5, 1, 1]].map((ratios, i) => {
      const day = new TimelineDay(month, i, 25 - i, String(i), AssetOrderBy.TakenAt);
      day.viewerAssets = ratios.map((ratio) => new ViewerAsset(factory.timelineAsset({ ratio })));
      return day;
    });
  });

  afterEach(() => manager.destroy());

  it.each([390, 1240])('lands on the timeline’s actual photo rectangles at %i px', (width) => {
    const desktop = width > 767;
    manager.viewportWidth = width;
    manager.setLayoutOptions({ rowHeight: desktop ? 235 : 100 });
    for (const to of ['month', 'all'] as const) {
      const plan = planTimeline(manager, to, width + 0.3, desktop);
      const target = plan.timelineThen(15, 2000);
      manager.setLayoutOptions({
        monthGrid: to === 'month',
        headerHeight: to === 'month' ? 0 : desktop ? 48 : 32,
        squareGrid: !desktop,
        rowHeight: desktop ? 235 : 100,
      });
      const actual = timelineNow(manager, { scrollTop: 15 }, 2000);
      expect(target).toHaveLength(month.assetsCount);
      expect(target.map(({ asset }) => asset.id)).toEqual(actual.map(({ asset }) => asset.id));
      for (const [index, { a }] of actual.entries()) {
        const { b } = target[index];
        expect(b.x).toBeCloseTo(a.x);
        expect(b.y).toBeCloseTo(a.y);
        expect(b.w).toBeCloseTo(a.w);
        expect(b.h).toBeCloseTo(a.h);
      }
      for (const [index, m] of manager.months.entries()) {
        expect(plan.tops[index]).toBeCloseTo(m.top);
        expect(plan.heights[index]).toBeCloseTo(m.height);
      }
      expect(plan.total).toBeCloseTo(manager.totalViewerHeight);
      if (!desktop || to !== 'all') continue;
      expect(target[0].b.w).not.toBe(target[0].b.h);
      expect(target[0].b.y).toBe(37 + 48 - 15);
      const read = vi.spyOn(month.timelineDays[0], 'getAssets');
      const returning = planTimeline(manager, 'all', width, true);
      expect(returning.timelineThen(15, 2000)).toEqual(target);
      expect(read).not.toHaveBeenCalled();
      read.mockRestore();
    }
  });

  it('mounts the central month rows first and restores the full scroll buffer', () => {
    manager.viewportWidth = 1300;
    manager.viewportHeight = 800;
    const day = month.timelineDays[0];
    day.viewerAssets = Array.from({ length: 200 }, () => new ViewerAsset(factory.timelineAsset({ ratio: 1 })));
    manager.setLayoutOptions({ monthGrid: true, headerHeight: 0 });
    month.viewportProximity = ViewportProximity.InViewport;
    const complete = [...day.activeViewerAssets];
    expect(complete.length).toBeGreaterThan(50);
    manager.setAssetWindowFraction(0);
    expect(day.activeViewerAssets).toHaveLength(0);
    manager.setAssetWindowFraction(0.25);
    expect(day.activeViewerAssets.length).toBeGreaterThan(0);
    expect(day.activeViewerAssets.length).toBeLessThan(complete.length);
    const center = day.activeViewerAssets;
    manager.setAssetWindowFraction(0.25);
    expect(day.activeViewerAssets).toBe(center);
    manager.setAssetWindowFraction(1);
    expect(day.activeViewerAssets).toEqual(complete);
  });

  it('only carries rows around the viewport in a dense shoot', () => {
    manager.viewportWidth = 1300;
    const day = month.timelineDays[0];
    const photo = day.viewerAssets[0];
    day.viewerAssets = Array.from({ length: 100_000 }, () => photo);
    const plan = planTimeline(manager, 'month', 1300, true);
    const middle = plan.runOf(0).rect(0, 0, 50_000);
    const visible = plan.timelineThen(plan.tops[0] + middle.y, 800);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(300);
    expect(visible.every(({ b }) => b.y + b.h >= -1200 && b.y <= 2000)).toBe(true);
  });
});
