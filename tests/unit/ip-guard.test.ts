import { describe, expect, it } from 'vitest';
import { isAllowedIp } from '@/lib/checker/ip-guard';

describe('Requirement 9.1: direcciones no permitidas', () => {
  it.each([
    '10.0.0.1',
    '10.255.255.255',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '127.0.0.1',
    '127.10.0.5',
    '169.254.169.254',
    '169.254.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    '64:ff9b::a00:1',
    'no-es-ip',
  ])('Req 9.1: bloquea %s', (ip) => {
    expect(isAllowedIp(ip)).toBe(false);
  });

  it.each(['8.8.8.8', '140.82.112.3', '172.32.0.1', '::ffff:8.8.8.8', '2606:4700:4700::1111'])('permite la IP pública %s', (ip) => {
    expect(isAllowedIp(ip)).toBe(true);
  });
});
