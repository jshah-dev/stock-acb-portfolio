package autobackup

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"stock-acb-tracker/pkg/config"
	"stock-acb-tracker/pkg/db"
)

func setupManagerTest(t *testing.T) (*db.DB, *Manager, string) {
	t.Helper()
	tempDir := t.TempDir()
	dbPath := filepath.Join(tempDir, "portfolio_v2.db")
	database, err := db.Open(dbPath)
	if err != nil {
		t.Fatalf("failed opening db: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })

	syncDir := filepath.Join(tempDir, "GoogleDriveSync")
	cfg := config.Config{
		DBPath:                    dbPath,
		Theme:                     "dark",
		AutoBackupEnabled:         false,
		AutoBackupDir:             syncDir,
		AutoBackupIntervalMinutes: 30,
		AutoBackupRetentionCount:  config.DefaultAutoBackupRetentionCount,
		AutoBackupOnExit:          true,
	}

	mgr := NewManager(
		func() *db.DB { return database },
		func() config.Config { return cfg },
		func(next config.Config) error {
			cfg = next
			return nil
		},
		nil,
	)

	return database, mgr, syncDir
}

func TestAutoBackup_ToggleAndChangeOnlySnapshots(t *testing.T) {
	database, mgr, syncDir := setupManagerTest(t)

	// 1. Disabled -> RunOnce(false) writes nothing
	if _, err := mgr.RunOnce(false); err != nil {
		t.Fatalf("unexpected error while disabled: %v", err)
	}
	if snaps := ListSnapshots(syncDir); len(snaps) != 0 {
		t.Fatalf("expected 0 snapshots when disabled, got %d", len(snaps))
	}

	// 2. Enable with default retention (10) -> writes initial snapshot immediately
	status, err := mgr.SaveSettings(true, syncDir, 30, 10, true)
	if err != nil {
		t.Fatalf("SaveSettings failed: %v", err)
	}
	if !status.Enabled || status.RetentionCount != 10 || status.SnapshotCount != 1 {
		t.Fatalf("expected enabled with 1/10 snapshot, got %+v", status)
	}

	// 3. Subsequent RunOnce(false) with NO changes -> skips creating duplicate snapshot
	status, err = mgr.RunOnce(false)
	if err != nil {
		t.Fatalf("RunOnce idle failed: %v", err)
	}
	if status.SnapshotCount != 1 {
		t.Fatalf("expected idle RunOnce to skip duplicate snapshot (still 1), got %d", status.SnapshotCount)
	}

	// 4. Simulate app restart (new Manager sharing same config/dir, MutationSeq = 0, no changes) -> SHA-256 skip
	savedCfg := mgr.loadCfg()
	restartedMgr := NewManager(
		func() *db.DB { return database },
		func() config.Config { return savedCfg },
		func(next config.Config) error {
			savedCfg = next
			return nil
		},
		nil,
	)
	status, err = restartedMgr.RunOnce(false)
	if err != nil {
		t.Fatalf("restarted RunOnce failed: %v", err)
	}
	if status.SnapshotCount != 1 {
		t.Fatalf("expected SHA-256 check across restart to skip duplicate snapshot, got %d", status.SnapshotCount)
	}

	// 5. Mutate DB -> RunOnce(false) creates new snapshot
	time.Sleep(5 * time.Millisecond)
	if _, err := database.InsertManualTransaction("ZERODHA_SELF", "INFY", "BUY", 10, decimal.NewFromFloat(1500), "2024-05-01 10:00:00", "new trade"); err != nil {
		t.Fatalf("insert trade failed: %v", err)
	}
	status, err = restartedMgr.RunOnce(false)
	if err != nil {
		t.Fatalf("RunOnce after mutation failed: %v", err)
	}
	if status.SnapshotCount != 2 {
		t.Fatalf("expected 2 snapshots after DB change, got %d", status.SnapshotCount)
	}
}

func TestAutoBackup_RetentionLimitDefault10AndCustomLimit(t *testing.T) {
	database, mgr, syncDir := setupManagerTest(t)

	// Enable with default limit = 10
	if _, err := mgr.SaveSettings(true, syncDir, 30, 10, true); err != nil {
		t.Fatalf("SaveSettings failed: %v", err)
	}

	// Create 12 distinct changes -> should cap at 10 snapshots
	for i := 0; i < 12; i++ {
		time.Sleep(5 * time.Millisecond)
		if _, err := database.InsertManualTransaction("ZERODHA_SELF", "TCS", "BUY", int64(i+1), decimal.NewFromFloat(3500), "2024-05-01 10:00:00", "lot"); err != nil {
			t.Fatalf("insert failed: %v", err)
		}
		if _, err := mgr.RunOnce(false); err != nil {
			t.Fatalf("RunOnce %d failed: %v", i, err)
		}
	}

	snaps := ListSnapshots(syncDir)
	if len(snaps) != 10 {
		t.Fatalf("expected max 10 snapshots retained, got %d", len(snaps))
	}

	// Lower retention limit in UI/settings to 3 -> prunes immediately to 3
	status, err := mgr.SaveSettings(true, syncDir, 30, 3, true)
	if err != nil {
		t.Fatalf("lowering retention failed: %v", err)
	}
	if status.SnapshotCount != 3 {
		t.Fatalf("expected immediate prune to 3 snapshots, got %d", status.SnapshotCount)
	}

	// Ensure snapshots are valid, restorable SQLite databases
	newest := ListSnapshots(syncDir)[2]
	restoredDB, err := db.Open(newest)
	if err != nil {
		t.Fatalf("snapshot %s failed to open as valid SQLite DB: %v", newest, err)
	}
	txs, err := restoredDB.GetAllTransactions("ZERODHA_SELF")
	_ = restoredDB.Close()
	if err != nil || len(txs) != 12 {
		t.Fatalf("expected 12 trades in newest snapshot, got %d (err: %v)", len(txs), err)
	}
}

func TestAutoBackup_UnavailableFolderRecordsErrorCleanly(t *testing.T) {
	_, mgr, _ := setupManagerTest(t)
	tempDir := t.TempDir()
	blockingFile := filepath.Join(tempDir, "not_a_folder")
	if err := os.WriteFile(blockingFile, []byte("x"), 0644); err != nil {
		t.Fatalf("failed creating blocking file: %v", err)
	}

	if _, err := mgr.SaveSettings(true, blockingFile, 30, 10, true); err == nil {
		t.Fatalf("expected error when backup destination is a file, got nil")
	}
}
