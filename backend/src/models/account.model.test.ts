import { describe, it, expect, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('../db/postgres.js', () => ({ pool: { connect: () => Promise.resolve({ query, release: vi.fn() }) } }));
vi.mock('../utils/crypto.js', () => ({ hashPassword: () => Promise.resolve('unusable') }));

const { closeAccount } = await import('./account.model.js');

/** `others` = another active member exists, `openOrders` = the organization has unfinished orders. */
function database({ others, openOrders }: { others: boolean; openOrders: boolean }) {
  query.mockReset().mockImplementation((sql: string) =>
    Promise.resolve({ rowCount: (sql.includes('FROM users WHERE') && others) || (sql.includes('FROM orders') && openOrders) ? 1 : 0 }),
  );
}
const ran = () => query.mock.calls.map(([sql]) => String(sql)).join('\n');

describe('closeAccount', () => {
  it('refuses the last member while orders are open, and changes nothing', async () => {
    database({ others: false, openOrders: true });
    await expect(closeAccount('u1', 'o1')).rejects.toMatchObject({ statusCode: 409, code: 'open_orders' });
    expect(ran()).toContain('ROLLBACK');
    expect(ran()).not.toMatch(/^(UPDATE|DELETE)/m);
  });

  it('removes personal details and keeps the organization while colleagues remain', async () => {
    database({ others: true, openOrders: true });
    await closeAccount('u1', 'o1');
    expect(ran()).toContain("name = 'Deleted user'");
    expect(ran()).toContain('DELETE FROM sessions');
    expect(ran()).not.toContain('UPDATE organizations');
    expect(ran()).not.toContain('DELETE FROM users');
  });
});
