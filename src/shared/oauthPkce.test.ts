import { describe, expect, it } from 'vitest';
import { randomToken } from './oauthPkce';

describe('randomToken', () => {
  it('produces distinct high-entropy base64url tokens', () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a.length).toBeGreaterThan(32);
  });
});
