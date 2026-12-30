import { Injectable } from '@nestjs/common';
import { ExifTool } from 'exiftool-vendored';
import { ColorTags } from 'src/n5/color/color-profile.js';

// n5: reads only the few tags that tell the color mode. Upstream reads videos with -ee, which walks the per-frame
// metadata of the whole file (minutes for a 1.6GB DJI clip on a busy disk); these tags sit in the file header.
@Injectable()
export class N5ColorTagRepository {
  private exiftool = new ExifTool({ maxProcs: 1, taskTimeoutMillis: 30_000 });

  async read(path: string): Promise<ColorTags> {
    const tags = await this.exiftool.readRaw<Record<string, unknown>>(path, [
      '-api',
      'largefilesupport=1',
      '-Keys:DjiCameraColorGammaSxS',
      '-Encoder',
      '-Model',
      '-Make',
    ]);
    const text = (key: string) => (typeof tags[key] === 'string' ? (tags[key] as string) : undefined);
    return {
      DjiCameraColorGammaSxS: text('DjiCameraColorGammaSxS'),
      Encoder: text('Encoder'),
      Model: text('Model'),
      Make: text('Make'),
    };
  }

  end() {
    return this.exiftool.end();
  }
}
