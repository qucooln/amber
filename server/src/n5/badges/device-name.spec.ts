import { deviceName } from 'src/n5/badges/device-name.js';

describe(deviceName.name, () => {
  it.each([
    // Sony: ILCE-<number><letters>M<generation><A>
    ['SONY', 'ILCE-7RM4A', 'α7R IVA'],
    ['SONY', 'ILCE-7', 'α7'],
    ['SONY', 'ILCE-7M2', 'α7 II'],
    ['SONY', 'ILCE-7M4', 'α7 IV'],
    ['SONY', 'ILCE-7RM3', 'α7R III'],
    ['SONY', 'ILCE-7C', 'α7C'],
    ['SONY', 'ILCE-7CM2', 'α7C II'],
    ['SONY', 'ILCE-6400', 'α6400'],
    ['SONY', 'DSC-RX100M7', 'RX100 VII'],
    ['SONY', 'DSC-T70', 'DSC-T70'],
    // Apple
    ['Apple', 'iPhone 15 Pro Max', 'iPhone 15PM'],
    ['Apple', 'iPhone 14 Pro', 'iPhone 14P'],
    ['Apple', 'iPhone 14 Pro Max', 'iPhone 14PM'],
    ['Apple', 'iPhone 7 Plus', 'iPhone 7+'],
    ['Apple', 'iPhone 4S', 'iPhone 4S'],
    ['Apple', 'iPhone 17', 'iPhone 17'],
    ['Apple', 'iPad mini', 'iPad mini'],
    // videos: no make, the lens in the model
    [null, 'Apple iPhone 15 Pro Max 24mm', 'iPhone 15PM'],
    [null, 'Apple iPhone 15 Pro Max 前置', 'iPhone 15PM'],
    [null, 'iPhone 6', 'iPhone 6'],
    // model codes
    ['HUAWEI', 'VOG-AL10', 'P30 Pro'],
    ['HUAWEI', 'ANA-AN00', 'P40'],
    ['samsung', 'SM-G9550', 'Galaxy S8+'],
    ['DJI', 'PP-041', 'Pocket 4P'],
    ['NIKON CORPORATION', 'NIKON Z 6_2', 'Z 6II'],
    // the brand twice
    ['NIKON CORPORATION', 'NIKON D5200', 'D5200'],
    ['Canon', 'Canon EOS 5D Mark III', '5D Mark III'],
    ['Canon', 'Canon EOS-1D X', '1D X'],
    ['Canon', 'Canon PowerShot A3000 IS', 'PowerShot A3000 IS'],
    ['vivo', 'vivo X300 Pro', 'X300 Pro'],
    ['FUJIFILM', 'X-T50', 'X-T50'],
    ['OLYMPUS CORPORATION', 'TG-4', 'TG-4'],
    ['Apple', 'MacBookPro18,1', 'MacBook Pro'],
    // codes we are not sure about stay as they are
    ['HUAWEI', 'OCE-AN50', 'OCE-AN50'],
  ])('%s %s → %s', (make, model, name) => {
    expect(deviceName(make, model)).toBe(name);
  });

  it.each([
    ['no camera at all', null, null],
    ['an iOS screen recording', null, 'ReplayKitRecording'],
    ['only a brand', 'Apple', null],
    ['an empty model', 'SONY', '  '],
  ])('is nothing for %s', (_, make, model) => {
    expect(deviceName(make, model)).toBeNull();
  });
});
