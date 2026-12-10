import { describe, expect, it } from 'vitest';
import { parseAuthCallback, socialProviders } from '../../src/oauth';

const P = 'familycheckin://auth-callback';

describe('parseAuthCallback', () => {
  it.each([
    ['success in the query', `${P}?code=abc12345-def`, { kind: 'code', code: 'abc12345-def' }],
    ['success in the fragment', `${P}#code=abc12345xyz`, { kind: 'code', code: 'abc12345xyz' }],
    [
      'provider error',
      `${P}?error=server_error&error_description=Unable+to+exchange`,
      { kind: 'error', message: 'Unable to exchange' },
    ],
    ['user said no', `${P}?error=access_denied`, { kind: 'cancel' }],
    [
      'error in the fragment wins over nothing',
      `${P}#error=invalid_request`,
      { kind: 'error', message: 'invalid_request' },
    ],
    ['browser closed', null, { kind: 'cancel' }],
    ['another app’s link', 'evil://auth-callback?code=abc12345', { kind: 'cancel' }],
    ['no code at all', `${P}?state=1`, { kind: 'error', message: 'missing_code' }],
    [
      'code with odd characters',
      `${P}?code=%3Cscript%3E1234`,
      { kind: 'error', message: 'missing_code' },
    ],
  ])('%s', (_name, url, expected) => {
    expect(parseAuthCallback(url, P)).toEqual(expected);
  });
});

describe('socialProviders', () => {
  it('offers Apple first on iPhones that support it', () => {
    expect(socialProviders('ios', true)).toEqual(['apple', 'google']);
  });
  it('offers only Google where Apple is unavailable', () => {
    expect(socialProviders('ios', false)).toEqual(['google']);
    expect(socialProviders('android', true)).toEqual(['google']);
  });
});
