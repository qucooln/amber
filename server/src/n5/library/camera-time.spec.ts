import { cameraTime, cameraTimeOf, withOffset, zoneOf } from 'src/n5/library/camera-time.js';

describe('cameraTimeOf', () => {
  it('reads the wall clock in a DJI name', () => {
    expect(cameraTimeOf('DJI_20151107122253_0009_D.MP4')).toBe('2015-11-07T12:22:53.000');
    expect(cameraTimeOf('DJI_20151018080000_0030_D_LIVE.MP4')).toBe('2015-10-18T08:00:00.000');
  });

  it('leaves other names and impossible times alone', () => {
    expect(cameraTimeOf('IMG_9313.MOV')).toBeUndefined();
    expect(cameraTimeOf('Video_1_DJI_20151018080000_0030_D_video_original.mp4')).toBeUndefined();
    expect(cameraTimeOf('DJI_0001.MP4')).toBeUndefined();
    expect(cameraTimeOf('DJI_20151399250000_0001_D.MP4')).toBeUndefined();
  });
});

// the zone of the server, as the tests run
const home = (time: string) => -new Date(time).getTimezoneOffset();

describe('cameraTime', () => {
  it('takes the name when the camera had its zone set (name = moment + zone)', () => {
    expect(cameraTime('DJI_20151107122253_0009_D.MP4', new Date('2015-11-07T04:22:53.000Z'))).toEqual({
      local: '2015-11-07T12:22:53.000',
      offset: 480,
      dateTimeOriginal: '2015-11-07T12:22:53.000+08:00',
    });
    // abroad, set to a zone 5 hours ahead of UTC
    expect(cameraTime('DJI_20151107122253_0009_D.MP4', new Date('2015-11-07T07:22:53.000Z'))?.offset).toBe(300);
  });

  it('takes the name in the zone of the server when the clock was the wall clock and the zone UTC', () => {
    const offset = home('2015-10-17T11:20:28');
    expect(cameraTime('DJI_20151017112028_0152_D.MP4', new Date('2015-10-17T11:20:28.000Z'))).toEqual({
      local: '2015-10-17T11:20:28.000',
      offset,
      dateTimeOriginal: withOffset('2015-10-17T11:20:28.000', offset),
    });
  });

  it('takes the moment, in the zone of the server, when the clock of the name was off', () => {
    // DJI_20151018210622: the clip says 08:14Z, not 21:29
    const moment = new Date('2015-10-18T08:26:16.000Z');
    const offset = -moment.getTimezoneOffset();
    const local = new Date(moment.getTime() + offset * 60_000).toISOString().slice(0, 23);
    expect(cameraTime('DJI_20151018210622_0318_D.MP4', moment)).toEqual({
      local,
      offset,
      dateTimeOriginal: withOffset(local, offset),
    });
  });

  it('takes the name in the zone of the server when the clip says no moment, and leaves other names alone', () => {
    expect(cameraTime('DJI_20151107122253_0009_D.MP4', null)?.local).toBe('2015-11-07T12:22:53.000');
    expect(cameraTime('IMG_9313.MOV', new Date())).toBeUndefined();
  });
});

describe('zoneOf', () => {
  it('names an offset the way upstream keeps it', () => {
    expect([zoneOf(480), zoneOf(330), zoneOf(-210), zoneOf(0)]).toEqual(['UTC+8', 'UTC+5:30', 'UTC-3:30', 'UTC']);
  });
});

describe('withOffset', () => {
  it('writes the offset after the time', () => {
    expect(withOffset('2015-11-07T12:22:53.000', 480)).toBe('2015-11-07T12:22:53.000+08:00');
    expect(withOffset('2015-11-07T12:22:53.000', 330)).toBe('2015-11-07T12:22:53.000+05:30');
    expect(withOffset('2015-11-07T12:22:53.000', -210)).toBe('2015-11-07T12:22:53.000-03:30');
    expect(withOffset('2015-11-07T12:22:53.000', 0)).toBe('2015-11-07T12:22:53.000+00:00');
  });
});
