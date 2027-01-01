import type { Cube } from './cube.ts';

// n5: draws video frames through a 3D LUT with WebGL2 (the preview video stays in log; only the screen changes)
export type LutRenderer = {
  setLut(cube: Cube): void;
  // frames left of `split` (0..1 of the width) are drawn as shot, the rest through the LUT
  draw(video: HTMLVideoElement, split: number, target?: { width: number; height: number }): void;
  destroy(): void;
};

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  uv = vec2((position.x + 1.0) / 2.0, (1.0 - position.y) / 2.0);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D frame;
uniform sampler3D lut;
uniform float size;
uniform float split;
in vec2 uv;
out vec4 color;
void main() {
  vec3 rgb = texture(frame, uv).rgb;
  if (uv.x >= split) {
    // sample texel centers: 0 -> 0.5 / size, 1 -> 1 - 0.5 / size
    rgb = texture(lut, rgb * ((size - 1.0) / size) + 0.5 / size).rgb;
  }
  color = vec4(rgb, 1.0);
}`;

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
  }
  return shader;
};

export const createLutRenderer = (
  canvas: HTMLCanvasElement,
  { failIfMajorPerformanceCaveat = false } = {},
): LutRenderer | null => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat });
  if (!gl) {
    return null;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return null;
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = (unit: number, target: number) => {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, handle);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    return handle;
  };
  const frameTexture = texture(0, gl.TEXTURE_2D);
  const lutTexture = texture(1, gl.TEXTURE_3D);
  gl.uniform1i(gl.getUniformLocation(program, 'frame'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'lut'), 1);
  const sizeLocation = gl.getUniformLocation(program, 'size');
  const splitLocation = gl.getUniformLocation(program, 'split');

  return {
    setLut(cube) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, lutTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const { size } = cube;
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, size, size, size, 0, gl.RGB, gl.FLOAT, cube.data);
      gl.uniform1f(sizeLocation, size);
    },
    draw(video, split, target) {
      if (video.readyState < 2 || !video.videoWidth) {
        return;
      }
      const width = target?.width ?? video.videoWidth;
      const height = target?.height ?? video.videoHeight;
      if (target ? canvas.width < width : canvas.width !== width) canvas.width = width;
      if (target ? canvas.height < height : canvas.height !== height) canvas.height = height;
      gl.viewport(0, canvas.height - height, width, height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frameTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.uniform1f(splitLocation, split);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
