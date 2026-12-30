import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

// n5: one frame of a video as a JPEG, by its number among the decoded frames (rotation applied). A DJI Pocket live clip
// starts with two frames that cannot be decoded on their own; the camera counts from the first one that can: checked
// against the camera's own cover image for six clips, the decoded frame with the marked number is the one (PSNR 31–41,
// the frames next to it lower).
@Injectable()
export class N5LiveFrameRepository {
  extract(input: string, index: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const ffmpeg = spawn(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          input,
          '-vf',
          String.raw`select=eq(n\,${index})`,
          '-frames:v',
          '1',
          '-qmin',
          '1',
          '-q:v',
          '1',
          '-f',
          'image2pipe',
          '-c:v',
          'mjpeg',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );
      const chunks: Buffer[] = [];
      let errors = '';
      ffmpeg.stdout.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });
      ffmpeg.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
      ffmpeg.on('error', reject);
      ffmpeg.on('close', (code) => {
        const image = Buffer.concat(chunks);
        if (code === 0 && image.length > 0) {
          resolve(image);
        } else {
          reject(new Error(`ffmpeg could not take frame ${index} of ${input} (${code}): ${errors.trim()}`));
        }
      });
    });
  }
}
