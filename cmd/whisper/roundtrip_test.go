package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
)

// captureStdout runs fn with stdout redirected to a file and returns the output.
func captureStdout(t *testing.T, fn func() error) string {
	t.Helper()
	f, err := os.CreateTemp(t.TempDir(), "stdout")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	original := os.Stdout
	os.Stdout = f
	defer func() { os.Stdout = original }()
	if err := fn(); err != nil {
		t.Fatal(err)
	}
	out, err := os.ReadFile(f.Name())
	if err != nil {
		t.Fatal(err)
	}
	return string(out)
}

func TestHeadlessGetEnvelopes(t *testing.T) {
	text := &crypto.WhisperPayload{Type: "text", Text: "from the web"}
	file := &crypto.WhisperPayload{Type: "file", Name: "a.bin", MimeType: "x/y", Data: []byte{0, 255, 10}}

	tests := []struct {
		name     string
		payload  *crypto.WhisperPayload
		password string
		json     bool
		want     string
	}{
		{"text", text, "", false, "from the web\n"},
		{"text with password", text, "pw", false, "from the web\n"},
		{"text as JSON", text, "", true, `{"plaintext":"from the web"}` + "\n"},
		{"file is written verbatim", file, "", false, "\x00\xff\n"},
		{"file as JSON", file, "", true, `{"data":"AP8K","mimeType":"x/y","name":"a.bin","type":"file"}` + "\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			urlKey, _ := crypto.GenerateKey()
			key := urlKey
			if tt.password != "" {
				key, _ = crypto.DeriveKeyFromPassword(tt.password, urlKey)
			}
			enc, err := crypto.EncryptPayload(tt.payload, key)
			if err != nil {
				t.Fatal(err)
			}
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				json.NewEncoder(w).Encode(api.GetResponse{Ciphertext: enc.Ciphertext, IV: enc.IV, HasPassword: tt.password != ""})
			}))
			defer srv.Close()

			got := captureStdout(t, func() error {
				return headlessGet(api.NewClient(srv.URL), "id", crypto.KeyToBase58(urlKey), tt.password, tt.json)
			})
			if got != tt.want {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}
}

// --text must work with a non-terminal stdin and stdout, as in scripts and CI.
func TestCreateTextWithoutTerminal(t *testing.T) {
	var req api.CreateRequest
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		json.Unmarshal(body, &req)
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(api.CreateResponse{ID: "abc"})
	}))
	defer srv.Close()

	stdin, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer stdin.Close()
	defer w.Close() // left open: reading stdin would hang
	original := os.Stdin
	os.Stdin = stdin
	defer func() { os.Stdin = original }()

	got := captureStdout(t, func() error {
		cmd := createCmd()
		cmd.SetArgs([]string{"--server", srv.URL, "--text", "hi", "--max-views", "3"})
		return cmd.Execute()
	})
	if !strings.HasPrefix(got, srv.URL+"/s/abc#") || strings.Count(got, "\n") != 1 {
		t.Errorf("expected only the URL, got %q", got)
	}
	if req.MaxViews != 3 {
		t.Errorf("maxViews = %d, want 3", req.MaxViews)
	}
}

// /dev/null is a character device but not a terminal: discarding a file secret
// must not leave its decrypted contents on disk.
func TestDiscardedFileIsNotSaved(t *testing.T) {
	t.Chdir(t.TempDir())
	devNull, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer devNull.Close()
	original := os.Stdout
	os.Stdout = devNull
	defer func() { os.Stdout = original }()

	secret := &crypto.WhisperPayload{Type: "file", Name: "a.txt", Data: []byte("body")}
	if err := writeSecret(secret, false); err != nil {
		t.Fatal(err)
	}
	if entries, _ := os.ReadDir("."); len(entries) != 0 {
		t.Errorf("decrypted file was written to disk: %v", entries)
	}
}

// A burn-after-reading secret must survive a get that can't succeed.
func TestFailedGetDoesNotFetchSecret(t *testing.T) {
	key, _ := crypto.GenerateKey()
	validKey := crypto.KeyToBase58(key)
	tests := []struct {
		name, key, want string
		hasPassword     bool
	}{
		{"no password given", validKey, "password-protected", true},
		{"missing key", "", "missing the decryption key fragment", false},
		{"truncated key", validKey[:20], "incomplete or corrupted", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if !strings.HasSuffix(r.URL.Path, "/meta") {
					t.Errorf("secret was fetched: %s", r.URL.Path)
				}
				json.NewEncoder(w).Encode(api.SecretMeta{BurnAfterReading: true, HasPassword: tt.hasPassword})
			}))
			defer srv.Close()
			err := headlessGet(api.NewClient(srv.URL), "id", tt.key, "", false)
			assertErrContains(t, err, tt.want)
		})
	}
}

// Servers without the metadata endpoint answer it with a plain 404.
func TestGetFromOlderServer(t *testing.T) {
	key, _ := crypto.GenerateKey()
	enc, _ := crypto.Encrypt("hello", key)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/meta") {
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(api.GetResponse{Ciphertext: enc.Ciphertext, IV: enc.IV})
	}))
	defer srv.Close()
	got := captureStdout(t, func() error {
		return headlessGet(api.NewClient(srv.URL), "id", crypto.KeyToBase58(key), "", false)
	})
	if got != "hello\n" {
		t.Errorf("got %q", got)
	}
}
