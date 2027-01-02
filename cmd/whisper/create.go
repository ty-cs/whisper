package main

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
	createUI "github.com/ty-cs/whisper/internal/ui/create"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/mattn/go-isatty"
	"github.com/spf13/cobra"
)

// maxFileBytes is 2.4 MB. Files are base64-encoded twice (envelope, then
// ciphertext), which adds 78%, and Vercel's default request body limit is 4.5 MB.
const maxFileBytes = 24 * (1 << 20) / 10

func createCmd() *cobra.Command {
	var server string
	var text string
	var file string
	var expires string
	var burn bool
	var maxViews int
	var quiet bool
	var jsonOutput bool
	var password string

	cmd := &cobra.Command{
		Use:   "create",
		Short: "Create an encrypted secret",
		Long: `Open an interactive UI to type and encrypt a secret locally before uploading.
Returns a shareable URL containing the decryption key.

Reads from stdin if piped, skipping the typing interface. --text and --file
take precedence over stdin. Prints only the URL when output is not a terminal.`,
		Example: `  whisper create
  whisper create --text "my secret"
  whisper create --file credentials.txt
  echo "my secret" | whisper create
  whisper create --text "inline" --expires 5m --quiet
  whisper create --text "json test" --json`,
		SilenceUsage:  true,
		SilenceErrors: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			return runCreate(cmd, server, text, file, expires, burn, maxViews, quiet, jsonOutput, password)
		},
	}

	cmd.Flags().StringVarP(&server, "server", "s", "", "API server URL")
	cmd.Flags().StringVarP(&text, "text", "t", "", "Secret text (skips TUI input)")
	cmd.Flags().StringVarP(&file, "file", "f", "", "Read secret from file (skips TUI input)")
	cmd.Flags().StringVarP(&expires, "expires", "e", "24h", "Expiry time, from 5m to 30d (such as 90m, 36h or 3d)")
	cmd.Flags().BoolVar(&burn, "burn", false, "Burn after reading (deleted after first view)")
	cmd.Flags().IntVarP(&maxViews, "max-views", "m", 0, "Max view count (0=unlimited; >1 disables --burn)")
	cmd.Flags().BoolVarP(&quiet, "quiet", "q", false, "Output only the URL (no TUI)")
	cmd.Flags().BoolVarP(&jsonOutput, "json", "j", false, `Output JSON {"url":"...","id":"...","expiresAt":N}`)
	cmd.Flags().StringVar(&password, "password", "", "Password-protect the secret")

	return cmd
}

var expiryPattern = regexp.MustCompile(`^(\d{1,5})([mhd])$`)

// isValidExpiry mirrors the server's rule: a number and m, h or d, from 5
// minutes to 30 days.
func isValidExpiry(expires string) bool {
	match := expiryPattern.FindStringSubmatch(expires)
	if match == nil {
		return false
	}
	amount, err := strconv.Atoi(match[1])
	if err != nil {
		return false
	}
	minutes := amount * map[string]int{"m": 1, "h": 60, "d": 24 * 60}[match[2]]
	return minutes >= 5 && minutes <= 30*24*60
}

