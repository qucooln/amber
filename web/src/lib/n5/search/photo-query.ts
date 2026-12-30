// n5: the photos page's search, in place, on a phone. What is typed is read as it is typed
// into conditions, each a chip that can be taken away: when (a year, a month, «去年», «last month»...), where (a place
// the photos were taken: the library's own, GET /api/n5/library/vocab), who (a named person), the camera, the kind
// (videos, live photos, stills) and, what is left, what is in the photos (smart search). Words that say nothing («的»,
// «照片», «photos of») are dropped.

export type DaySpan = { from: string; to: string };
export type PhotoKind = 'photo' | 'video' | 'live';

export type QueryChip =
  | { kind: 'when'; text: string; span: DaySpan }
  | { kind: 'place'; text: string; name: string }
  | { kind: 'person'; text: string; id: string; name: string }
  | { kind: 'camera'; text: string; labels: string[] }
  | { kind: 'type'; text: string; type: PhotoKind }
  | { kind: 'text'; text: string };
export type QueryChipKind = QueryChip['kind'];

export type QueryVocabulary = {
  places: string[];
  people: { id: string; name: string }[];
  // the camera labels of the photos page's filter
  cameras: string[];
};

export type QueryConditions = {
  when?: DaySpan[];
  places?: string[];
  people?: string[];
  types?: PhotoKind[];
  text?: string;
  cameras?: string[];
};

const pad = (value: number) => String(value).padStart(2, '0');
const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const lastDay = (year: number, month: number) => new Date(year, month, 0).getDate();
const monthSpan = (year: number, month: number): DaySpan => ({
  from: `${year}-${pad(month)}-01`,
  to: `${year}-${pad(month)}-${pad(lastDay(year, month))}`,
});
const yearSpan = (year: number): DaySpan => ({ from: `${year}-01-01`, to: `${year}-12-31` });
const daysBack = (now: Date, days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
// the latest such month not after this one
const recentMonth = (now: Date, month: number) =>
  monthSpan(month <= now.getMonth() + 1 ? now.getFullYear() : now.getFullYear() - 1, month);
const weekStart = (now: Date) => daysBack(now, (now.getDay() + 6) % 7);

const isWordChar = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);
const isAscii = (text: string) => /^[ -~]+$/.test(text);
// an ASCII word stands alone; Chinese has no spaces to stand in
const standsAlone = (input: string, start: number, end: number) =>
  !(isAscii(input[start]) && isWordChar(input[start - 1]) && isAscii(input[start - 1])) &&
  !(isAscii(input[end - 1]) && isWordChar(input[end]) && isAscii(input[end]));

const CHINESE_NUMBERS: Record<string, number> = {
  一: 1,
  两: 2,
  兩: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};
const countOf = (text: string) => (/^\d+$/.test(text) ? Number(text) : (CHINESE_NUMBERS[text] ?? 0));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

type Found = { length: number; chip: QueryChip };

