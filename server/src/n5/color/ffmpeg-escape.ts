// n5: a value inside a filter graph is unescaped twice by ffmpeg: once as a filter option, once as part of the graph
export const escapeFilterValue = (value: string) =>
  value.replaceAll(/[\\':]/g, String.raw`\$&`).replaceAll(/[\\'[\],;]/g, String.raw`\$&`);
