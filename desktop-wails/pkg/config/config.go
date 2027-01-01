package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	AppName                          = "StockACBPortfolioTrackerGo"
	LegacyPythonAppName              = "StockACBPortfolioTracker"
	LegacyV0AppName                  = "PortfolioTracker"
	EnvDBPathKey                     = "PORTFOLIO_DB_PATH"
	DefaultDBName                    = "portfolio_v2.db"
	DefaultAutoBackupIntervalMinutes = 30
	DefaultAutoBackupRetentionCount  = 10
)

type Config struct {
	DBPath                    string `json:"db_path"`
	Theme                     string `json:"theme"`
	AutoBackupEnabled         bool   `json:"auto_backup_enabled"`
	AutoBackupDir             string `json:"auto_backup_dir"`
	AutoBackupIntervalMinutes int    `json:"auto_backup_interval_minutes"`
	AutoBackupRetentionCount  int    `json:"auto_backup_retention_count"`
	AutoBackupOnExit          bool   `json:"auto_backup_on_exit"`
	LastAutoBackupAt          string `json:"last_auto_backup_at,omitempty"`
	LastAutoBackupSHA256      string `json:"last_auto_backup_sha256,omitempty"`
}

// GetDefaultAppDir returns the platform-standard application directory with a safe fallback.
func GetDefaultAppDir() string {
	if runtime.GOOS == "windows" {
		localAppData := os.Getenv("LOCALAPPDATA")
		if localAppData != "" {
			dir := filepath.Join(localAppData, AppName)
			if err := os.MkdirAll(dir, 0755); err == nil {
				return dir
			}
		}
		home, err := os.UserHomeDir()
		if err == nil {
			dir := filepath.Join(home, "AppData", "Local", AppName)
			if err := os.MkdirAll(dir, 0755); err == nil {
				return dir
			}
		}
	} else {
		// macOS / Linux
		home, err := os.UserHomeDir()
		if err == nil {
			dir := filepath.Join(home, ".stockacbportfoliotrackergo")
			if err := os.MkdirAll(dir, 0755); err == nil {
				testFile := filepath.Join(dir, ".perm_test")
				if err := os.WriteFile(testFile, []byte("1"), 0644); err == nil {
					_ = os.Remove(testFile)
					return dir
				}
			}
		}
	}

	// Fallback to user temp dir rather than the install directory (avoids UAC VirtualStore or upgrade wipes on Windows)
	tempDir := filepath.Join(os.TempDir(), ".stockacbportfoliotrackergo")
	_ = os.MkdirAll(tempDir, 0755)
	return tempDir
}

func GetConfigPath() string {
	return filepath.Join(GetDefaultAppDir(), "config.json")
}

func GetDefaultDBPath() string {
	return filepath.Join(GetDefaultAppDir(), DefaultDBName)
}

func normalizeConfig(cfg Config) Config {
	if strings.TrimSpace(cfg.DBPath) == "" {
		cfg.DBPath = GetDefaultDBPath()
	} else {
		cfg.DBPath = ExpandPath(cfg.DBPath)
	}
	if cfg.Theme == "" {
		cfg.Theme = "dark"
	}
	if strings.TrimSpace(cfg.AutoBackupDir) != "" {
		cfg.AutoBackupDir = ExpandPath(cfg.AutoBackupDir)
	}
	if cfg.AutoBackupIntervalMinutes <= 0 {
		cfg.AutoBackupIntervalMinutes = DefaultAutoBackupIntervalMinutes
	}
	if cfg.AutoBackupRetentionCount <= 0 {
		cfg.AutoBackupRetentionCount = DefaultAutoBackupRetentionCount
	}
	return cfg
}

func LoadConfig() Config {
	cfgPath := GetConfigPath()
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return normalizeConfig(Config{})
	}
	var cfg Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return normalizeConfig(Config{})
	}
	return normalizeConfig(cfg)
}

// SaveConfig atomically writes config.json via a temp file + rename so crashes never truncate settings.
func SaveConfig(cfg Config) error {
	cfg = normalizeConfig(cfg)
	dir := GetDefaultAppDir()
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	cfgPath := GetConfigPath()
	tmpPath := cfgPath + ".tmp"
	if err := os.WriteFile(tmpPath, data, 0644); err != nil {
		return err
	}
	return os.Rename(tmpPath, cfgPath)
}

func GetActiveDBPath() string {
	if env := strings.TrimSpace(os.Getenv(EnvDBPathKey)); env != "" {
		return ExpandPath(env)
	}
	cfg := LoadConfig()
	if cfg.DBPath != "" {
		return cfg.DBPath
	}
	return GetDefaultDBPath()
}

