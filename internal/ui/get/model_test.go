package get

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	tea "github.com/charmbracelet/bubbletea"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
)

func open(t *testing.T, payload *crypto.WhisperPayload) tea.Model {
	t.Helper()
	key, _ := crypto.GenerateKey()
	enc, err := crypto.EncryptPayload(payload, key)
	if err != nil {
		t.Fatal(err)
	}
	m := InitialModel(nil, "id", crypto.KeyToBase58(key))
	msg := m.decryptDirect(&api.GetResponse{Ciphertext: enc.Ciphertext, IV: enc.IV})()
	sized, _ := m.Update(tea.WindowSizeMsg{Width: 80, Height: 24})
	done, _ := sized.Update(msg)
	return done
}

func TestShowsEnvelopeText(t *testing.T) {
	view := open(t, &crypto.WhisperPayload{Type: "text", Text: "from the web"}).View()
	if !strings.Contains(view, "from the web") || strings.Contains(view, "__w") {
		t.Errorf("unexpected view:\n%s", view)
	}
}

func TestSavesFile(t *testing.T) {
	t.Chdir(t.TempDir())
	m := open(t, &crypto.WhisperPayload{Type: "file", Name: "a.txt", Data: []byte("body")})
	m, cmd := m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{'s'}})
	if cmd == nil {
		t.Fatal("expected a save command")
	}
	m, _ = m.Update(cmd())
	if got, err := os.ReadFile("a.txt"); err != nil || string(got) != "body" {
		t.Fatalf("got %q, %v", got, err)
	}
	if !strings.Contains(m.View(), "Saved to a.txt") {
		t.Errorf("unexpected view:\n%s", m.View())
	}
}

func TestSaveFileStaysInDirAndKeepsExisting(t *testing.T) {
	dir := t.TempDir()
	for _, tt := range []struct{ name, want string }{
		{"../../a.txt", "a.txt"},
		{"a.txt", "a (1).txt"},
		{`..\..\b.txt`, "b.txt"},
		{"/etc/c", "c"},
		{"\x1b[2Jd", "[2Jd"},
		{"..", "whisper-file"},
		{"", "whisper-file (1)"},
	} {
		got, err := SaveFile(dir, tt.name, []byte(tt.name))
		if err != nil {
			t.Fatal(err)
		}
		if got != filepath.Join(dir, tt.want) {
			t.Errorf("SaveFile(%q) = %q, want %q", tt.name, got, tt.want)
		}
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "a.txt")); string(b) != "../../a.txt" {
		t.Error("existing file was overwritten")
	}
}
