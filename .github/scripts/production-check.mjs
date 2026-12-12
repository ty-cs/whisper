import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { getRandomValues, subtle } from 'node:crypto';

const endpoint = 'https://whisper-core.vercel.app/api/secrets';
const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
]);
const iv = getRandomValues(Buffer.alloc(12));
const message = Buffer.from('Whisper production check');
const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv }, key, message);

async function request(url, expected, options = {}) {
    const response = await fetch(url, {
        ...options,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
    });
    assert.equal(
        response.status,
        expected,
        `${options.method ?? 'GET'} expected ${expected}, got ${response.status}`,
    );
    return response.json();
}

// The short TTL also cleans up if the runner stops before the first read.
const { id } = await request(endpoint, 201, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        ciphertext: Buffer.from(encrypted).toString('base64'),
        iv: iv.toString('base64'),
        expiresIn: '5m',
        burnAfterReading: true,
    }),
});
assert.match(id, /^[a-zA-Z0-9_-]{21}$/);
const url = `${endpoint}/${id}`;
const record = await request(url, 200);
const decrypted = await subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(record.iv, 'base64') },
    key,
    Buffer.from(record.ciphertext, 'base64'),
);
assert.deepEqual(Buffer.from(decrypted), message);
await request(url, 404);
console.log('Verified creation, decryption and one-time access.');
