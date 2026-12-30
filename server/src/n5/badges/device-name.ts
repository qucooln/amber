// n5: the short name of the camera or phone a photo was taken with, for the badge on its thumbnail
// ("SONY ILCE-7RM4A" -> "α7R IVA", "Apple iPhone 15 Pro Max" -> "iPhone 15PM", "HUAWEI VOG-AL10" -> "P30 Pro")

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

// model codes that say nothing to people; codes we are not sure about are left as they are
const CODES: Record<string, string> = {
  'VOG-AL00': 'P30 Pro',
  'VOG-AL10': 'P30 Pro',
  'VOG-L09': 'P30 Pro',
  'VOG-L29': 'P30 Pro',
  'ANA-AN00': 'P40',
  'ANA-NX9': 'P40',
  'SM-G9550': 'Galaxy S8+',
  'PP-041': 'Pocket 4P',
  'NIKON Z 6_2': 'Z 6II',
  'NIKON Z 7_2': 'Z 7II',
};

// Mac model identifiers: MacBookPro18,1 -> MacBook Pro
const MAC = /^(MacBook(?:Pro|Air)?|iMac(?:Pro)?|Macmini|MacPro)\d+,\d+$/;
const MAC_NAMES: Record<string, string> = {
  MacBook: 'MacBook',
  MacBookPro: 'MacBook Pro',
  MacBookAir: 'MacBook Air',
  iMac: 'iMac',
  iMacPro: 'iMac Pro',
  Macmini: 'Mac mini',
  MacPro: 'Mac Pro',
};

// what some apps write where the camera goes
const NOT_A_CAMERA = new Set(['ReplayKitRecording']);

// ILCE-7RM4A: alpha, the number, letters (R, C, S), the generation (M4) and an A for the revised model
const SONY_ALPHA = /^ILCE-(\d+)([A-LN-Z]*)(?:M(\d+))?(A?)$/;
// DSC-RX100M7: the RX line with its generation
const SONY_RX = /^DSC-(RX\d+[A-Z]*)M(\d+)$/;

const generation = (value: string | undefined) => (value ? ` ${ROMAN[Number(value)] ?? `M${value}`}` : '');

const sony = (model: string) => {
  const alpha = SONY_ALPHA.exec(model);
  if (alpha) {
    const [, number, letters, gen, revised] = alpha;
    return `α${number}${letters}${generation(gen)}${revised}`;
  }
  const rx = SONY_RX.exec(model);
  return rx ? `${rx[1]}${generation(rx[2])}` : model;
};

// iPhone 15 Pro Max -> iPhone 15PM, 14 Pro -> 14P, 7 Plus -> 7+
const apple = (model: string) =>
  model.startsWith('iPhone ')
    ? model
        .replace(/ Pro Max$/, 'PM')
        .replace(/ Pro$/, 'P')
        .replace(/ Plus$/, '+')
    : model;

// "NIKON D5200" made by "NIKON CORPORATION", "Canon EOS 5D Mark III", "vivo X300 Pro": the brand once is enough
const withoutBrand = (make: string | null, model: string) => {
  const brand = make?.trim().split(/\s+/, 1)[0];
  let name = model;
  if (brand && name.toLowerCase().startsWith(`${brand.toLowerCase()} `)) {
    name = name.slice(brand.length + 1).trim();
  }
  return name.replace(/^EOS[\s-]+/, '');
};

// short: phone names cut for the thumbnail badge (iPhone 15PM); the filter of the photos page writes them in full
export const deviceName = (
  make: string | null,
  model: string | null,
  { short = true }: { short?: boolean } = {},
): string | null => {
  // videos: "Apple iPhone 15 Pro Max 24mm", the lens at the end (the detail panel shows it)
  let name = model
    ?.replace(/\s+(\d+(\.\d+)?mm|前置|后置|front|back)$/i, '')
    .replace(/^Apple\s+/, '')
    .trim();
  if (!name || NOT_A_CAMERA.has(name)) {
    return null;
  }
  if (CODES[name]) {
    return CODES[name];
  }
  const mac = MAC.exec(name);
  if (mac) {
    return MAC_NAMES[mac[1]];
  }
  name = sony(name);
  if (short) {
    name = apple(name);
  }
  name = withoutBrand(make, name);
  return name || null;
};
