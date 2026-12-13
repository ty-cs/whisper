// Package savefile writes decrypted file secrets to disk without trusting
// the sender-supplied file name.
package savefile

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// SafeName reduces a sender-supplied file name to a plain base name, so it
// cannot point outside the target directory or name a hidden file.
func SafeName(name string) string {
	// Treat both separators as path separators regardless of OS.
	name = strings.ReplaceAll(name, "\\", "/")
	name = filepath.Base(name)
	name = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f || r == '/' {
			return -1
		}
		return r
	}, name)
	name = strings.TrimLeft(name, ". ")
	if name == "" {
		return "whisper-secret"
	}
	return name
}

// Save writes data to dir under a sanitised version of name, with mode 0600.
// It never overwrites: if the name is taken it tries "name (1).ext", etc.
// Returns the path written.
func Save(dir, name string, data []byte) (string, error) {
	base := SafeName(name)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)

	for i := 0; i < 100; i++ {
		candidate := base
		if i > 0 {
			candidate = fmt.Sprintf("%s (%d)%s", stem, i, ext)
		}
		path := filepath.Join(dir, candidate)
		f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		if _, err := f.Write(data); err != nil {
			f.Close()
			os.Remove(path)
			return "", err
		}
		if err := f.Close(); err != nil {
			os.Remove(path)
			return "", err
		}
		return path, nil
	}
	return "", fmt.Errorf("could not find a free file name for %q", base)
}