func runCreate(cmd *cobra.Command, server, text, file, expires string, burn bool, maxViews int, quiet, jsonOutput bool, password string) error {
	if quiet && jsonOutput {
		return fmt.Errorf("--quiet and --json are mutually exclusive")
	}

	// Validate --expires
	if !isValidExpiry(expires) {
		return fmt.Errorf("invalid --expires value %q; use a number and m, h or d, from 5m to 30d", expires)
	}

	if maxViews < 0 || maxViews > 10000 {
		return fmt.Errorf("invalid --max-views value %d; must be between 0 and 10000", maxViews)
	}

	if burn && maxViews > 1 {
		return fmt.Errorf("--burn and --max-views are mutually exclusive; --burn limits to 1 view")
	}

	burnAfterReading := burn
	baseURL := resolveServer(server)
	if err := api.ValidateBaseURL(baseURL); err != nil {
		return err
	}

	// Determine input source and enforce mutual exclusion
	textChanged := cmd.Flags().Changed("text")
	fileChanged := cmd.Flags().Changed("file")
	if textChanged && fileChanged {
		return fmt.Errorf("multiple input sources; use only one of --text or --file")
	}
	// Scripts, cron and CI often run without a terminal on stdin, so a
	// non-terminal stdin only counts as input when no explicit source is given.
	stdinPiped := !textChanged && !fileChanged && !isCharDevice(os.Stdin)

	var initialText string
	var autoSubmit bool

	if textChanged {
		initialText = text
		autoSubmit = true
	} else if fileChanged {
		fi, err := os.Stat(file)
		if err != nil {
			if os.IsNotExist(err) {
				return fmt.Errorf("file not found: %q", file)
			}
			if os.IsPermission(err) {
				return fmt.Errorf("permission denied: %q", file)
			}
			return fmt.Errorf("reading file: %w", err)
		}
		if fi.Size() > maxFileBytes {
			return fmt.Errorf("file too large: %q is %.1f MB; maximum is %.1f MB", file, float64(fi.Size())/(1<<20), float64(maxFileBytes)/(1<<20))
		}
		data, err := os.ReadFile(file)
		if err != nil {
			return fmt.Errorf("reading file: %w", err)
		}
		// File payloads always bypass the TUI — use headlessCreateFile directly.
		client := api.NewClient(baseURL)
		return headlessCreateFile(client, data, filepath.Base(file), expires, burnAfterReading, maxViews, password, jsonOutput)
	} else if stdinPiped {
		var err error
		initialText, err = readPipedSecret()
		if err != nil {
			return err
		}
		autoSubmit = true
	}

	// Headless path: requested explicitly, or the TUI has nowhere to draw
	if quiet || jsonOutput || (autoSubmit && !isatty.IsTerminal(os.Stdout.Fd())) {
		if initialText == "" {
			return fmt.Errorf("input required in headless mode; use --text, --file, or pipe stdin")
		}
		client := api.NewClient(baseURL)
		return headlessCreate(client, initialText, expires, burnAfterReading, maxViews, password, jsonOutput)
	}

	// TUI path
	apiClient := api.NewClient(baseURL)
	opts := createUI.Options{
		APIClient:        apiClient,
		InitialText:      initialText,
		AutoSubmit:       autoSubmit,
		ExpiresIn:        expires,
		BurnAfterReading: burnAfterReading,
		MaxViews:         maxViews,
		// The editor shows its 1-view default; without it, honour the flag's
		// documented default (0 = unlimited) as the headless path does.
		MaxViewsSet:     autoSubmit || cmd.Flags().Changed("max-views"),
		InitialPassword: password,
	}
	m := createUI.InitialModel(opts)
	p := tea.NewProgram(m)

	if _, err := p.Run(); err != nil {
		return fmt.Errorf("UI crashed: %w", err)
	}

	return nil
}

func headlessCreate(client *api.Client, text, expiresIn string, burnAfterReading bool, maxViews int, password string, jsonOutput bool) error {
	var payload *crypto.EncryptedPayload
	var hasPassword bool
	var base58Key string

	urlKey, err := crypto.GenerateKey()
	if err != nil {
		return fmt.Errorf("generating key: %w", err)
	}
	base58Key = crypto.KeyToBase58(urlKey)

	if password != "" {
		keyBytes, err := crypto.DeriveKeyFromPassword(password, urlKey)
		if err != nil {
			return fmt.Errorf("deriving key: %w", err)
		}
		payload, err = crypto.Encrypt(text, keyBytes)
		if err != nil {
			return fmt.Errorf("encrypting: %w", err)
		}
		hasPassword = true
	} else {
		var encErr error
		payload, encErr = crypto.Encrypt(text, urlKey)
		if encErr != nil {
			return fmt.Errorf("encrypting: %w", encErr)
		}
	}

	mv := maxViews
	if burnAfterReading {
		mv = 1 // enforce single-view on the server side
	}

	req := &api.CreateRequest{
		Ciphertext:       payload.Ciphertext,
		IV:               payload.IV,
		ExpiresIn:        expiresIn,
		BurnAfterReading: burnAfterReading,
		MaxViews:         mv,
		HasPassword:      hasPassword,
	}

	resp, err := client.CreateSecret(req)
	if err != nil {
		return err
	}

	finalURL := fmt.Sprintf("%s/s/%s#%s", client.BaseURL, resp.ID, base58Key)

	if jsonOutput {
		data, _ := json.Marshal(map[string]interface{}{
			"url":       finalURL,
			"id":        resp.ID,
			"expiresAt": resp.ExpiresAt,
		})
		fmt.Println(string(data))
	} else {
		fmt.Println(finalURL)
	}
	return nil
}

