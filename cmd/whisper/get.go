package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"os"
	"strings"

	"github.com/ty-cs/whisper/internal/api"
	"github.com/ty-cs/whisper/internal/crypto"
	"github.com/ty-cs/whisper/internal/savefile"
	getUI "github.com/ty-cs/whisper/internal/ui/get"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/spf13/cobra"
)

func getCmd() *cobra.Command {
	var quiet bool
	var jsonOutput bool
	var password string

	cmd := &cobra.Command{
		Use:   "get <url>",
		Short: "Retrieve and decrypt a secret",
		Long: `Fetch an encrypted secret from the server and decrypt it locally.
The decryption key is extracted from the URL fragment (#).`,
		Example: `  whisper get https://example.com/s/abc123#7KxB9...
  whisper https://example.com/s/abc123#7KxB9...
  whisper get https://example.com/s/abc123 --password mypass --quiet`,
		Args:          cobra.ExactArgs(1),
		SilenceUsage:  true,
		SilenceErrors: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			if quiet && jsonOutput {
				return fmt.Errorf("--quiet and --json are mutually exclusive")
			}
			return runGet(args[0], password, quiet, jsonOutput)
		},
	}

	cmd.Flags().BoolVarP(&quiet, "quiet", "q", false, "Output only the plaintext (no TUI)")
	cmd.Flags().BoolVarP(&jsonOutput, "json", "j", false, `Output JSON: {"type":"text","plaintext":"..."} or {"type":"file","name":"...","mimeType":"...","data":"<base64>"}`)
	cmd.Flags().StringVarP(&password, "password", "p", "", "Password for password-protected secrets (headless only)")

	return cmd
}

func runGet(rawURL, password string, quiet, jsonOutput bool) error {
	id, keyStr, serverURL, err := parseWhisperURL(rawURL)
	if err != nil {
		return err
	}

	if err := api.ValidateBaseURL(serverURL); err != nil {
		return err
	}

	apiClient := api.NewClient(serverURL)

	if quiet || jsonOutput {
		return headlessGet(apiClient, id, keyStr, password, jsonOutput)
	}

	// TUI path
	m := getUI.InitialModel(apiClient, id, keyStr)
	p := tea.NewProgram(m)

	if _, err := p.Run(); err != nil {
		return fmt.Errorf("UI crashed: %w", err)
	}

	return nil
}

func headlessGet(client *api.Client, id, base58Key, password string, jsonOutput bool) error {
	resp, err := client.GetSecret(id)
	if err != nil {
		return err
	}

	encrypted := &crypto.EncryptedPayload{
		Ciphertext: resp.Ciphertext,
		IV:         resp.IV,
	}

	var secret *crypto.WhisperPayload
	if resp.HasPassword {
		if password == "" {
			return fmt.Errorf("this secret is password-protected — run again with --password <password>")
		}
		if base58Key == "" {
			return fmt.Errorf("this secret is password-protected but the URL is missing the decryption key fragment — it may have been created with an older version of the CLI")
		}
		urlKeyBytes, err := crypto.Base58ToKey(base58Key)
		if err != nil {
			return fmt.Errorf("invalid key in URL fragment: %w", err)
		}
		keyBytes, err := crypto.DeriveKeyFromPassword(password, urlKeyBytes)
		if err != nil {
			return fmt.Errorf("key derivation failed: %w", err)
		}
		secret, err = crypto.DecryptPayload(encrypted, keyBytes)
		if err != nil {
			return fmt.Errorf("wrong password — decryption failed")
		}
	} else {
		keyBytes, err := crypto.Base58ToKey(base58Key)
		if err != nil {
			return fmt.Errorf("the URL appears to be missing or has a corrupted decryption key")
		}
		secret, err = crypto.DecryptPayload(encrypted, keyBytes)
		if err != nil {
			return fmt.Errorf("decryption failed — the key in the URL may be wrong or the secret corrupted")
		}
	}

	return writeSecret(os.Stdout, secret, jsonOutput, isTerminalStdout())
}

// writeSecret prints a decrypted secret in headless mode.
//
// Text secrets print as before. File secrets are written as raw bytes when
// stdout is redirected, or saved to the current directory when stdout is a
// terminal — the secret may already be burned, so it must not be lost or
// dumped as binary onto the screen.
func writeSecret(w io.Writer, secret *crypto.WhisperPayload, jsonOutput, stdoutIsTerminal bool) error {
	if secret.Type != "file" {
		if jsonOutput {
			data, _ := json.Marshal(map[string]string{"type": "text", "plaintext": secret.Text})
			fmt.Fprintln(w, string(data))
		} else {
			fmt.Fprintln(w, secret.Text)
		}
		return nil
	}

	if jsonOutput {
		data, _ := json.Marshal(map[string]string{
			"type":     "file",
			"name":     secret.Name,
			"mimeType": secret.MimeType,
			"data":     base64.StdEncoding.EncodeToString(secret.Data),
		})
		fmt.Fprintln(w, string(data))
		return nil
	}

	if !stdoutIsTerminal {
		_, err := w.Write(secret.Data)
		return err
	}

	path, err := savefile.Save(".", secret.Name, secret.Data)
	if err != nil {
		return fmt.Errorf("saving file %q: %w", secret.Name, err)
	}
	fmt.Fprintf(os.Stderr, "Saved file secret to %s\n", path)
	return nil
}

func isTerminalStdout() bool {
	fi, err := os.Stdout.Stat()
	if err != nil {
		return false
	}
	return (fi.Mode() & os.ModeCharDevice) != 0
}

// parseWhisperURL extracts secret ID, key, and server base URL from
// a URL like https://host/s/SECRET_ID#BASE58_KEY
func parseWhisperURL(rawURL string) (id, key, serverURL string, err error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", "", "", fmt.Errorf("%q is not a valid URL", rawURL)
	}

	// Extract the key from the fragment (#)
	key = u.Fragment

	// Extract the ID from the path (/s/{id})
	pathParts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(pathParts) != 2 || pathParts[0] != "s" {
		return "", "", "", fmt.Errorf("%q is not a valid Whisper URL\n\nExpected: https://example.com/s/<id>#<key>", rawURL)
	}
	id = pathParts[1]

	// Reconstruct server base URL
	u.Path = ""
	u.Fragment = ""
	u.RawFragment = ""
	serverURL = strings.TrimRight(u.String(), "/")

	return id, key, serverURL, nil
}