// the spans of time, at the start of the rest of the input
const whenAt = (input: string, at: number, now: Date): Found | undefined => {
  const match = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const found = pattern.exec(input);
    return found && standsAlone(input, at, at + found[0].length) ? found : undefined;
  };
  const chip = (found: RegExpExecArray, span: DaySpan): Found => ({
    length: found[0].length,
    chip: { kind: 'when', text: found[0].trim(), span },
  });

  let found = match(/(\d{4})\s*[年./-]\s*(\d{1,2})(?:\s*月)?/uy);
  if (found) {
    const [year, month] = [Number(found[1]), Number(found[2])];
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12) {
      return chip(found, monthSpan(year, month));
    }
  }
  found = match(/(\d{4})(?:\s*年)?(?!\d)/uy);
  if (found) {
    const year = Number(found[1]);
    if (year >= 1900 && year <= 2100) {
      return chip(found, yearSpan(year));
    }
  }
  found = match(/(\d{1,2}|[一二三四五六七八九十]|十[一二])\s*月份?/uy);
  if (found) {
    const month = /^\d+$/.test(found[1])
      ? Number(found[1])
      : found[1].length === 2
        ? 10 + countOf(found[1][1])
        : countOf(found[1]);
    if (month >= 1 && month <= 12) {
      return chip(found, recentMonth(now, month));
    }
  }
  found = match(/最近\s*(\d+|[一两兩二三四五六七八九十])\s*(天|周|週|个月|個月)/uy);
  if (found) {
    const count = countOf(found[1]);
    if (count > 0) {
      const days = found[2] === '天' ? count : found[2] === '周' || found[2] === '週' ? count * 7 : count * 30;
      return chip(found, { from: dayOf(daysBack(now, days - 1)), to: dayOf(now) });
    }
  }
  found = match(
    /(today|yesterday|this week|last week|this month|last month|this year|last year|今天|昨天|前天|本[周週]|[这這][周週]|上[周週]|本月|[这這][个個]月|上[个個]月|上月|今年|去年|前年)/iuy,
  );
  if (found) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const spans: Record<string, () => DaySpan> = {
      today: () => ({ from: dayOf(now), to: dayOf(now) }),
      yesterday: () => ({ from: dayOf(daysBack(now, 1)), to: dayOf(daysBack(now, 1)) }),
      前天: () => ({ from: dayOf(daysBack(now, 2)), to: dayOf(daysBack(now, 2)) }),
      'this week': () => ({ from: dayOf(weekStart(now)), to: dayOf(now) }),
      'last week': () => {
        const start = weekStart(now);
        return { from: dayOf(daysBack(start, 7)), to: dayOf(daysBack(start, 1)) };
      },
      'this month': () => monthSpan(year, month),
      'last month': () => (month === 1 ? monthSpan(year - 1, 12) : monthSpan(year, month - 1)),
      'this year': () => yearSpan(year),
      'last year': () => yearSpan(year - 1),
      前年: () => yearSpan(year - 2),
    };
    const alias: Record<string, string> = {
      今天: 'today',
      昨天: 'yesterday',
      本周: 'this week',
      这周: 'this week',
      上周: 'last week',
      本月: 'this month',
      这个月: 'this month',
      上个月: 'last month',
      上月: 'last month',
      今年: 'this year',
      去年: 'last year',
    };
    const word = found[1].toLowerCase().replace('這', '这').replace('週', '周').replace('個', '个');
    return chip(found, spans[alias[word] ?? word]());
  }
  found = match(
    /(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\.?(?:\s+(\d{4}))?/iuy,
  );
  if (found) {
    const month = MONTHS.indexOf(found[1].slice(0, 3).toLowerCase()) + 1;
    const year = found[2] ? Number(found[2]) : undefined;
    return chip(found, year ? monthSpan(year, month) : recentMonth(now, month));
  }
};

const KINDS: [string, PhotoKind][] = [
  ['原況照片', 'live'],
  ['原況', 'live'],
  ['實況照片', 'live'],
  ['實況', 'live'],
  ['实况照片', 'live'],
  ['实况', 'live'],
  ['live photos', 'live'],
  ['live photo', 'live'],
  ['靜態照片', 'photo'],
  ['靜態', 'photo'],
  ['静态照片', 'photo'],
  ['静态', 'photo'],
  ['stills', 'photo'],
  ['視頻', 'video'],
  ['錄影', 'video'],
  ['錄像', 'video'],
  ['视频', 'video'],
  ['录像', 'video'],
  ['影片', 'video'],
  ['videos', 'video'],
  ['video', 'video'],
  ['movies', 'video'],
  ['clips', 'video'],
];

// a place as the photos name it, and as it is written with its ending («合肥市»)
const PLACE_ENDING = /(特[别別]行政[区區]|自治[区區]|自治州|地[区區]|市|省|区|區|县|縣)/uy;

type Candidate = { word: string; make: (text: string) => QueryChip; place?: boolean };

const candidatesOf = (vocabulary: QueryVocabulary) => {
  const candidates: Candidate[] = [];
  const long = (word: string) => (isAscii(word) ? word.length >= 3 : word.length >= 2);
  for (const { id, name } of vocabulary.people) {
    if (long(name)) {
      candidates.push({ word: name, make: (text) => ({ kind: 'person', text, id, name }) });
    }
  }
  const families = new Map<string, string[]>();
  for (const label of vocabulary.cameras) {
    if (label === 'unknown' || !long(label)) {
      continue;
    }
    candidates.push({ word: label, make: (text) => ({ kind: 'camera', text, labels: [label] }) });
    // «iPhone»: every iPhone
    const first = label.split(/\s+/, 1)[0];
    if (first !== label && isAscii(first) && first.length >= 3) {
      families.set(first.toLowerCase(), [...(families.get(first.toLowerCase()) ?? []), label]);
    }
  }
  for (const [first, labels] of families) {
    if (candidates.some(({ word }) => word.toLowerCase() === first)) {
      continue;
    }
    candidates.push({ word: first, make: (text) => ({ kind: 'camera', text, labels }) });
  }
  for (const name of vocabulary.places) {
    if (long(name)) {
      candidates.push({ word: name, make: (text) => ({ kind: 'place', text, name }), place: true });
    }
  }
  for (const [word, type] of KINDS) {
    candidates.push({ word, make: (text) => ({ kind: 'type', text, type }) });
  }
  // the longest first; on a tie the person, then the camera, then the place (as pushed)
  return candidates
    .map((candidate, order) => ({ ...candidate, lower: candidate.word.toLowerCase(), order }))
    .sort((a, b) => b.word.length - a.word.length || a.order - b.order);
};

