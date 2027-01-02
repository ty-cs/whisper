package create

import (
	"testing"

	tea "github.com/charmbracelet/bubbletea"
)

func TestTypedTextIsPreserved(t *testing.T) {
	const want = "p?w ?!"
	var m tea.Model = InitialModel(Options{ExpiresIn: "24h"})
	for _, r := range want {
		m, _ = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune{r}})
	}
	if got := m.(Model).textarea.Value(); got != want {
		t.Errorf("typed %q, got %q", want, got)
	}

	m, _ = m.Update(tea.KeyMsg{Type: tea.KeyCtrlG})
	if !m.(Model).showHelp {
		t.Error("ctrl+g should open help")
	}
}

func TestInitialMaxViews(t *testing.T) {
	tests := []struct {
		name string
		opts Options
		want int
	}{
		{"not set defaults to one view", Options{}, 1},
		{"explicit zero is unlimited", Options{MaxViewsSet: true}, 0},
		{"preset", Options{MaxViews: 5, MaxViewsSet: true}, 5},
		{"non-preset", Options{MaxViews: 3, MaxViewsSet: true}, 3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := InitialModel(tt.opts)
			if got := m.maxViewsOptions[m.maxViewsIndex]; got != tt.want {
				t.Errorf("got %d, want %d", got, tt.want)
			}
		})
	}
}

func TestInitialExpiry(t *testing.T) {
	for expiresIn, want := range map[string]string{"": "24h", "7d": "7d", "36h": "36h"} {
		m := InitialModel(Options{ExpiresIn: expiresIn})
		if got := m.expiryOptions[m.expiryIndex]; got != want {
			t.Errorf("ExpiresIn %q: got %q, want %q", expiresIn, got, want)
		}
	}
}
