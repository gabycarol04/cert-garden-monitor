import net from 'node:net';

/**
 * Bloqueo de direcciones no públicas (Requirement 9.1): privadas, loopback, link-local
 * (incluye 169.254.169.254, metadatos de la nube), CGNAT, documentación, multicast y reservadas.
 */
const blocked = new net.BlockList();

const IPV4_RANGES: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const IPV6_RANGES: [string, number][] = [
  ['::', 128],
  ['::1', 128],
  // Las IPv4 escritas como IPv6 (::ffff:a.b.c.d) se convierten y se revisan con las reglas IPv4.
  ['64:ff9b::', 96], // NAT64
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
];

for (const [addr, prefix] of IPV4_RANGES) blocked.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of IPV6_RANGES) blocked.addSubnet(addr, prefix, 'ipv6');

const MAPPED_V4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const MAPPED_V4_HEX = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;

function unmapIpv4(ip: string): string | null {
  const dotted = MAPPED_V4.exec(ip);
  if (dotted) return dotted[1];
  const hex = MAPPED_V4_HEX.exec(ip);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
  }
  return null;
}

export function isAllowedIp(input: string): boolean {
  const ip = unmapIpv4(input) ?? input;
  const version = net.isIP(ip);
  if (version === 4) return !blocked.check(ip, 'ipv4');
  if (version === 6) return !blocked.check(ip, 'ipv6');
  return false;
}
