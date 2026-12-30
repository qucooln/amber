/* eslint-disable tscompat/tscompat -- WebCodecs: used only once VideoDecoder is there (checked first); where it is
   not, the viewer keeps the preview */
import { decoderColour } from './colour.ts';
import { parseHeif, placement, type HeifImage } from './heif.ts';
import { codecString } from './hevc.ts';

// n5: a HEIC photo at full size on a canvas, in a browser with no HEIC decoder of its own: its tiles go to the
// system's HEVC decoder (WebCodecs; on Windows the graphics card's, which the platform has licensed) and are drawn
// where they lie, turned as the photo says.

// a decoded tile: a VideoFrame (or, in tests, an ImageBitmap); the drawing closes it
export type DecodedTile = CanvasImageSource & { close(): void };
export type TileDecoder = (
  image: HeifImage,
  colorSpace: VideoColorSpaceInit,
  onTile: (index: number, tile: DecodedTile) => void,
  signal?: AbortSignal,
) => Promise<void>;

// how long a photo may take before it is given up (a decoder that never answers): the preview stays
const TIMEOUT = 15_000;

export const webCodecsTiles: TileDecoder = async (image, colorSpace, onTile, signal) => {
  if (typeof VideoDecoder === 'undefined') {
    throw new Error('HEIC: no WebCodecs');
  }
  const base = {
    description: image.config,
    codedWidth: image.tileWidth,
    codedHeight: image.tileHeight,
    colorSpace,
    optimizeForLatency: true,
  };
  const codec = codecString(image.config);
  // Main Still Picture, what an iPhone writes, is Main with one picture: a decoder that lists only Main reads it
  let config: VideoDecoderConfig | undefined;
  for (const candidate of new Set([codec, codec.replace(/^hvc1\.3\.[\dA-F]+\./, 'hvc1.1.6.')])) {
    const support = await VideoDecoder.isConfigSupported({ ...base, codec: candidate });
    if (support.supported) {
      config = { ...base, codec: candidate };
      break;
    }
  }
  if (!config) {
    throw new Error(`HEIC: no decoder for ${codec}`);
  }

  let failure: unknown;
  const decoder = new VideoDecoder({
    output: (frame) => {
      if (signal?.aborted) {
        frame.close();
        return;
      }
      onTile(frame.timestamp, frame);
    },
    error: (error) => {
      failure = error;
    },
  });
  const stop = () => {
    if (decoder.state !== 'closed') {
      decoder.close();
    }
  };
  signal?.addEventListener('abort', stop, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    decoder.configure(config);
    // every tile a picture of its own; its index for a timestamp, which comes back with its frame
    for (const [index, data] of image.tiles.entries()) {
      decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: index, data }));
    }
    await Promise.race([
      decoder.flush(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('HEIC: the decoder took too long')), TIMEOUT);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    stop();
  }
  if (failure) {
    throw failure;
  }
  if (signal?.aborted) {
    throw new DOMException('HEIC: stopped', 'AbortError');
  }
};

// the photo drawn on the canvas (sized to it); its size
export const drawHeic = async (
  bytes: Uint8Array,
  canvas: HTMLCanvasElement | OffscreenCanvas,
  options: { decode?: TileDecoder; signal?: AbortSignal } = {},
) => {
  const image = parseHeif(bytes);
  const { width, height, matrix } = placement(image);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { colorSpace: 'display-p3', alpha: false }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) {
    throw new Error('HEIC: no 2D canvas');
  }
  context.setTransform(...matrix);
  const seen = new Set<number>();
  await (options.decode ?? webCodecsTiles)(
    image,
    decoderColour(image),
    (index, tile) => {
      try {
        const column = index % image.columns;
        const row = Math.floor(index / image.columns);
        context.drawImage(tile, column * image.tileWidth, row * image.tileHeight, image.tileWidth, image.tileHeight);
        seen.add(index);
      } finally {
        tile.close();
      }
    },
    options.signal,
  );
  if (seen.size !== image.tiles.length) {
    throw new Error(`HEIC: ${seen.size} of ${image.tiles.length} tiles decoded`);
  }
  return { width, height };
};
