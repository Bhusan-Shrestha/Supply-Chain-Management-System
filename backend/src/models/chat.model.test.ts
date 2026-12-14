import { describe, it, expect, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const insertOne = vi.hoisted(() => vi.fn());
vi.mock('../db/postgres.js', () => ({ pool: { query } }));
vi.mock('../db/mongo.js', () => ({ getMongo: () => ({ collection: () => ({ insertOne }) }) }));

const { chatModel } = await import('./chat.model.js');

describe('chatModel.send', () => {
  it('stores nothing when PostgreSQL says the person cannot receive messages', async () => {
    query.mockResolvedValue({ rowCount: 0, rows: [] });
    expect(await chatModel.send('a', 'b', 'hi', null)).toBeNull();
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('stores the message in MongoDB and returns it without the recipient', async () => {
    query.mockResolvedValue({ rowCount: 1, rows: [{}] });
    const sent = await chatModel.send('a', 'b', 'hi', null);
    expect(insertOne).toHaveBeenCalledWith(expect.objectContaining({ senderId: 'a', recipientId: 'b', body: 'hi', readAt: null }));
    expect(sent).toMatchObject({ senderId: 'a', body: 'hi', productId: null });
    expect(sent).not.toHaveProperty('recipientId');
  });
});
