import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { SystemMetadataKey } from 'src/enum.js';
import { cameraLabel } from 'src/n5/library/camera-label.js';
import { CameraCombo, N5LibraryFilterRepository } from 'src/n5/library/library-filter.repository.js';
import { UNKNOWN_CAMERA } from 'src/n5/library/library-filter.service.js';
import { LibraryLenses, QUARTERS, lensesOf } from 'src/n5/library/library-lenses.js';
import {
  LIBRARY_SET_FIELDS,
  LibraryRules,
  LibrarySetConditions,
  LibrarySetKeySchema,
  LibrarySetResponseDto,
  LibraryVocabularyDto,
} from 'src/n5/library/library-set.dto.js';
import { N5LibrarySetRepository, SetQuery } from 'src/n5/library/library-set.repository.js';
import { LibrarySummary, summarize } from 'src/n5/library/library-summary.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MachineLearningRepository } from 'src/repositories/machine-learning.repository.js';
import { SystemMetadataRepository } from 'src/repositories/system-metadata.repository.js';
import { getConfig } from 'src/utils/config.js';
import { isSmartSearchEnabled } from 'src/utils/misc.js';

// n5: a filtered or searched photos page is a little library of its own: its photos and videos are worked out
// here once, kept under a key (the same conditions, the same key: worked out again when the server has forgotten
// them), and the timeline, the year and the rings of the page show only them (src/n5/timeline, src/n5/lens).

// how near a photo's embedding must be to the words' to count as showing them (cosine distance), and how much nearer
// than to plain words («照片»: the dark, blank and empty pictures are near any words, nearer still to those), and how
// many nearest ones are looked at. Set on the library's own photos (multilingual CLIP): the photos showing the
// words are 0.12–0.26 nearer to them than to «照片», the empty ones 0.03 nearer at most (and «航拍», which the model
// does not know, found only those)
export const CONTENT_MAX_DISTANCE = 0.75;
export const CONTENT_MARGIN = 0.06;
export const CONTENT_LIMIT = 3000;
const PLAIN_WORDS = (language?: string) => (language?.toLowerCase().startsWith('zh') ? '照片' : 'a photo');
const KEEP_MS = 6 * 60 * 60 * 1000;
const KEEP_SETS = 50;

// «合肥市» «安徽省» «蜀山区»: as the photos' places are named, the search reads them without the ending
export const placeStem = (place: string) => {
  const trimmed = place.trim();
  const stem = trimmed.replace(/(特别行政区|自治区|自治州|地区|市|省|区|县)$/u, '');
  return stem.length > 0 ? stem : trimmed;
};

const sorted = (values?: string[]) => (values && values.length > 0 ? [...new Set(values)].sort() : undefined);
// the cameras and the photos found by the page: none of them is a condition too (nothing matches it)
const listed = (values?: string[]) => (values ? [...new Set(values)].sort() : undefined);

// the conditions as one value: the same conditions, however sent, are the same set
export const canonical = (conditions: LibrarySetConditions): LibrarySetConditions => ({
  cameras: listed(conditions.cameras),
  months: sorted(conditions.months),
  ids: listed(conditions.ids),
  when:
    conditions.when && conditions.when.length > 0
      ? [...conditions.when].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
      : undefined,
  places: sorted(conditions.places?.map((place) => placeStem(place))),
  people: sorted(conditions.people),
  albums: sorted(conditions.albums),
  marks: sorted(conditions.marks) as LibrarySetConditions['marks'],
  types: sorted(conditions.types) as LibrarySetConditions['types'],
  text: conditions.text?.trim() || undefined,
  language: conditions.text ? conditions.language : undefined,
});

export const keyOf = (ownerId: string, conditions: LibrarySetConditions) =>
  createHash('sha256')
    .update(`${ownerId}\n${JSON.stringify(canonical(conditions))}`)
    .digest('hex')
    .slice(0, 32);

@Injectable()
export class N5LibrarySetService {
  private sets = new Map<string, { ownerId: string; ids: string[]; at: number }>();
  private embeddings = new Map<string, string>();

