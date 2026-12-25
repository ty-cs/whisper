package get

import (
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/atotto/clipboard"
	"github.com/charmbracelet/bubbles/spinner"
	"github.com/charmbracelet/bubbles/textinput"
	"github.com/charmbracelet/bubbles/viewport"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
	"github.com/ty-cs/whisper/internal/ui/styles"
)

// Msg types
type (
	successMsg struct {
		payload *crypto.WhisperPayload
	}
	errMsg struct {
		err error
	}
	metaMsg struct {
		meta *api.SecretMeta // nil if the server can't report it
	}
	fetchedMsg struct {
		resp *api.GetResponse
	}
	copiedMsg struct{}
	savedMsg  struct {
		path string
		err  error
	}
)

type state int

const (
	stateFetching    state = iota
	stateConfirmBurn       // warn before consuming a burn-after-reading secret
	statePasswordInput
	stateDone
	stateError
)

type Model struct {
	apiClient *api.Client
	secretID  string
	base58Key string

	state         state
	spinner       spinner.Model
	passwordInput textinput.Model
	vp            viewport.Model
	meta          *api.SecretMeta
	fetchedResp   *api.GetResponse
	password      string // entered before the secret was fetched
	payload       *crypto.WhisperPayload
	savedPath     string
	saveErr       error
	err           error
	wrongPassword bool
	burnWarning   bool // show burn notice alongside password prompt
	copied        bool

	width  int
	height int

	logger *slog.Logger // non-nil only when WHISPER_DEBUG is set
}

func InitialModel(apiClient *api.Client, secretID, base58Key string) Model {
	s := spinner.New()
	s.Spinner = spinner.Dot
	s.Style = lipgloss.NewStyle().Foreground(styles.BrandColor)

	pi := textinput.New()
	pi.Placeholder = "Enter password..."
	pi.EchoMode = textinput.EchoPassword
	pi.EchoCharacter = '•'
	pi.CharLimit = 256
	pi.Width = 40

	var logger *slog.Logger
	if os.Getenv("WHISPER_DEBUG") != "" {
		f, err := os.OpenFile(os.TempDir()+"/whisper-debug.log", os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
		if err == nil {
			logger = slog.New(slog.NewJSONHandler(f, &slog.HandlerOptions{Level: slog.LevelDebug}))
		}
	}

	return Model{
		apiClient:     apiClient,
		secretID:      secretID,
		base58Key:     base58Key,
		state:         stateFetching,
		spinner:       s,
		passwordInput: pi,
		vp:            viewport.New(0, 0),
		logger:        logger,
	}
}

func copyToClipboard(text string) tea.Cmd {
	return func() tea.Msg {
		_ = clipboard.WriteAll(text) // silently ignore errors (CI/headless)
		return copiedMsg{}
	}
}

func saveToDisk(payload *crypto.WhisperPayload) tea.Cmd {
	return func() tea.Msg {
		path, err := SaveFile(".", payload.Name, payload.Data)
		return savedMsg{path: path, err: err}
	}
}

func (m Model) isFile() bool {
	return m.payload != nil && m.payload.Type == "file"
}

func (m Model) Init() tea.Cmd {
	return tea.Batch(
		m.spinner.Tick,
		m.fetchMeta,
	)
}

// viewportSize returns the dimensions for the plaintext viewport.
// overhead: title(1) + gaps(4) + "Decrypted."(1) + footer(2) + base padding(2) = ~10
func (m Model) viewportSize() (w, h int) {
	const overhead = 10
	const minHeight = 5
	w = m.width - 4
	if w < 20 {
		w = 20
	}
	h = m.height - overhead
	if h < minHeight {
		h = minHeight
	}
	return w, h
}

func (m Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	var cmd tea.Cmd

	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		m.vp.Width, m.vp.Height = m.viewportSize()
		return m, nil

	case tea.KeyMsg:
		switch msg.String() {
		case "ctrl+c", "esc":
			return m, tea.Quit
		case "q", "Q":
			if m.state == stateDone {
				return m, tea.Quit
			}
		case "c", "C":
			if m.state == stateDone && !m.isFile() {
				return m, copyToClipboard(m.payload.Text)
			}
		case "s", "S":
			if m.state == stateDone && m.isFile() && m.savedPath == "" {
				return m, saveToDisk(m.payload)
			}
		}

		if m.state == statePasswordInput && msg.Type == tea.KeyEnter {
			password := m.passwordInput.Value()
			if password == "" {
				return m, nil
			}
			m.wrongPassword = false
			if m.fetchedResp == nil {
				m.password = password
				return m.startFetch()
			}
			return m, m.decryptWithPassword(password)
		}

		if m.state == stateConfirmBurn && msg.Type == tea.KeyEnter {
			if m.fetchedResp == nil {
				return m.startFetch()
			}
			return m, m.decryptDirect(m.fetchedResp)
		}

	case metaMsg:
		// Fetching may delete the secret, so ask for confirmation or the
		// password first. Older servers have no metadata: fetch, then ask.
		m.meta = msg.meta
		switch {
		case m.meta == nil:
			return m, m.fetch
		case m.meta.HasPassword:
			m.burnWarning = m.meta.LastView()
			m.state = statePasswordInput
			m.passwordInput.Focus()
			return m, textinput.Blink
		case m.meta.LastView():
			m.state = stateConfirmBurn
			return m, nil
		}
		return m, m.fetch

	case fetchedMsg:
		m.fetchedResp = msg.resp
		if m.logger != nil {
			m.logger.Debug("fetchedResp",
				"burnAfterReading", msg.resp.BurnAfterReading,
				"hasPassword", msg.resp.HasPassword,
				"expiresAt", msg.resp.ExpiresAt,
				"maxViews", msg.resp.MaxViews,
				"viewCount", msg.resp.ViewCount,
			)
		}
		if m.meta != nil {
			// Already confirmed above.
			if msg.resp.HasPassword {
				m.state = statePasswordInput // allows retries if it is wrong
				return m, m.decryptWithPassword(m.password)
			}
			return m, m.decryptDirect(msg.resp)
		}
		if msg.resp.BurnAfterReading && !msg.resp.HasPassword {
			// Warn before consuming a burn-after-reading secret
			m.state = stateConfirmBurn
			return m, nil
		}
		if msg.resp.HasPassword {
			if msg.resp.BurnAfterReading {
				m.burnWarning = true
			}
			m.state = statePasswordInput
			m.passwordInput.Focus()
			return m, textinput.Blink
		}
		// No password, no burn warning — decrypt immediately
		return m, m.decryptDirect(msg.resp)

	case successMsg:
		m.state = stateDone
		m.payload = msg.payload
		if !m.isFile() {
			m.vp.SetContent(msg.payload.Text)
		}
		return m, nil // linger — user presses Q to quit

	case copiedMsg:
		m.copied = true
		return m, nil

	case savedMsg:
		m.savedPath, m.saveErr = msg.path, msg.err
		return m, nil

	case errMsg:
		// Wrong password: allow retry
		if m.state == statePasswordInput {
			m.wrongPassword = true
			m.passwordInput.SetValue("")
			return m, textinput.Blink
		}
		m.err = msg.err
		m.state = stateError
		return m, tea.Quit
	}

	switch m.state {
	case stateFetching:
		m.spinner, cmd = m.spinner.Update(msg)
	case statePasswordInput:
		m.passwordInput, cmd = m.passwordInput.Update(msg)
	case stateDone:
		m.vp, cmd = m.vp.Update(msg)
	}
	return m, cmd
}

