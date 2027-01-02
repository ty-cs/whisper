/**
 * Storage adapter interface — the abstraction that lets us swap
 * between Upstash Redis, Cloudflare KV, DynamoDB, SQLite, etc.
 */

// biome-ignore format: preserve vertical alignment for better readability
export interface SecretRecord {
    id: string;
    ciphertext: string;      // base64 AES-256-GCM ciphertext
    iv: string;              // base64 initialization vector
    expiresAt: number;       // unix timestamp (seconds)
    burnAfterReading: boolean;
    maxViews: number;        // 0 = unlimited
    viewCount: number;
    hasPassword: boolean;    // whether secret is password-protected
    createdAt: number;       // unix timestamp (seconds)
}

/**
 * Parse a human-readable duration string to seconds.
 */
export function parseDuration(duration: string): number {
    const match = duration.match(/^(\d+)(m|h|d)$/);
    if (!match) throw new Error(`Invalid duration: ${duration}`);

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
        case 'm':
            return value * 60;
        case 'h':
            return value * 3600;
        case 'd':
            return value * 86400;
        default:
            throw new Error(`Unknown unit: ${unit}`);
    }
}

const MIN_EXPIRY_SECONDS = parseDuration('5m');
const MAX_EXPIRY_SECONDS = parseDuration('30d');

/** True for a duration like "90m", "36h" or "3d", from 5 minutes to 30 days. */
export function isValidExpiry(expiry: string): boolean {
    if (!/^\d{1,5}[mhd]$/.test(expiry)) return false;
    const seconds = parseDuration(expiry);
    return seconds >= MIN_EXPIRY_SECONDS && seconds <= MAX_EXPIRY_SECONDS;
}

/**
 * The storage adapter interface.
 * Implement this for each platform (Upstash, KV, DynamoDB, SQLite).
 */
export interface StorageAdapter {
    /**
     * Save a secret with a TTL.
     * The adapter should auto-expire the record after ttlSeconds.
     */
    save(record: SecretRecord, ttlSeconds: number): Promise<void>;

    /**
     * Get a secret by ID. Returns null if not found or expired.
     */
    get(id: string): Promise<SecretRecord | null>;

    /**
     * Delete a secret by ID. Returns true if it existed.
     */
    delete(id: string): Promise<boolean>;

    /**
     * Atomically consume a secret: check expiry and view limits,
     * increment viewCount, and delete if burned. Returns the record
     * if accessible, null if not found, expired, or view-limited.
     *
     * Implementations must ensure this is atomic — no two concurrent
     * calls should both succeed for a burn-after-reading or maxViews secret.
     */
    consume(id: string): Promise<SecretRecord | null>;
}
