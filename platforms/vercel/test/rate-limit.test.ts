import { expect, test } from 'bun:test';
import { createLimiter, MAX_CREATES_PER_WINDOW } from '../src/rate-limit';

function setup() {
    const counts = new Map<string, number>();
    const allow = createLimiter(
        {
            count: async (key) => {
                counts.set(key, (counts.get(key) ?? 0) + 1);
                return counts.get(key) as number;
            },
        },
        'test-secret',
    );
    const from = (ip: string) =>
        allow({
            req: { header: (n) => (n === 'x-real-ip' ? ip : undefined) },
        });
    return { counts, from };
}

test('blocks an address over the limit without affecting others', async () => {
    const { from } = setup();
    for (let i = 0; i < MAX_CREATES_PER_WINDOW; i++) {
        expect(await from('203.0.113.7')).toBe(true);
    }
    expect(await from('203.0.113.7')).toBe(false);
    expect(await from('203.0.113.8')).toBe(true);
});

test('never stores the address itself', async () => {
    const { counts, from } = setup();
    await from('203.0.113.7');
    expect([...counts.keys()].join()).not.toContain('203.0.113.7');
});