const wordAt = (input: string, lower: string, at: number, candidates: ReturnType<typeof candidatesOf>) => {
  for (const candidate of candidates) {
    if (!lower.startsWith(candidate.lower, at)) {
      continue;
    }
    let end = at + candidate.word.length;
    if (!standsAlone(input, at, end)) {
      continue;
    }
    if (candidate.place) {
      PLACE_ENDING.lastIndex = end;
      const ending = PLACE_ENDING.exec(input);
      end += ending ? ending[0].length : 0;
    }
    return { length: end - at, chip: candidate.make(input.slice(at, end)) };
  }
};

const CHINESE_FILLER = [
  '的时候',
  '的時候',
  '拍摄的',
  '拍攝的',
  '拍的',
  '拍摄',
  '拍攝',
  '照片',
  '相片',
  '图片',
  '圖片',
  '所有',
  '全部',
  '一些',
  '里面',
  '裡面',
  '时候',
  '時候',
  '关于',
  '關於',
  '的',
  '了',
  '在',
  '和',
  '与',
  '與',
  '跟',
  '及',
  '里',
  '裡',
  '时',
  '時',
];
const ENGLISH_FILLER = new Set([
  'the',
  'a',
  'an',
  'of',
  'in',
  'at',
  'on',
  'from',
  'with',
  'and',
  'my',
  'me',
  'all',
  'some',
  'by',
  'taken',
  'shot',
  'photo',
  'photos',
  'picture',
  'pictures',
  'pic',
  'pics',
]);

// what is left of a stretch the conditions did not take, without the words that say nothing
const meaningOf = (stretch: string) => {
  const words = stretch.split(/\s+/).filter((word) => word && !ENGLISH_FILLER.has(word.toLowerCase()));
  return words
    .map((word) => {
      let rest = word;
      let changed = true;
      while (changed && rest) {
        changed = false;
        for (const filler of CHINESE_FILLER) {
          if (rest.startsWith(filler)) {
            rest = rest.slice(filler.length);
            changed = true;
          }
          if (!rest.endsWith(filler)) {
            continue;
          }
          rest = rest.slice(0, -filler.length);
          changed = true;
        }
      }
      return rest;
    })
    .filter(Boolean)
    .join(' ');
};

export const parseQuery = (input: string, vocabulary: QueryVocabulary, now = new Date()): QueryChip[] => {
  const text = input.replaceAll(/[，,、;；。]/g, ' ');
  const lower = text.toLowerCase();
  const candidates = candidatesOf(vocabulary);
  const chips: QueryChip[] = [];
  const stretches: string[] = [];
  let stretch = '';
  let at = 0;
  while (at < text.length) {
    const found = whenAt(text, at, now) ?? wordAt(text, lower, at, candidates);
    if (!found) {
      stretch += text[at];
      at += 1;
      continue;
    }
    stretches.push(stretch);
    stretch = '';
    chips.push(found.chip);
    at += found.length;
  }
  stretches.push(stretch);
  const meaning = stretches
    .map((part) => meaningOf(part))
    .filter(Boolean)
    .join(' ');
  if (meaning) {
    chips.push({ kind: 'text', text: meaning });
  }
  return chips;
};

const unique = <T>(values: T[]) => (values.length > 0 ? [...new Set(values)] : undefined);

// several of a kind: any of the spans, places, kinds or cameras; all of the people
export const conditionsOf = (chips: QueryChip[]): QueryConditions => {
  const of = <K extends QueryChipKind>(kind: K) =>
    chips.filter((chip): chip is Extract<QueryChip, { kind: K }> => chip.kind === kind);
  const spans = of('when').map(({ span }) => span);
  return {
    when: spans.length > 0 ? spans : undefined,
    places: unique(of('place').map(({ name }) => name)),
    people: unique(of('person').map(({ id }) => id)),
    types: unique(of('type').map(({ type }) => type)),
    text: of('text')[0]?.text,
    cameras: unique(of('camera').flatMap(({ labels }) => labels)),
  };
};

// the search without one of its chips (as it reads them: the words that said nothing go)
export const queryWithout = (chips: QueryChip[], gone: QueryChip) =>
  chips
    .filter((chip) => chip !== gone)
    .map((chip) => chip.text)
    .join(' ');
