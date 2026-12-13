package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
)

// captureStdout runs fn and returns what it wrote to os.Stdout.
func captureStdout(t *testing.T, fn func()) string {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	orig := os.Stdout
	os.Stdout = w
	defer func() { os.Stdout = orig }()

	fn()
	w.Close()
	out, _ := io.ReadAll(r)
	return string(out)
}

// TestHeadlessCreateUsesEnvelope checks that CLI-created text secrets use the
// same structured envelope as the web client, with and without a password.
func TestHeadlessCreateUsesEnvelope(t *testing.T) {
	for _, password := range []string{"", "hunter2"} {
		t.Run("password="+password, func(t *testing.T) {
			var got api.CreateRequest
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				json.NewDecoder(r.Body).Decode(&got)
				w.WriteHeader(http.StatusCreated)
				json.NewEncoder(w).Encode(api.CreateResponse{ID: "abc"})
			}))
			defer srv.Close()

			out := captureStdout(t, func() {
				if err := headlessCreate(api.NewClient(srv.URL), "hello", "1h", false, 0, password, false); err != nil {
					t.Fatal(err)
				}
			})

			_, keyStr, _, err := parseWhisperURL(strings.TrimSpace(out))
			if err != nil {
				t.Fatal(err)
			}
			key, _ := crypto.Base58ToKey(keyStr)
			if password != "" {
				key, _ = crypto.DeriveKeyFromPassword(password, key)
			}

			enc := &crypto.EncryptedPayload{Ciphertext: got.Ciphertext, IV: got.IV}
			raw, err := crypto.Decrypt(enc, key)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(raw, `"__w":1`) {
				t.Errorf("ciphertext is not an envelope: %q", raw)
			}
			if got.HasPassword != (password != "") {
				t.Errorf("HasPassword = %v", got.HasPassword)
			}
		})
	}
}

// TestHeadlessGetEnvelope checks that headless get unwraps envelopes rather
// than printing the raw JSON, for both key paths.
func TestHeadlessGetEnvelope(t *testing.T) {
	for _, password := range []string{"", "hunter2"} {
		t.Run("password="+password, func(t *testing.T) {
			urlKey, _ := crypto.GenerateKey()
			key := urlKey
			if password != "" {
				key, _ = crypto.DeriveKeyFromPassword(password, urlKey)
			}
			enc, _ := crypto.EncryptPayload(&crypto.WhisperPayload{Type: "text", Text: "hello"}, key)

			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				json.NewEncoder(w).Encode(api.GetResponse{
					Ciphertext:  enc.Ciphertext,
					IV:          enc.IV,
					HasPassword: password != "",
				})
			}))
			defer srv.Close()

			out := captureStdout(t, func() {
				if err := headlessGet(api.NewClient(srv.URL), "id", crypto.KeyToBase58(urlKey), password, false); err != nil {
					t.Fatal(err)
				}
			})
			if out != "hello\n" {
				t.Errorf("output = %q, want %q", out, "hello\n")
			}
		})
	}
}

func TestWriteSecret(t *testing.T) {
	text := &crypto.WhisperPayload{Type: "text", Text: "hi"}
	file := &crypto.WhisperPayload{Type: "file", Name: "../key.bin", MimeType: "application/octet-stream", Data: []byte{0, 1, 2}}

	t.Run("text", func(t *testing.T) {
		var buf bytes.Buffer
		writeSecret(&buf, text, false, true)
		if buf.String() != "hi\n" {
			t.Errorf("got %q", buf.String())
		}
	})

	t.Run("text json", func(t *testing.T) {
		var buf bytes.Buffer
		writeSecret(&buf, text, true, true)
		var m map[string]string
		json.Unmarshal(buf.Bytes(), &m)
		if m["type"] != "text" || m["plaintext"] != "hi" {
			t.Errorf("got %v", m)
		}
	})

	t.Run("file json", func(t *testing.T) {
		var buf bytes.Buffer
		writeSecret(&buf, file, true, true)
		var m map[string]string
		json.Unmarshal(buf.Bytes(), &m)
		if m["type"] != "file" || m["name"] != "../key.bin" || m["data"] != base64.StdEncoding.EncodeToString(file.Data) {
			t.Errorf("got %v", m)
		}
	})

	t.Run("file to redirected stdout writes raw bytes", func(t *testing.T) {
		var buf bytes.Buffer
		writeSecret(&buf, file, false, false)
		if !bytes.Equal(buf.Bytes(), file.Data) {
			t.Errorf("got %v", buf.Bytes())
		}
	})

	t.Run("file to terminal saves to cwd", func(t *testing.T) {
		dir := t.TempDir()
		t.Chdir(dir)
		var buf bytes.Buffer
		if err := writeSecret(&buf, file, false, true); err != nil {
			t.Fatal(err)
		}
		if buf.Len() != 0 {
			t.Errorf("wrote %d bytes to terminal", buf.Len())
		}
		data, err := os.ReadFile(filepath.Join(dir, "key.bin"))
		if err != nil || !bytes.Equal(data, file.Data) {
			t.Errorf("saved file = %v, %v", data, err)
		}
	})
}
