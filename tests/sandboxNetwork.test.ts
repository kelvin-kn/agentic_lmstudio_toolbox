/**
 * Egress policy tests. Literal addresses only — no DNS, no sockets, hermetic.
 */

import { assertUrlAllowed, isBlockedAddress, EgressDeniedError } from '../src/sandbox/network';

describe('sandbox/network', () => {
  test('classifies private, loopback, link-local and multicast addresses as blocked', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254', // cloud metadata
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      'fe80::1',
      'fd00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(isBlockedAddress(ip)).toBe(true);
    }
  });

  test('classifies public addresses as allowed', () => {
    expect(isBlockedAddress('8.8.8.8')).toBe(false);
    expect(isBlockedAddress('1.1.1.1')).toBe(false);
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false);
  });

  test('rejects non-http schemes and URL credentials', async () => {
    await expect(assertUrlAllowed('file:///etc/passwd')).rejects.toBeInstanceOf(EgressDeniedError);
    await expect(assertUrlAllowed('ftp://example.com/x')).rejects.toBeInstanceOf(EgressDeniedError);
    await expect(assertUrlAllowed('https://user:pass@example.com/')).rejects.toBeInstanceOf(EgressDeniedError);
  });

  test('rejects loopback and metadata literals', async () => {
    await expect(assertUrlAllowed('http://127.0.0.1:1234/v1')).rejects.toBeInstanceOf(EgressDeniedError);
    await expect(assertUrlAllowed('http://[::1]:1234/v1')).rejects.toBeInstanceOf(EgressDeniedError);
    await expect(assertUrlAllowed('http://169.254.169.254/latest/meta-data')).rejects.toBeInstanceOf(EgressDeniedError);
  });

  test('allowLoopback is opt-in for the local secondary agent', async () => {
    const url = await assertUrlAllowed('http://127.0.0.1:1234/v1/models', { allowLoopback: true });
    expect(url.hostname).toBe('127.0.0.1');
  });

  test('rejects localhost-style names without an explicit loopback allowance', async () => {
    await expect(assertUrlAllowed('http://localhost:1234')).rejects.toBeInstanceOf(EgressDeniedError);
    await expect(assertUrlAllowed('http://printer.local')).rejects.toBeInstanceOf(EgressDeniedError);
  });
});
