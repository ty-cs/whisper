import type { UpstashStorage } from './upstash-storage.js';

const WINDOW_SECONDS = 60;

/** The part of a Hono context that the limiter reads. */
interface HeaderSource {
    req: { header(name: string): string | undefined };
}

// Web requests reach this API through the web project's rewrite and may share
// one proxy address, so the limit has to leave room for several people at once.
export const MAX_CREATES_PER_WINDOW = 60;

/**
 * Limit how many secrets one address can create per minute.
 *
 * Whisper is anonymous, so the address itself is never stored: the counter key
 * is an HMAC of it, and Redis drops the counter after a minute.
 */
export function createLimiter(
    storage: Pick<UpstashStorage, 'count'>,
    secret: string,
): (c: HeaderSource) => Promise<boolean> {
    const encoder = new TextEncoder();
    const hmacKey = crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );

    return async (c) => {
        // Vercel sets this header itself; clients can't spoof it.
        const address = c.req.header('x-real-ip');
        if (!address) return true;

        const digest = await crypto.subtle.sign(
            'HMAC',
            await hmacKey,
            encoder.encode(address),
        );
        const id = Buffer.from(digest).toString('base64url');
        const count = await storage.count(`rate:${id}`, WINDOW_SECONDS);
        return count <= MAX_CREATES_PER_WINDOW;
    };
}
