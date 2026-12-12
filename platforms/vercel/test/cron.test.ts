import { expect, spyOn, test } from 'bun:test';
import { UpstashStorage } from '../src/upstash-storage';

process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
const { default: app } = await import('../src/index');
const save = spyOn(UpstashStorage.prototype, 'save').mockResolvedValue(
    undefined,
);
const consume = spyOn(UpstashStorage.prototype, 'consume').mockImplementation(
    async () => save.mock.calls.at(-1)?.[0] ?? null,
);
const get = spyOn(UpstashStorage.prototype, 'get').mockResolvedValue(null);

function check(token: string) {
    return app.request('/api/cron/redis', {
        headers: { Authorization: `Bearer ${token}` },
    });
}

test('rejects missing configuration and incorrect credentials before accessing Redis', async () => {
    delete process.env.CRON_SECRET;
    expect((await check('undefined')).status).toBe(401);
    process.env.CRON_SECRET = 'test';
    expect((await check('wrong')).status).toBe(401);
    expect(save).not.toHaveBeenCalled();
});

test('requires a successful write, read and burn', async () => {
    process.env.CRON_SECRET = 'test';
    expect((await check('test')).status).toBe(200);
    const [record, ttl] = save.mock.calls[0];
    expect(ttl).toBe(60);
    expect(record.burnAfterReading).toBe(true);
    expect(consume).toHaveBeenCalledWith(record.id);
    expect(get).toHaveBeenCalledWith(record.id);
    consume.mockResolvedValueOnce(null);
    expect((await check('test')).status).toBe(503);
    get.mockResolvedValueOnce(record);
    expect((await check('test')).status).toBe(503);
});
