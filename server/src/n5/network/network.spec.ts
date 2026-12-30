import { clientAddress, isLanClient } from 'src/n5/network/network.js';

describe('isLanClient', () => {
  it.each([
    '192.168.0.10',
    '10.0.0.8',
    '172.16.4.1',
    '172.31.255.255',
    '127.0.0.1',
    '::1',
    '::ffff:192.168.0.24',
    'fe80::1c2d:3e4f:5a6b:7c8d',
    'fd12:3456::1',
  ])('counts %s as at home', (address) => {
    expect(isLanClient(address, undefined)).toBe(true);
  });

  it.each(['8.8.8.8', '172.32.0.1', '100.64.1.2', '2001:db8:99:1:5555:6666:7777:8888', '::ffff:1.2.3.4'])(
    'counts %s as away',
    (address) => {
      expect(isLanClient(address, undefined)).toBe(false);
    },
  );

  it('counts a public IPv6 address in the server’s own /64 as at home', () => {
    const server = '2001:db8:1:2:1111:2222:3333:4444';
    expect(isLanClient('2001:db8:1:2:aaaa:bbbb:cccc:dddd', server)).toBe(true);
    expect(isLanClient('2001:db8:1:3:aaaa:bbbb:cccc:dddd', server)).toBe(false);
    expect(isLanClient('2001:db8:77::2b', server)).toBe(false);
  });

  it('takes the server’s address as the proxy writes it (in brackets, with a zone)', () => {
    expect(isLanClient('2001:db8:1:2::5', '[2001:db8:1:2::1]')).toBe(true);
    expect(isLanClient('fe80::5', 'fe80::1%eth0')).toBe(true);
  });

  it('is away for what is not an address', () => {
    expect(isLanClient(undefined, undefined)).toBe(false);
    expect(isLanClient('', '2001:db8:1:2::1')).toBe(false);
    expect(isLanClient('photos.example.com', undefined)).toBe(false);
    expect(isLanClient('2001:db8:1:2::5', 'not-an-address')).toBe(false);
  });
});

describe('clientAddress', () => {
  it('is the last address the proxy put in X-Forwarded-For', () => {
    expect(clientAddress('2001:db8:99::1', '172.18.0.1')).toBe('2001:db8:99::1');
    expect(clientAddress('1.2.3.4, 192.168.0.10', '172.18.0.1')).toBe('192.168.0.10');
    expect(clientAddress(['5.6.7.8', '192.168.0.10'], '172.18.0.1')).toBe('192.168.0.10');
  });

  it('is the connection’s own address without a proxy', () => {
    expect(clientAddress(undefined, '::ffff:192.168.0.10')).toBe('::ffff:192.168.0.10');
    expect(clientAddress('', '192.168.0.10')).toBe('192.168.0.10');
  });
});