func headlessCreateFile(client *api.Client, data []byte, filename, expiresIn string, burnAfterReading bool, maxViews int, password string, jsonOutput bool) error {
	mimeType := detectMIME(filename, data)

	urlKey, err := crypto.GenerateKey()
	if err != nil {
		return fmt.Errorf("generating key: %w", err)
	}

	encryptionKey := urlKey
	hasPassword := false

	if password != "" {
		derived, err := crypto.DeriveKeyFromPassword(password, urlKey)
		if err != nil {
			return fmt.Errorf("deriving key: %w", err)
		}
		encryptionKey = derived
		hasPassword = true
	}

	whisperPayload := &crypto.WhisperPayload{
		Type:     "file",
		Name:     filename,
		MimeType: mimeType,
		Data:     data,
	}

	base58Key := crypto.KeyToBase58(urlKey)

	payload, err := crypto.EncryptPayload(whisperPayload, encryptionKey)
	if err != nil {
		return fmt.Errorf("encrypting: %w", err)
	}

	mv := maxViews
	if burnAfterReading {
		mv = 1
	}

	req := &api.CreateRequest{
		Ciphertext:       payload.Ciphertext,
		IV:               payload.IV,
		ExpiresIn:        expiresIn,
		BurnAfterReading: burnAfterReading,
		MaxViews:         mv,
		HasPassword:      hasPassword,
	}

	resp, err := client.CreateSecret(req)
	if err != nil {
		return err
	}

	finalURL := fmt.Sprintf("%s/s/%s#%s", client.BaseURL, resp.ID, base58Key)

	if jsonOutput {
		out, _ := json.Marshal(map[string]interface{}{
			"url":       finalURL,
			"id":        resp.ID,
			"expiresAt": resp.ExpiresAt,
		})
		fmt.Println(string(out))
	} else {
		fmt.Println(finalURL)
	}
	return nil
}

// detectMIME returns the MIME type for a file, without parameters.
// It tries the file extension first, falls back to content sniffing.
func detectMIME(filename string, data []byte) string {
	if ext := filepath.Ext(filename); ext != "" {
		if t := mime.TypeByExtension(ext); t != "" {
			// Strip parameters (e.g. "text/html; charset=utf-8" → "text/html")
			if mediaType, _, err := mime.ParseMediaType(t); err == nil {
				return mediaType
			}
			return t
		}
	}
	// http.DetectContentType always returns a valid type (never empty)
	t := http.DetectContentType(data)
	if mediaType, _, err := mime.ParseMediaType(t); err == nil {
		return mediaType
	}
	return t
}

// readPipedSecret reads all of stdin (caller must ensure stdin is piped).
// Total input is capped at 512 KB.
func readPipedSecret() (string, error) {
	const limit = 512 * 1024
	lr := &io.LimitedReader{R: os.Stdin, N: limit + 1}
	data, err := io.ReadAll(lr)
	if err != nil {
		return "", fmt.Errorf("reading stdin: %w", err)
	}
	if len(data) > limit {
		return "", fmt.Errorf("stdin input exceeds 512 KB limit")
	}
	return strings.TrimSuffix(string(data), "\n"), nil
}

func resolveServer(flag string) string {
	if flag != "" {
		return strings.TrimRight(flag, "/")
	}
	if env := os.Getenv("WHISPER_BASE_URL"); env != "" {
		return strings.TrimRight(env, "/")
	}
	return DefaultBaseURL
}

// isCharDevice reports whether f is a terminal or another character device.
// Used for stdin, where /dev/null should count as "no input piped".
func isCharDevice(f *os.File) bool {
	fi, err := f.Stat()
	if err != nil {
		return true
	}
	return (fi.Mode() & os.ModeCharDevice) != 0
}
