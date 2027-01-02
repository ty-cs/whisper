package main

import (
	"strings"
	"testing"
)

func TestRunCreateFlagValidation(t *testing.T) {
	tests := []struct {
		name            string
		args            []string
		wantErrContains string
	}{
		{
			name:            "--quiet and --json are mutually exclusive",
			args:            []string{"--quiet", "--json", "--text", "hello"},
			wantErrContains: "mutually exclusive",
		},
		{
			name:            "invalid --expires value",
			args:            []string{"--expires", "31d", "--quiet", "--text", "hello"},
			wantErrContains: "invalid --expires value",
		},
		{
			name:            "multiple input sources: --text and --file",
			args:            []string{"--text", "hello", "--file", "/tmp/whisper-test-input", "--quiet"},
			wantErrContains: "multiple input sources",
		},
		{
			name:            "headless with no input",
			args:            []string{"--quiet"},
			wantErrContains: "input required",
		},
		{
			name:            "--burn and --max-views > 1 are mutually exclusive",
			args:            []string{"--burn", "--max-views", "5", "--quiet", "--text", "hello"},
			wantErrContains: "mutually exclusive",
		},
		{
			name:            "--burn and --max-views 2 are mutually exclusive",
			args:            []string{"--burn", "--max-views", "2", "--quiet", "--text", "hello"},
			wantErrContains: "mutually exclusive",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cmd := createCmd()
			cmd.SetArgs(tt.args)
			err := cmd.Execute()
			if err == nil {
				t.Fatal("expected error, got nil")
			}
			if !strings.Contains(err.Error(), tt.wantErrContains) {
				t.Errorf("error %q does not contain %q", err.Error(), tt.wantErrContains)
			}
		})
	}
}

func TestIsValidExpiry(t *testing.T) {
	for _, expires := range []string{"5m", "90m", "24h", "99h", "3d", "720h", "30d"} {
		if !isValidExpiry(expires) {
			t.Errorf("%q should be valid", expires)
		}
	}
	for _, expires := range []string{"", "4m", "0h", "31d", "43201m", "1.5h", "-1d", "300s", "h", "5m\n"} {
		if isValidExpiry(expires) {
			t.Errorf("%q should be invalid", expires)
		}
	}
}

func TestResolveServer(t *testing.T) {
	originalDefault := DefaultBaseURL
	t.Cleanup(func() { DefaultBaseURL = originalDefault })

	DefaultBaseURL = "https://default.example.com"

	tests := []struct {
		name   string
		flag   string
		envVar string
		want   string
	}{
		{
			name:   "flag takes priority over env and default",
			flag:   "https://flag.example.com",
			envVar: "https://env.example.com",
			want:   "https://flag.example.com",
		},
		{
			name: "flag with trailing slash is trimmed",
			flag: "https://flag.example.com/",
			want: "https://flag.example.com",
		},
		{
			name:   "env var used when no flag",
			envVar: "https://env.example.com",
			want:   "https://env.example.com",
		},
		{
			name:   "env var with trailing slash is trimmed",
			envVar: "https://env.example.com/",
			want:   "https://env.example.com",
		},
		{
			name: "default used when neither flag nor env set",
			want: "https://default.example.com",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.envVar != "" {
				t.Setenv("WHISPER_BASE_URL", tt.envVar)
			} else {
				t.Setenv("WHISPER_BASE_URL", "")
			}

			got := resolveServer(tt.flag)
			if got != tt.want {
				t.Errorf("resolveServer(%q) with env=%q = %q, want %q", tt.flag, tt.envVar, got, tt.want)
			}
		})
	}
}
