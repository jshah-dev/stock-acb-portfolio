package config

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestExpandPathAndSaveLoadConfig(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatalf("failed to get home dir: %v", err)
	}

	expanded := ExpandPath("~/Documents/portfolio_v2.db")
	expected := filepath.Join(home, "Documents", "portfolio_v2.db")
	if expanded != expected {
		t.Fatalf("expected %q, got %q", expected, expanded)
	}
}

func TestDiscoverLegacyPythonDBs(t *testing.T) {
	tempHome := t.TempDir()
	if runtime.GOOS == "windows" {
		t.Setenv("LOCALAPPDATA", tempHome)
	} else {
		t.Setenv("HOME", tempHome)
	}

	var legacyDir string
	if runtime.GOOS == "windows" {
		legacyDir = filepath.Join(tempHome, LegacyPythonAppName)
	} else {
		legacyDir = filepath.Join(tempHome, ".stockacbportfoliotracker")
	}

	customCloudDir := filepath.Join(tempHome, "OneDrive", "Portfolio")
	if err := os.MkdirAll(legacyDir, 0755); err != nil {
		t.Fatalf("failed creating legacy dir: %v", err)
	}
	if err := os.MkdirAll(customCloudDir, 0755); err != nil {
		t.Fatalf("failed creating cloud dir: %v", err)
	}

	customDB := filepath.Join(customCloudDir, "portfolio.db")
	defaultDB := filepath.Join(legacyDir, "portfolio.db")
	if err := os.WriteFile(customDB, []byte("sqlite"), 0644); err != nil {
		t.Fatalf("failed writing custom db stub: %v", err)
	}
	if err := os.WriteFile(defaultDB, []byte("sqlite"), 0644); err != nil {
		t.Fatalf("failed writing default db stub: %v", err)
	}

	cfgPath := filepath.Join(legacyDir, "config.json")
	if err := os.WriteFile(cfgPath, []byte(`{"db_path":"`+filepath.ToSlash(customDB)+`"}`), 0644); err != nil {
		t.Fatalf("failed writing v1 config.json: %v", err)
	}

	found := DiscoverLegacyPythonDBs()
	if len(found) != 2 {
		t.Fatalf("expected 2 discovered legacy DBs, got %d: %+v", len(found), found)
	}
	if found[0] != customDB {
		t.Fatalf("expected custom cloud DB %q first, got %q", customDB, found[0])
	}
	if found[1] != defaultDB {
		t.Fatalf("expected default legacy DB %q second, got %q", defaultDB, found[1])
	}
}

func TestAutoBackupConfigDefaultsAndRoundTrip(t *testing.T) {
	tempHome := t.TempDir()
	if runtime.GOOS == "windows" {
		t.Setenv("LOCALAPPDATA", tempHome)
	} else {
		t.Setenv("HOME", tempHome)
	}

	// Missing config.json -> normalized defaults
	cfg := LoadConfig()
	if cfg.AutoBackupEnabled {
		t.Fatalf("expected AutoBackupEnabled to default to false")
	}
	if cfg.AutoBackupIntervalMinutes != DefaultAutoBackupIntervalMinutes {
		t.Fatalf("expected default interval %d, got %d", DefaultAutoBackupIntervalMinutes, cfg.AutoBackupIntervalMinutes)
	}
	if cfg.AutoBackupRetentionCount != DefaultAutoBackupRetentionCount {
		t.Fatalf("expected default retention %d, got %d", DefaultAutoBackupRetentionCount, cfg.AutoBackupRetentionCount)
	}

	syncDir := filepath.Join(tempHome, "Google Drive", "StockACB Backups")
	cfg.AutoBackupEnabled = true
	cfg.AutoBackupDir = syncDir
	cfg.AutoBackupIntervalMinutes = 15
	cfg.AutoBackupRetentionCount = 12
	cfg.AutoBackupOnExit = true
	cfg.LastAutoBackupSHA256 = "abc123"

	if err := SaveConfig(cfg); err != nil {
		t.Fatalf("SaveConfig failed: %v", err)
	}

	loaded := LoadConfig()
	if !loaded.AutoBackupEnabled || loaded.AutoBackupDir != syncDir || loaded.AutoBackupIntervalMinutes != 15 || loaded.AutoBackupRetentionCount != 12 || !loaded.AutoBackupOnExit || loaded.LastAutoBackupSHA256 != "abc123" {
		t.Fatalf("unexpected reloaded config: %+v", loaded)
	}
}
