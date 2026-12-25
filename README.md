# Whisper

Anonymous end-to-end encrypted secret sharing. Encryption happens client-side — the server never sees your plaintext.

The decryption key lives exclusively in the URL fragment (`#`), which browsers never transmit to servers.

## Features

- **True E2EE** — AES-256-GCM encryption in the browser or CLI before anything leaves your device
- **Burn after reading** — auto-delete after the first view
- **View limits** — cap how many times a secret can be read
- **Password protection** — optional second layer via PBKDF2 key derivation
- **Expiry** — 5 minutes to 30 days
- **Cross-platform** — secrets created by the CLI can be decrypted in the web UI and vice versa
- **Dual interface** — web UI and a full-featured CLI

## How it works

```
Client                              Server
──────────────────────────────────  ─────────────────────
generateKey() → key                 (no plaintext ever)
encrypt(secret, key) → ciphertext
POST /api/secrets { ciphertext } ──▶ store(id, ciphertext)
                                 ◀── { id }
shareURL = https://host/s/<id>#<key>
                                    ↑ fragment never sent
```

When a recipient opens the URL, the browser extracts the key from the fragment locally, fetches the ciphertext, and decrypts it — all without the server learning the key.

## Getting started

### Prerequisites

- [Bun](https://bun.sh) ≥ 1.0
- [Go](https://go.dev) ≥ 1.26 (for the CLI only)

### Run locally

```bash
bun install
bun run build    # bundle @whisper/crypto and @whisper/core
bun run dev      # API server on :4000, in-memory storage
API_URL=http://localhost:4000 bun run dev:web  # web UI on :3001 (separate terminal)
export WHISPER_BASE_URL=http://localhost:3001  # point the CLI at it
```

Open [http://localhost:3001](http://localhost:3001).

## CLI

### Installation

**Using `go install`** (requires Go ≥ 1.26):

```bash
go install github.com/ty-cs/whisper/cmd/whisper@latest
```

**Build from source:**

```bash
git clone https://github.com/ty-cs/whisper.git
cd whisper
go build ./cmd/whisper
```

### Usage

The CLI uses `https://whsp.vercel.app` unless you set `--server` or `WHISPER_BASE_URL`.

```bash
# Create a secret interactively (TUI)
whisper create

# Create from text or file
whisper create --text "my secret"
whisper create --file secret.txt
echo "my secret" | whisper create

# Retrieve a secret
whisper get "https://host/s/<id>#<key>"
whisper get --quiet "https://host/s/<id>#<key>" > file.pdf  # save a file secret

# Delete a secret
whisper delete "https://host/s/<id>#<key>"
```

## Deployment

### Vercel (recommended)

The `platforms/vercel` package deploys as a Vercel Edge Function backed by [Upstash Redis](https://upstash.com).

```bash
# Local dev — run from repo root (not platforms/vercel/)
vercel dev

# Deploy
cd platforms/vercel
vercel --prod
```

Required environment variables:

```
UPSTASH_REDIS_REST_URL=https://your-instance.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-token
```

## Security

- Encryption: AES-256-GCM, 256-bit key, 12-byte random IV
- Password KDF: PBKDF2-SHA256, 600,000 iterations; the 32-byte URL fragment key (`urlKey`) serves as the salt — never transmitted to the server
- Key encoding: Base58 (Bitcoin alphabet, no ambiguous characters)
- Max file size: 2.4 MB. Encoding adds 78%, and Vercel's default request body limit is 4.5 MB. CLI stdin is capped at 512 KB
- Rate limit (Vercel deployment): 60 new secrets per minute per address. Only a keyed hash of the address is kept, for one minute
- The server stores only ciphertext and IV — never the key or password salt

If you find a security vulnerability, please disclose it responsibly by opening a private security advisory on GitHub rather than a public issue.

## License

MIT
