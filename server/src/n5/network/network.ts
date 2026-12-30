import { BlockList, isIP } from 'node:net';

// n5: whether a request comes from inside the home network (the web shows originals there, on a computer). From a
// private address; or, over IPv6, from the /64 the server itself is in (every device at home has a public address
// there, and the prefix changes when the line's does, so the server's own address is the reference: the proxy passes
// the address the request came in to, X-N5-Local).
const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::1', 128],
  ['fe80::', 10],
  ['fc00::', 7],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv6');
}

// as written by a proxy or a socket: no brackets, no zone, IPv4 out of its IPv6 form
const normalize = (address = '') => {
  const plain = address
    .trim()
    .replaceAll(/^\[|\]$/g, '')
    .replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(plain);
  return mapped ? mapped[1] : plain;
};

export const isLanClient = (client: string | undefined, server: string | undefined) => {
  const address = normalize(client);
  const family = isIP(address);
  if (family === 0) {
    return false;
  }
  const type = family === 4 ? 'ipv4' : 'ipv6';
  if (PRIVATE.check(address, type)) {
    return true;
  }
  const own = normalize(server);
  if (type !== 'ipv6' || isIP(own) !== 6) {
    return false;
  }
  const home = new BlockList();
  home.addSubnet(own, 64, 'ipv6');
  return home.check(address, 'ipv6');
};

// the client: the last address the proxy added to X-Forwarded-For (the proxy in front, Caddy, replaces what an
// untrusted client sends), or else the connection's
export const clientAddress = (forwardedFor: string | string[] | undefined, remote: string | undefined) => {
  const list = (Array.isArray(forwardedFor) ? forwardedFor.join(',') : (forwardedFor ?? ''))
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return list.at(-1) ?? remote;
};