func (m Model) View() string {
	var s strings.Builder

	s.WriteString(styles.RenderTitle("Whisper E2EE Secret"))
	s.WriteString("\n\n")

	switch m.state {
	case stateFetching:
		s.WriteString(fmt.Sprintf("%s %s", m.spinner.View(), styles.Muted.Render("Fetching secret...")))

	case stateConfirmBurn:
		s.WriteString(styles.GutterWarn.Render(" ⚠") + "  " + styles.HighlightText.Render("This secret will be permanently deleted after reading."))
		s.WriteString("\n\n")
		s.WriteString(styles.Indent.Render(styles.Muted.Render("[Enter] Proceed   [Esc] Quit")))

	case statePasswordInput:
		if m.burnWarning {
			s.WriteString(styles.GutterWarn.Render(" ⚠") + "  " + styles.HighlightText.Render("This secret will be permanently deleted after reading."))
			s.WriteString("\n\n")
		}
		if m.wrongPassword {
			s.WriteString(styles.GutterError.Render(" ✗") + "  " + styles.Muted.Render("Wrong password. Please try again."))
			s.WriteString("\n\n")
		}
		s.WriteString(styles.Muted.Render("This secret is password-protected:"))
		s.WriteString("\n\n")
		s.WriteString(m.passwordInput.View())
		s.WriteString("\n\n")
		s.WriteString(styles.Muted.Render("[Enter] Decrypt   [Esc] Quit"))

	case stateDone:
		s.WriteString(styles.GutterBrand.Render(" ◆") + "  " + styles.Highlight.Render("Decrypted."))
		s.WriteString("\n\n")
		if m.isFile() {
			s.WriteString(styles.Indent.Render(styles.HighlightText.Render(safeFilename(m.payload.Name))))
			s.WriteString("\n")
			s.WriteString(styles.Indent.Render(styles.Muted.Render(fmt.Sprintf("File · %.1f KB", float64(len(m.payload.Data))/1024))))
		} else {
			s.WriteString(m.vp.View())
		}
		s.WriteString("\n\n")
		s.WriteString(styles.Indent.Render(styles.Muted.Render("Decrypted locally. The server cannot read this.")))
		if m.fetchedResp != nil {
			s.WriteString("\n")
			s.WriteString(styles.Indent.Render(styles.Muted.Render(formatMeta(m.fetchedResp))))
		}
		s.WriteString("\n\n")
		if m.isFile() {
			switch {
			case m.savedPath != "":
				s.WriteString(styles.GutterSuccess.Render(" ✓") + "  " + styles.SuccessText.Render("Saved to "+m.savedPath+"   ") + styles.Muted.Render("[Q] Quit"))
			case m.saveErr != nil:
				s.WriteString(styles.GutterError.Render(" ✗") + "  " + styles.Muted.Render(fmt.Sprintf("Could not save: %v   [S] Retry   [Q] Quit", m.saveErr)))
			default:
				s.WriteString(styles.Muted.Render("    [S] Save to current directory   [Q] Quit"))
			}
		} else if m.copied {
			s.WriteString(styles.GutterSuccess.Render(" ✓") + "  " + styles.SuccessText.Render("Copied!   ") + styles.Muted.Render("[Q] Quit"))
		} else {
			s.WriteString(styles.Muted.Render("    [C] Copy to clipboard   [Q] Quit   [↑/↓] Scroll   [PgUp/PgDn] Page"))
		}

	case stateError:
		s.WriteString(styles.GutterError.Render(" ✗") + "  " + styles.Muted.Render(fmt.Sprintf("Error: %v", m.err)))
	}

	return styles.Base.Render(s.String() + "\n\n")
}

