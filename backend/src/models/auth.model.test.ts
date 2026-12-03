import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { authModel } from './auth.model.js';
import { pool } from '../db/postgres.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => {
  mockQuery.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('authModel.createSession', () => {
  it('inserts a session with an empty placeholder refresh_token_hash', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'session-123' }] });

    const sessionId = await authModel.createSession('user-1', false);

    expect(typeof sessionId).toBe('string');
    expect(sessionId.length).toBeGreaterThan(0);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO sessions'),
      [expect.any(String), 'user-1', '', expect.any(Date), false],
    );
  });

  it('inserts a session with remember_me=true', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'session-456' }] });

    const sessionId = await authModel.createSession('user-1', true);

    expect(typeof sessionId).toBe('string');
    expect(sessionId.length).toBeGreaterThan(0);
    const params = mockQuery.mock.calls[0][1];
    expect(params[0]).toEqual(expect.any(String));
    expect(params[4]).toBe(true);
  });
});

describe('authModel.updateSessionRefreshToken', () => {
  it('updates the session refresh_token_hash with sha256 of the token', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    const token = 'refresh-token-abc123';
    const expectedHash = createHash('sha256').update(token).digest('hex');

    await authModel.updateSessionRefreshToken('session-1', token);

    expect(mockQuery).toHaveBeenCalledWith(
      `UPDATE sessions SET refresh_token_hash = $1 WHERE id = $2`,
      [expectedHash, 'session-1'],
    );
  });
});

describe('authModel.revokeAllSessions', () => {
  it('revokes all active sessions for a user', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await authModel.revokeAllSessions('user-1');

    expect(mockQuery).toHaveBeenCalledWith(
      `UPDATE sessions SET revoked = true WHERE user_id = $1 AND revoked = false`,
      ['user-1'],
    );
  });
});

describe('authModel.revokeSessionByRefreshToken', () => {
  it('revokes only the session matching the supplied token hash', async () => {
    mockQuery.mockResolvedValueOnce(undefined);
    const token = 'refresh-token-to-revoke';

    await authModel.revokeSessionByRefreshToken(token);

    expect(mockQuery).toHaveBeenCalledWith(
      `UPDATE sessions SET revoked = true WHERE refresh_token_hash = $1 AND revoked = false`,
      [createHash('sha256').update(token).digest('hex')],
    );
  });
});

describe('authModel.setUserActive', () => {
  it('revokes the user sessions in the same statement when deactivating', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await authModel.setUserActive('user-1', false);

    expect(mockQuery.mock.calls[0][0]).toContain('UPDATE sessions SET revoked = true');
    expect(mockQuery.mock.calls[0][1]).toEqual([false, 'user-1']);
  });
});

describe('authModel login challenges', () => {
  it('cleans expired challenges and stores a short-lived hashed challenge', async () => {
    mockQuery.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);

    await authModel.createLoginChallenge('user-1', 'hashed-challenge', true);

    expect(mockQuery.mock.calls[0][0]).toContain('DELETE FROM auth_login_challenges WHERE expires_at <= NOW()');
    expect(mockQuery.mock.calls[1][0]).toContain("NOW() + interval '5 minutes'");
    expect(mockQuery.mock.calls[1][1]).toEqual(['hashed-challenge', 'user-1', true]);
  });

  it('consumes only a live challenge for an active account', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 'user-1', remember_me: true }] });

    const challenge = await authModel.consumeLoginChallenge('hashed-challenge');

    expect(challenge).toEqual({ userId: 'user-1', rememberMe: true });
    expect(mockQuery.mock.calls[0][0]).toContain('DELETE FROM auth_login_challenges');
    expect(mockQuery.mock.calls[0][0]).toContain('u.active = true');
    expect(mockQuery.mock.calls[0][0]).toContain('RETURNING c.user_id, c.remember_me');
  });
});

describe('authModel.findSession', () => {
  it('returns an active non-revoked session with camelized keys', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'session-1', user_id: 'user-1', refresh_token_hash: 'hash-1', revoked: false }],
    });

    const session = await authModel.findSession('session-1', 'user-1');

    expect(session).toMatchObject({ id: 'session-1', refreshTokenHash: 'hash-1' });
    expect(mockQuery).toHaveBeenCalledWith(
      `SELECT * FROM sessions
       WHERE id = $1 AND user_id = $2 AND revoked = false AND expires_at > NOW()`,
      ['session-1', 'user-1'],
    );
  });

  it('returns null for revoked sessions', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const session = await authModel.findSession('session-1', 'user-1');
    expect(session).toBeNull();
  });
});

describe('authModel.recordFailedAttempt', () => {
  it('increments failed_attempts and locks account after 5 failures', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await authModel.recordFailedAttempt('user-1');

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('UPDATE users');
    expect(sql).toContain('failed_attempts = failed_attempts + 1');
    expect(params[0]).toBe('user-1');
    // When failures reach 5, locked_until should be set to NOW() + 15 minutes
    expect(sql).toContain("CASE WHEN failed_attempts + 1 >= 5");
    expect(sql).toContain("interval '15 minutes'");
  });
});

describe('authModel.resetFailedAttempts', () => {
  it('resets failed_attempts to 0 and clears locked_until', async () => {
    mockQuery.mockResolvedValueOnce(undefined);

    await authModel.resetFailedAttempts('user-1');

    expect(mockQuery).toHaveBeenCalledWith(
      `UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`,
      ['user-1'],
    );
  });
});
