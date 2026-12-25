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

func TestBurnSecretIsFetchedOnlyAfterConfirmation(t *testing.T) {
	enter := tea.KeyMsg{Type: tea.KeyEnter}
	for _, tt := range []struct {
		name string
		meta api.SecretMeta
		want state
	}{
		{"burn", api.SecretMeta{BurnAfterReading: true}, stateConfirmBurn},
		{"last view", api.SecretMeta{MaxViews: 3, ViewCount: 2}, stateConfirmBurn},
		{"password", api.SecretMeta{HasPassword: true, BurnAfterReading: true}, statePasswordInput},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var m tea.Model = InitialModel(nil, "id", "key")
			m, _ = m.Update(metaMsg{meta: &tt.meta})
			if got := m.(Model).state; got != tt.want {
				t.Fatalf("state = %v, want %v", got, tt.want)
			}
			if !strings.Contains(m.View(), "permanently deleted") {
				t.Error("missing deletion warning")
			}
			if tt.meta.HasPassword {
				if m, _ = m.Update(enter); m.(Model).state != statePasswordInput {
					t.Fatal("an empty password must not fetch the secret")
				}
				m, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("pw")})
			}
			if m, _ = m.Update(enter); m.(Model).state != stateFetching {
				t.Error("enter should fetch the secret")
			}
		})
	}
}

func TestWrongPasswordCanBeRetriedAfterFetch(t *testing.T) {
	urlKey, _ := crypto.GenerateKey()
	key, _ := crypto.DeriveKeyFromPassword("s3cret", urlKey)
	enc, _ := crypto.Encrypt("hello", key)
	var m tea.Model = InitialModel(nil, "id", crypto.KeyToBase58(urlKey))
	m, _ = m.Update(metaMsg{meta: &api.SecretMeta{HasPassword: true, BurnAfterReading: true}})

	m, _ = m.Update(tea.WindowSizeMsg{Width: 80, Height: 24})

	typeAndEnter := func(text string) (cmd tea.Cmd) {
		m, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(text)})
		m, cmd = m.Update(tea.KeyMsg{Type: tea.KeyEnter})
		return cmd
	}
	typeAndEnter("wrong")
	m, cmd := m.Update(fetchedMsg{resp: &api.GetResponse{HasPassword: true, Ciphertext: enc.Ciphertext, IV: enc.IV}})
	m, _ = m.Update(cmd())
	if !m.(Model).wrongPassword {
		t.Fatal("expected a retry prompt")
	}
	cmd = typeAndEnter("s3cret")
	m, _ = m.Update(cmd())
	if !strings.Contains(m.View(), "hello") {
		t.Errorf("unexpected view:\n%s", m.View())
	}
}
