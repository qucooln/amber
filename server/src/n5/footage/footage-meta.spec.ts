import { ColorTransfer } from 'src/enum.js';
import { cameraModelOf, footageColorOf, topFolderOf } from 'src/n5/footage/footage-meta.js';

describe('footageColorOf', () => {
  it.each([
    ['DJI D-Log', { profile: 'dji-dlog', colorTransfer: ColorTransfer.Bt709 }, 'dlog'],
    ['DJI D-Log M', { profile: 'dji-dlogm', colorTransfer: ColorTransfer.Bt709 }, 'dlogm'],
    ['DJI D-Log2', { profile: 'dji-dlog2', colorTransfer: ColorTransfer.Bt709 }, 'dlog2'],
    ['Apple Log', { profile: 'apple-log', colorTransfer: ColorTransfer.Unknown }, 'apple-log'],
    // iPhone HDR: Dolby Vision 8.4 on an HLG base layer
    ['iPhone HDR (Dolby Vision 8.4)', { colorTransfer: ColorTransfer.AribStdB67, dvProfile: 8 }, 'hlg'],
    ['plain HLG', { colorTransfer: ColorTransfer.AribStdB67 }, 'hlg'],
    ['DJI HLG without a video stream row', { profile: 'hlg' }, 'hlg'],
    ['HDR10 (PQ)', { colorTransfer: ColorTransfer.Smpte2084 }, 'hdr10'],
    ['Dolby Vision 8.1 on a PQ base layer', { colorTransfer: ColorTransfer.Smpte2084, dvProfile: 8 }, 'hdr10'],
    [
      'Dolby Vision without a compatible base layer',
      { colorTransfer: ColorTransfer.Unknown, dvProfile: 5 },
      'dolby-vision',
    ],
    ['DJI Rec.709', { profile: 'rec709', colorTransfer: ColorTransfer.Bt709 }, 'sdr'],
    ['nothing known', {}, 'sdr'],
  ])('%s', (_, input, expected) => {
    expect(footageColorOf({ profile: null, colorTransfer: null, dvProfile: null, ...input })).toBe(expected);
  });
});

describe('cameraModelOf', () => {
  it.each([
    ['iPhone 15 Pro Max 24mm', 'iPhone 15 Pro Max'],
    ['iPhone 15 Pro Max 120mm', 'iPhone 15 Pro Max'],
    ['iPhone 15 Pro Max 前置', 'iPhone 15 Pro Max'],
    ['iPhone 15 Pro Max', 'iPhone 15 Pro Max'],
    ['Pocket 4P', 'Pocket 4P'],
    ['  ', null],
    [null, null],
  ])('%s -> %s', (camera, expected) => {
    expect(cameraModelOf(camera)).toBe(expected);
  });
});

describe('topFolderOf', () => {
  const folders = ['/footage/video', '/footage/drone'];

  it('is the first folder under the footage folder', () => {
    expect(topFolderOf('/footage/video/青岚&白屿_201510/source/pocket/DJI_0152_D.MP4', folders)).toBe(
      '青岚&白屿_201510',
    );
    expect(topFolderOf('/footage/drone/海边/DJI_0001.MP4', folders)).toBe('海边');
  });

  it('is empty for files right in the footage folder', () => {
    expect(topFolderOf('/footage/video/DJI_0001.MP4', folders)).toBe('');
  });

  it('does not mistake a folder that only starts with the same name', () => {
    expect(topFolderOf('/footage/video2/a/b.MP4', folders)).toBe('');
  });
});