  constructor(
    private repository: N5LibrarySetRepository,
    private filterRepository: N5LibraryFilterRepository,
    private machineLearningRepository: MachineLearningRepository,
    private configRepository: ConfigRepository,
    private systemMetadataRepository: SystemMetadataRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5LibrarySetService.name);
  }

  async create(auth: AuthDto, dto: LibrarySetConditions): Promise<LibrarySetResponseDto> {
    const ownerId = auth.user.id;
    const conditions = canonical(dto);
    const key = keyOf(ownerId, conditions);
    const rows = await this.find(ownerId, conditions);
    this.keep(
      key,
      ownerId,
      rows.map(({ id }) => id),
    );

    const relax: LibrarySetResponseDto['relax'] = [];
    if (rows.length === 0) {
      for (const field of LIBRARY_SET_FIELDS) {
        if (conditions[field] === undefined) {
          continue;
        }
        const without = await this.find(ownerId, { ...conditions, [field]: undefined });
        relax.push({ field, count: without.length });
      }
    }
    const videos = rows.filter((row) => row.video).length;
    const from = new Date().getFullYear() - QUARTERS / 4 + 1;
    const spark = Array.from({ length: QUARTERS }, () => 0);
    for (const { year, month } of rows) {
      const quarter = (year - from) * 4 + Math.floor((month - 1) / 3);
      if (quarter >= 0 && quarter < QUARTERS) {
        spark[quarter]++;
      }
    }
    return {
      key,
      count: rows.length,
      photos: rows.length - videos,
      videos,
      years: [...new Set(rows.map(({ year }) => year))].sort((a, b) => a - b),
      from,
      spark,
      relax,
    };
  }

  // the set's photos and videos, newest first (an unknown key: the client sends its conditions again)
  idsOf(auth: AuthDto, set: string): string[] {
    const key = LibrarySetKeySchema.parse({ set }).set;
    const kept = this.sets.get(key);
    if (!kept || kept.ownerId !== auth.user.id || Date.now() - kept.at > KEEP_MS) {
      this.sets.delete(key);
      throw new NotFoundException('Unknown or expired set');
    }
    // the one used last goes last (the oldest go first)
    this.sets.delete(key);
    this.sets.set(key, { ...kept, at: Date.now() });
    return kept.ids;
  }

  // the lenses of the computer's lens bar (library-lenses.ts): the last ten years, asked again after five minutes
  private lensCache = new Map<string, { at: number; value: LibraryLenses }>();
  async lenses(auth: AuthDto, now = new Date()): Promise<LibraryLenses> {
    const cached = this.lensCache.get(auth.user.id);
    if (cached && now.getTime() - cached.at < 5 * 60_000) {
      return cached.value;
    }
    const from = now.getFullYear() - QUARTERS / 4 + 1;
    const value = lensesOf(await this.repository.lenses(auth.user.id, from, await this.culled(auth.user.id)), from);
    this.lensCache.set(auth.user.id, { at: now.getTime(), value });
    return value;
  }

  // what a span of days holds, for the computer's inspector (library-summary.ts)
  // (filtered: of the photos page's set only)
  async summary(
    auth: AuthDto,
    { from, to, set }: { from?: string; to?: string; set?: string },
  ): Promise<LibrarySummary> {
    const span = from && to ? (from <= to ? { from, to } : { from: to, to: from }) : undefined;
    const ids = set ? this.idsOf(auth, set) : undefined;
    return summarize(await this.repository.summary(auth.user.id, span, ids));
  }

  // n5: the marks of culling (cull.service.ts keeps them): kept, rejected
  private async culled(ownerId: string): Promise<{ pick: string[]; reject: string[] }> {
    const flags =
      ((await this.systemMetadataRepository.get(`n5-cull:${ownerId}` as SystemMetadataKey)) as Record<
        string,
        'pick' | 'reject'
      > | null) ?? {};
    const pick: string[] = [];
    const reject: string[] = [];
    for (const [id, flag] of Object.entries(flags)) {
      (flag === 'pick' ? pick : reject).push(id);
    }
    return { pick, reject };
  }

  // n5: the searches kept, per account (system_metadata, as culling's marks)
  async rules(auth: AuthDto): Promise<LibraryRules> {
    const kept = (await this.systemMetadataRepository.get(
      `n5-rules:${auth.user.id}` as SystemMetadataKey,
    )) as LibraryRules | null;
    return { rules: kept?.rules ?? [] };
  }

  async setRules(auth: AuthDto, dto: LibraryRules): Promise<LibraryRules> {
    await this.systemMetadataRepository.set(`n5-rules:${auth.user.id}` as SystemMetadataKey, dto as never);
    // a lens bar asked again shows them
    return dto;
  }

  // how many photos each person is in: the computer's people page (person id → count)
  async peopleCounts(auth: AuthDto): Promise<Record<string, number>> {
    const rows = await this.repository.faceCounts(auth.user.id);
    return Object.fromEntries(rows.map(({ id, count }) => [id, count]));
  }

  // what the computer's utilities page counts
  utilities(auth: AuthDto): Promise<{ duplicates: number; largest: number; noPlace: number }> {
    return this.repository.utilities(auth.user.id);
  }

  async vocabulary(auth: AuthDto): Promise<LibraryVocabularyDto> {
    const [placeRows, people] = await Promise.all([
      this.repository.places(auth.user.id),
      this.repository.people(auth.user.id),
    ]);
    const counts = new Map<string, LibraryVocabularyDto['places'][number]>();
    const add = (name: string | null | undefined, kind: 'city' | 'state' | 'country', count: number) => {
      if (!name) {
        return;
      }
      const stem = placeStem(name);
      const entry = counts.get(`${kind}:${stem}`) ?? { name: stem, kind, count: 0 };
      entry.count += count;
      counts.set(`${kind}:${stem}`, entry);
    };
    for (const { city, state, country, count } of placeRows) {
      // «合肥市 蜀山区»: the city, and its district
      for (const part of (city ?? '').split(/\s+/)) {
        add(part, 'city', count);
      }
      add(state, 'state', count);
      add(country, 'country', count);
    }
    const places = counts
      .values()
      .toArray()
      .sort((a, b) => b.count - a.count)
      .slice(0, 1000);
    return { places, people };
  }

  private keep(key: string, ownerId: string, ids: string[]) {
    this.sets.delete(key);
    this.sets.set(key, { ownerId, ids, at: Date.now() });
    while (this.sets.size > KEEP_SETS) {
      const oldest = this.sets.keys().next().value!;
      this.sets.delete(oldest);
    }
  }

  private async find(ownerId: string, conditions: LibrarySetConditions) {
    const query = await this.queryOf(ownerId, conditions);
    return query ? this.repository.rows(ownerId, query) : [];
  }

  // null: nothing can match (no such camera; words, but no smart search to read them)
  private async queryOf(ownerId: string, conditions: LibrarySetConditions): Promise<SetQuery | null> {
    const query: SetQuery = {
      months: conditions.months,
      ids: conditions.ids,
      when: conditions.when,
      places: conditions.places,
      people: conditions.people,
      albums: conditions.albums,
      types: conditions.types,
    };
    if (conditions.marks) {
      query.marks = { keys: conditions.marks, ...(await this.culled(ownerId)) };
    }
    if (conditions.cameras) {
      const combos = new Map<string, CameraCombo>();
      for (const group of await this.filterRepository.groups(ownerId)) {
        if (!conditions.cameras.includes(cameraLabel(group, { short: false }) ?? UNKNOWN_CAMERA)) {
          continue;
        }
        const { type, make, model, camera, djiName } = group;
        const combo = { type, make, model, camera, djiName };
        combos.set(JSON.stringify(combo), combo);
      }
      if (combos.size === 0) {
        return null;
      }
      query.combos = combos.values().toArray();
    }
    if (conditions.text) {
      const [embedding, plain] = await Promise.all([
        this.embed(conditions.text, conditions.language),
        this.embed(PLAIN_WORDS(conditions.language), conditions.language),
      ]);
      if (!embedding || !plain) {
        return null;
      }
      query.content = {
        embedding,
        plain,
        maxDistance: CONTENT_MAX_DISTANCE,
        margin: CONTENT_MARGIN,
        limit: CONTENT_LIMIT,
      };
    }
    return query;
  }

  private async embed(text: string, language?: string): Promise<string | null> {
    const { machineLearning } = await getConfig(
      { configRepo: this.configRepository, metadataRepo: this.systemMetadataRepository, logger: this.logger },
      { withCache: true },
    );
    if (!isSmartSearchEnabled(machineLearning)) {
      return null;
    }
    const modelName = machineLearning.clip.modelName;
    const cacheKey = `${modelName}\n${language ?? ''}\n${text}`;
    const cached = this.embeddings.get(cacheKey);
    if (cached) {
      return cached;
    }
    try {
      const embedding = await this.machineLearningRepository.encodeText(text, { modelName, language });
      if (this.embeddings.size > 200) {
        this.embeddings.clear();
      }
      this.embeddings.set(cacheKey, embedding);
      return embedding;
    } catch (error) {
      this.logger.warn(`Smart search for the photos page failed: ${error}`);
      return null;
    }
  }
}