// startFetch shows the spinner while the secret is fetched.
func (m Model) startFetch() (tea.Model, tea.Cmd) {
	m.state = stateFetching
	return m, tea.Batch(m.spinner.Tick, m.fetch)
}

// fetchMeta looks the secret up without using up a view.
func (m Model) fetchMeta() tea.Msg {
	meta, err := m.apiClient.GetSecretMeta(m.secretID)
	if err != nil {
		return errMsg{fmt.Errorf("failed to fetch secret: %w", err)}
	}
	return metaMsg{meta: meta}
}

// fetch fetches the encrypted payload from the server without decrypting.
func (m Model) fetch() tea.Msg {
	resp, err := m.apiClient.GetSecret(m.secretID)
	if err != nil {
		return errMsg{fmt.Errorf("failed to fetch secret: %w", err)}
	}
	return fetchedMsg{resp: resp}
}

// decryptDirect decrypts using the key from the URL fragment.
func (m Model) decryptDirect(resp *api.GetResponse) tea.Cmd {
	return func() tea.Msg {
		keyBytes, err := crypto.Base58ToKey(m.base58Key)
		if err != nil {
			return errMsg{fmt.Errorf("invalid decryption key")}
		}

		payload := &crypto.EncryptedPayload{
			Ciphertext: resp.Ciphertext,
			IV:         resp.IV,
		}

		decrypted, err := crypto.DecryptPayload(payload, keyBytes)
		if err != nil {
			return errMsg{fmt.Errorf("failed to decrypt (wrong or corrupted key)")}
		}

		return successMsg{payload: decrypted}
	}
}

// formatMeta builds a compact metadata string from the GET response.
func formatMeta(r *api.GetResponse) string {
	var parts []string

	if r.ExpiresAt > 0 {
		parts = append(parts, "Expires "+relativeTime(r.ExpiresAt))
	}
	if r.MaxViews > 0 {
		parts = append(parts, fmt.Sprintf("View %d of %d", r.ViewCount, r.MaxViews))
	} else if r.ViewCount > 0 {
		parts = append(parts, fmt.Sprintf("View %d of ∞", r.ViewCount))
	}
	if r.HasPassword {
		parts = append(parts, "Password protected")
	}

	return strings.Join(parts, " · ")
}

// relativeTime formats a Unix timestamp as a human-readable relative duration.
func relativeTime(unix int64) string {
	d := time.Until(time.Unix(unix, 0))
	if d <= 0 {
		return "now"
	}
	switch {
	case d < time.Minute:
		return fmt.Sprintf("in %ds", int(d.Seconds()))
	case d < time.Hour:
		return fmt.Sprintf("in %dm", int(d.Minutes()))
	case d < 24*time.Hour:
		h := int(d.Hours())
		m := int(d.Minutes()) % 60
		if m == 0 {
			return fmt.Sprintf("in %dh", h)
		}
		return fmt.Sprintf("in %dh %dm", h, m)
	default:
		days := int(d.Hours() / 24)
		return fmt.Sprintf("in %dd", days)
	}
}

// decryptWithPassword derives the key from the password using the URL key as PBKDF2 salt and decrypts.
func (m Model) decryptWithPassword(password string) tea.Cmd {
	resp := m.fetchedResp
	base58Key := m.base58Key
	return func() tea.Msg {
		if base58Key == "" {
			return errMsg{fmt.Errorf("password-protected secret is missing URL key — may be from an older CLI version")}
		}

		urlKeyBytes, err := crypto.Base58ToKey(base58Key)
		if err != nil {
			return errMsg{fmt.Errorf("invalid key in URL fragment")}
		}

		keyBytes, err := crypto.DeriveKeyFromPassword(password, urlKeyBytes)
		if err != nil {
			return errMsg{fmt.Errorf("key derivation failed: %w", err)}
		}

		payload := &crypto.EncryptedPayload{
			Ciphertext: resp.Ciphertext,
			IV:         resp.IV,
		}

		decrypted, err := crypto.DecryptPayload(payload, keyBytes)
		if err != nil {
			return errMsg{fmt.Errorf("wrong password")}
		}

		return successMsg{payload: decrypted}
	}
}
