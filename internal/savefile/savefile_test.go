package savefile

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSafeName(t *testing.T) {
	cases := map[string]string{
		"report.pdf":        "report.pdf",
		"../../etc/passwd":  "passwd",
		"..\\..\\evil.exe":  "evil.exe",
		"/abs/path/key.pem": "key.pem",
		".bashrc":           "bashrc",
		"..":                "whisper-secret",
		"":                  "whisper-secret",
		"a\x00b\nc.txt":     "abc.txt",
		"dir/":              "dir",
	}
	for in, want := range cases {
		if got := SafeName(in); got != want {
			t.Errorf("SafeName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestSaveDoesNotOverwrite(t *testing.T) {
	dir := t.TempDir()

	p1, err := Save(dir, "secret.txt", []byte("one"))
	if err != nil {
		t.Fatal(err)
	}
	p2, err := Save(dir, "secret.txt", []byte("two"))
	if err != nil {
		t.Fatal(err)
	}

	if p1 != filepath.Join(dir, "secret.txt") {
		t.Errorf("first path = %q", p1)
	}
	if p2 != filepath.Join(dir, "secret (1).txt") {
		t.Errorf("second path = %q", p2)
	}
	if b, _ := os.ReadFile(p1); string(b) != "one" {
		t.Errorf("first file overwritten: %q", b)
	}

	info, _ := os.Stat(p1)
	if info.Mode().Perm() != 0600 {
		t.Errorf("mode = %v, want 0600", info.Mode().Perm())
	}
}

func TestSaveStaysInDir(t *testing.T) {
	dir := t.TempDir()
	p, err := Save(dir, "../escape.txt", []byte("x"))
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Dir(p) != dir {
		t.Errorf("wrote outside dir: %q", p)
	}
}
