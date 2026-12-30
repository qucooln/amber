import { DateTime } from 'luxon';

// n5: a DJI clip's name holds the camera's clock when it started (DJI_20151107122253_0009_D.MP4) and the clip says a
// moment in UTC; upstream shows that moment as if it were the wall clock. Which of the two is the wall clock depends
// on how the camera was set:
// - name = moment + the zone (zone set): the name; the moment is right too
// - name = moment (clock set to the wall clock, zone left at UTC): the name, in the zone of the server
// - anything else (DJI_20151018210622 vs 08:14Z: the clock of the name was off): the moment, shown in
//   the zone of the server
// An offset is always written: without one upstream fills in the server's zone when it writes the sidecar.
const DJI_TIME = /^DJI_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_/;
const SLACK = 2;
// the offsets in use around the world, up to 12 hours (a camera 13 hours off is a camera set wrong)
const REAL_OFFSETS = new Set([
  ...Array.from({ length: 25 }, (_, index) => (index - 12) * 60),
  -570,
  -210,
  210,
  270,
  330,
  345,
  390,
  525,
  570,
  630,
]);

export const cameraTimeOf = (name: string) => {
  const match = DJI_TIME.exec(name);
  if (!match) {
    return;
  }
  const [, year, month, day, hour, minute, second] = match;
  const time = `${year}-${month}-${day}T${hour}:${minute}:${second}.000`;
  // a name that is not a real time (DJI_20151399...) is left alone
  return Number.isNaN(Date.parse(`${time}Z`)) || new Date(`${time}Z`).toISOString().slice(0, 23) !== time
    ? undefined
    : time;
};

const pad = (value: number) => String(value).padStart(2, '0');

// "2015-11-07T12:22:53.000+08:00"
export const withOffset = (time: string, minutes: number) => {
  const sign = minutes < 0 ? '-' : '+';
  return `${time}${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
};

const homeOffset = (time: string) => DateTime.fromISO(time, { zone: 'system' }).offset;

// the zone upstream keeps for an offset ("UTC+8", "UTC+5:30")
export const zoneOf = (minutes: number) => {
  if (minutes === 0) {
    return 'UTC';
  }
  const sign = minutes < 0 ? '-' : '+';
  const rest = Math.abs(minutes) % 60;
  return `UTC${sign}${Math.floor(Math.abs(minutes) / 60)}${rest ? `:${pad(rest)}` : ''}`;
};

export type CameraTime = { local: string; offset: number; dateTimeOriginal: string };

// the capture time of a DJI clip: its wall clock (local, as upstream's localDateTime) and what to write
export const cameraTime = (name: string, moment: Date | null): CameraTime | undefined => {
  const time = cameraTimeOf(name);
  if (!time) {
    return;
  }
  const home = homeOffset(time);
  const named = (offset: number) => ({ local: time, offset, dateTimeOriginal: withOffset(time, offset) });
  if (!moment) {
    return named(home);
  }
  const minutes = (Date.parse(`${time}Z`) - moment.getTime()) / 60_000;
  const real = [...REAL_OFFSETS].find((offset) => Math.abs(minutes - offset) <= SLACK);
  if (real === 0) {
    return named(home);
  }
  if (real !== undefined) {
    return named(real);
  }
  // the clock of the name was off: the moment, in the zone of the server
  const shown = DateTime.fromJSDate(moment, { zone: 'system' });
  const local = shown.toISO({ includeOffset: false })!;
  return { local, offset: shown.offset, dateTimeOriginal: withOffset(local, shown.offset) };
};