// ExpandPath expands leading "~" and common Windows environment variables in a file path.
func ExpandPath(p string) string {
	trimmed := strings.TrimSpace(p)
	if trimmed == "" {
		return ""
	}
	if trimmed == "~" || strings.HasPrefix(trimmed, "~/") || strings.HasPrefix(trimmed, `~\`) {
		if home, err := os.UserHomeDir(); err == nil {
			rest := strings.TrimPrefix(trimmed, "~")
			rest = strings.TrimLeft(rest, `/\`)
			trimmed = filepath.Join(home, rest)
		}
	}
	if runtime.GOOS == "windows" {
		trimmed = expandWindowsEnvVars(trimmed)
	}
	return filepath.Clean(trimmed)
}

func expandWindowsEnvVars(p string) string {
	for _, key := range []string{"LOCALAPPDATA", "APPDATA", "USERPROFILE"} {
		if val := os.Getenv(key); val != "" {
			p = strings.ReplaceAll(p, "%"+key+"%", val)
		}
	}
	return p
}

// GetDefaultLegacyPythonDBPath returns the standard V1 Python database path for the current OS.
func GetDefaultLegacyPythonDBPath() string {
	if runtime.GOOS == "windows" {
		base := os.Getenv("LOCALAPPDATA")
		if base == "" {
			if home, err := os.UserHomeDir(); err == nil {
				base = filepath.Join(home, "AppData", "Local")
			}
		}
		if base != "" {
			return filepath.Join(base, LegacyPythonAppName, "portfolio.db")
		}
	}
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, "."+strings.ToLower(LegacyPythonAppName), "portfolio.db")
	}
	return "portfolio.db"
}

// DiscoverLegacyPythonDBs locates existing V1 Python SQLite databases on the user's machine,
// including custom cloud-synced paths recorded in V1's config.json.
func DiscoverLegacyPythonDBs() []string {
	var dirs []string
	if runtime.GOOS == "windows" {
		base := os.Getenv("LOCALAPPDATA")
		if base == "" {
			if home, err := os.UserHomeDir(); err == nil {
				base = filepath.Join(home, "AppData", "Local")
			}
		}
		if base != "" {
			dirs = append(dirs,
				filepath.Join(base, LegacyPythonAppName),
				filepath.Join(base, LegacyV0AppName),
			)
		}
	} else {
		if home, err := os.UserHomeDir(); err == nil {
			dirs = append(dirs,
				filepath.Join(home, "."+strings.ToLower(LegacyPythonAppName)),
				filepath.Join(home, "."+strings.ToLower(LegacyV0AppName)),
			)
		}
	}

	var candidates []string
	seen := make(map[string]bool)
	addCandidate := func(p string) {
		if p == "" {
			return
		}
		clean := ExpandPath(p)
		if seen[clean] {
			return
		}
		if info, err := os.Stat(clean); err == nil && !info.IsDir() {
			seen[clean] = true
			candidates = append(candidates, clean)
		}
	}

	for _, dir := range dirs {
		// Check V1 config.json first in case the user moved portfolio.db to OneDrive/Google Drive
		cfgFile := filepath.Join(dir, "config.json")
		if data, err := os.ReadFile(cfgFile); err == nil {
			var v1Cfg struct {
				DBPath string `json:"db_path"`
			}
			if json.Unmarshal(data, &v1Cfg) == nil && v1Cfg.DBPath != "" {
				addCandidate(v1Cfg.DBPath)
			}
		}
		addCandidate(filepath.Join(dir, "portfolio.db"))
	}

	return candidates
}

// DetectCloudSyncFolders returns existing local cloud-drive sync folders (e.g. Google Drive, OneDrive)
// as quick-pick suggestions for the auto-backup destination.
func DetectCloudSyncFolders() []string {
	var raw []string
	home, _ := os.UserHomeDir()

	if runtime.GOOS == "windows" {
		for _, drive := range []string{"G:", "H:", "D:", "E:", "F:"} {
			raw = append(raw, filepath.Join(drive, `\`, "My Drive"))
		}
		if home != "" {
			raw = append(raw,
				filepath.Join(home, "Google Drive"),
				filepath.Join(home, "My Drive"),
			)
		}
		if od := strings.TrimSpace(os.Getenv("OneDrive")); od != "" {
			raw = append(raw, od)
		}
	} else {
		if home != "" {
			cloudStorage := filepath.Join(home, "Library", "CloudStorage")
			if entries, err := os.ReadDir(cloudStorage); err == nil {
				for _, e := range entries {
					if e.IsDir() && (strings.HasPrefix(e.Name(), "GoogleDrive") || strings.HasPrefix(e.Name(), "OneDrive")) {
						myDrive := filepath.Join(cloudStorage, e.Name(), "My Drive")
						if info, err := os.Stat(myDrive); err == nil && info.IsDir() {
							raw = append(raw, myDrive)
						} else {
							raw = append(raw, filepath.Join(cloudStorage, e.Name()))
						}
					}
				}
			}
			raw = append(raw,
				filepath.Join(home, "Google Drive"),
				filepath.Join(home, "OneDrive"),
			)
		}
	}

	var found []string
	seen := make(map[string]bool)
	for _, p := range raw {
		clean := filepath.Clean(p)
		if seen[clean] {
			continue
		}
		if info, err := os.Stat(clean); err == nil && info.IsDir() {
			seen[clean] = true
			found = append(found, clean)
		}
	}
	return found
}
