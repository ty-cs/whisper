/**
 * Vercel entry point.
 * Wires up the Hono app with Upstash Redis storage.
 */

import { type AppType, createApp } from '@whisper/core';
// biome-ignore lint/correctness/noUnusedImports: required for Vercel zero-config Hono detection
import { Hono } from 'hono';
import { createLimiter } from './rate-limit.js';
import { UpstashStorage } from './upstash-storage.js';

const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = process.env;

if (!UPSTASH_REDIS_REST_URL || !UPSTASH_REDIS_REST_TOKEN) {
    throw new Error(
        'Missing required environment variables: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN',
    );
}

const storage = new UpstashStorage(
    UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN,
);

const app: AppType = createApp(storage, {
    allowCreate: createLimiter(storage, UPSTASH_REDIS_REST_TOKEN),
});

app.get('/api/cron/redis', async (c) => {
    c.header('Cache-Control', 'no-store');
    const secret = process.env.CRON_SECRET;
    if (!secret || c.req.header('Authorization') !== `Bearer ${secret}`) {
        return c.body(null, 401);
    }

    // Exercise the same write and atomic burn paths as a real one-time link.
    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const ciphertext = btoa(crypto.randomUUID());
    await storage.save(
        {
            id,
            ciphertext,
            iv: btoa(crypto.randomUUID()),
            createdAt: now,
            expiresAt: now + 60,
            burnAfterReading: true,
            viewCount: 0,
            maxViews: 0,
            hasPassword: false,
        },
        60,
    );
    const record = await storage.consume(id);
    if (record?.ciphertext !== ciphertext || (await storage.get(id)) !== null) {
        return c.json({ status: 'failed' }, 503);
    }
    return c.json({ status: 'ok' });
});

export default app;
