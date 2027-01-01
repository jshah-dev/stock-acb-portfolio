package autobackup

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"stock-acb-tracker/pkg/config"
	"stock-acb-tracker/pkg/db"
)

const (
	FilePrefix = "portfolio_auto_backup_"
	FileSuffix = ".db"
)

// Status describes both persisted auto-backup settings and live runtime state.
type Status struct {
	Enabled         bool     `json:"enabled"`
	BackupDir       string   `json:"backup_dir"`
	IntervalMinutes int      `json:"interval_minutes"`
	RetentionCount  int      `json:"retention_count"`
	BackupOnExit    bool     `json:"backup_on_exit"`
	LastBackupAt    string   `json:"last_backup_at"`
	LastBackupPath  string   `json:"last_backup_path"`
	SnapshotCount   int      `json:"snapshot_count"`
	LastError       string   `json:"last_error,omitempty"`
	SuggestedDirs   []string `json:"suggested_dirs"`
}

// Manager runs optional periodic snapshots to a user-selected local/cloud-sync folder.
type Manager struct {
	dbProvider func() *db.DB
	loadCfg    func() config.Config
	saveCfg    func(config.Config) error
	emitStatus func(Status)

	mu             sync.Mutex
	runMu          sync.Mutex
	resetCh        chan struct{}
	cancel         context.CancelFunc
	checkedOnce    bool
	lastCheckedSeq int64
	lastBackupPath string
	lastError      string
}

// NewManager creates an AutoBackup Manager wired to DB/config providers.
func NewManager(
	dbProvider func() *db.DB,
	loadCfg func() config.Config,
	saveCfg func(config.Config) error,
	emitStatus func(Status),
) *Manager {
	return &Manager{
		dbProvider: dbProvider,
		loadCfg:    loadCfg,
		saveCfg:    saveCfg,
		emitStatus: emitStatus,
		resetCh:    make(chan struct{}, 1),
	}
}

// Start launches the background periodic backup loop until Stop is called.
func (m *Manager) Start(parentCtx context.Context) {
	m.mu.Lock()
	if m.cancel != nil {
		m.cancel()
	}
	ctx, cancel := context.WithCancel(parentCtx)
	m.cancel = cancel
	m.mu.Unlock()

	go m.loop(ctx)
}

// Stop stops the periodic loop and optionally creates one final change-only backup on exit.
func (m *Manager) Stop() {
	m.mu.Lock()
	cancel := m.cancel
	m.cancel = nil
	m.mu.Unlock()

	if cancel != nil {
		cancel()
	}

	cfg := m.loadCfg()
	if cfg.AutoBackupEnabled && cfg.AutoBackupOnExit && strings.TrimSpace(cfg.AutoBackupDir) != "" {
		_, _ = m.RunOnce(false)
	}
}

func (m *Manager) loop(ctx context.Context) {
	for {
		cfg := m.loadCfg()
		interval := time.Duration(cfg.AutoBackupIntervalMinutes) * time.Minute
		if interval < time.Minute {
			interval = time.Duration(config.DefaultAutoBackupIntervalMinutes) * time.Minute
		}

		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-m.resetCh:
			timer.Stop()
			continue
		case <-timer.C:
			if cfg.AutoBackupEnabled && strings.TrimSpace(cfg.AutoBackupDir) != "" {
				_, _ = m.RunOnce(false)
			}
		}
	}
}

// GetStatus returns the current settings, snapshot count, and last backup result.
func (m *Manager) GetStatus() Status {
	cfg := m.loadCfg()

	m.mu.Lock()
	lastPath := m.lastBackupPath
	lastErr := m.lastError
	m.mu.Unlock()

	snapCount := 0
	newestPath := ""
	if strings.TrimSpace(cfg.AutoBackupDir) != "" {
		files := ListSnapshots(cfg.AutoBackupDir)
		snapCount = len(files)
		if snapCount > 0 {
			newestPath = files[snapCount-1]
		}
	}
	if lastPath == "" {
		lastPath = newestPath
	}

	return Status{
		Enabled:         cfg.AutoBackupEnabled,
		BackupDir:       cfg.AutoBackupDir,
		IntervalMinutes: cfg.AutoBackupIntervalMinutes,
		RetentionCount:  cfg.AutoBackupRetentionCount,
		BackupOnExit:    cfg.AutoBackupOnExit,
		LastBackupAt:    cfg.LastAutoBackupAt,
		LastBackupPath:  lastPath,
		SnapshotCount:   snapCount,
		LastError:       lastErr,
		SuggestedDirs:   config.DetectCloudSyncFolders(),
	}
}

// SaveSettings validates and persists auto-backup preferences, updates the live scheduler,
// prunes snapshots if the retention limit was lowered, and runs an initial change-only snapshot if enabled.
func (m *Manager) SaveSettings(enabled bool, backupDir string, intervalMinutes int, retentionCount int, backupOnExit bool) (Status, error) {
	if intervalMinutes < 1 {
		return m.GetStatus(), fmt.Errorf("backup interval must be at least 1 minute")
	}
	if retentionCount < 1 {
		return m.GetStatus(), fmt.Errorf("snapshot limit must be at least 1")
	}

	expandedDir := config.ExpandPath(backupDir)
	if enabled && expandedDir == "" {
		return m.GetStatus(), fmt.Errorf("please select a destination folder before enabling automatic backups")
	}

	if expandedDir != "" {
		if err := os.MkdirAll(expandedDir, 0755); err != nil {
			return m.GetStatus(), fmt.Errorf("cannot access backup folder %q: %w", expandedDir, err)
		}
	}

	cfg := m.loadCfg()
	dirChanged := cfg.AutoBackupDir != expandedDir
	cfg.AutoBackupEnabled = enabled
	cfg.AutoBackupDir = expandedDir
	cfg.AutoBackupIntervalMinutes = intervalMinutes
	cfg.AutoBackupRetentionCount = retentionCount
	cfg.AutoBackupOnExit = backupOnExit
	if dirChanged {
		cfg.LastAutoBackupSHA256 = ""
	}

	if err := m.saveCfg(cfg); err != nil {
		return m.GetStatus(), fmt.Errorf("failed to save auto-backup settings: %w", err)
	}

	m.mu.Lock()
	if dirChanged {
		m.checkedOnce = false
		m.lastCheckedSeq = 0
		m.lastBackupPath = ""
	}
	m.lastError = ""
	m.mu.Unlock()

	if expandedDir != "" {
		_ = db.PruneMatchingBackups(expandedDir, FilePrefix, FileSuffix, retentionCount)
	}

	select {
	case m.resetCh <- struct{}{}:
	default:
	}

	if enabled {
		_, _ = m.RunOnce(false)
	}

	status := m.GetStatus()
	m.notify(status)
	return status, nil
}

// RunOnce creates an atomic snapshot in the configured folder if data changed (or if force is true),
// then enforces the configured retention limit by deleting oldest snapshots.
func (m *Manager) RunOnce(force bool) (Status, error) {
	m.runMu.Lock()
	defer m.runMu.Unlock()

	cfg := m.loadCfg()
	database := m.dbProvider()
	if database == nil || database.DB == nil {
		err := fmt.Errorf("database is not open")
		m.setError(err.Error())
		return m.GetStatus(), err
	}

	targetDir := strings.TrimSpace(cfg.AutoBackupDir)
	if targetDir == "" {
		err := fmt.Errorf("auto-backup folder is not configured")
		m.setError(err.Error())
		return m.GetStatus(), err
	}
	if !force && !cfg.AutoBackupEnabled {
		return m.GetStatus(), nil
	}

	if err := os.MkdirAll(targetDir, 0755); err != nil {
		msg := fmt.Sprintf("backup folder unavailable (%s): %v", targetDir, err)
		m.setError(msg)
		status := m.GetStatus()
		m.notify(status)
		return status, fmt.Errorf("%s", msg)
	}

	existing := ListSnapshots(targetDir)
	currentSeq := database.MutationSeq()

	m.mu.Lock()
	checkedOnce := m.checkedOnce
	lastSeq := m.lastCheckedSeq
	m.mu.Unlock()

	// Stage 1 (in-memory): skip immediately with zero disk I/O if no writes occurred this session
	if !force && len(existing) > 0 && checkedOnce && currentSeq == lastSeq {
		return m.GetStatus(), nil
	}

	// Export atomic snapshot to a staging file in targetDir so Google Drive never sees partial writes
	stagingPath := filepath.Join(targetDir, ".portfolio_auto_backup_staging.db.tmp")
	_ = os.Remove(stagingPath)
	if err := database.Backup(stagingPath); err != nil {
		_ = os.Remove(stagingPath)
		msg := fmt.Sprintf("failed writing snapshot: %v", err)
		m.setError(msg)
		status := m.GetStatus()
		m.notify(status)
		return status, fmt.Errorf("%s", msg)
	}

	hash, hashErr := fileSHA256(stagingPath)
	if hashErr != nil {
		_ = os.Remove(stagingPath)
		msg := fmt.Sprintf("failed hashing snapshot: %v", hashErr)
		m.setError(msg)
		status := m.GetStatus()
		m.notify(status)
		return status, fmt.Errorf("%s", msg)
	}

	// Stage 2 (content-hash): skip across restarts if DB content is byte-identical to last snapshot
	if !force && len(existing) > 0 && cfg.LastAutoBackupSHA256 != "" && hash == cfg.LastAutoBackupSHA256 {
		_ = os.Remove(stagingPath)
		m.mu.Lock()
		m.checkedOnce = true
		m.lastCheckedSeq = currentSeq
		m.lastError = ""
		m.mu.Unlock()
		return m.GetStatus(), nil
	}

	timestamp := strings.ReplaceAll(time.Now().Format("20060102_150405.000"), ".", "_")
	destPath := filepath.Join(targetDir, FilePrefix+timestamp+FileSuffix)
	for suffix := 1; ; suffix++ {
		if _, statErr := os.Stat(destPath); os.IsNotExist(statErr) {
			break
		}
		destPath = filepath.Join(targetDir, fmt.Sprintf("%s%s_%d%s", FilePrefix, timestamp, suffix, FileSuffix))
	}
	if err := os.Rename(stagingPath, destPath); err != nil {
		_ = os.Remove(stagingPath)
		msg := fmt.Sprintf("failed finalizing snapshot: %v", err)
		m.setError(msg)
		status := m.GetStatus()
		m.notify(status)
		return status, fmt.Errorf("%s", msg)
	}

	if err := db.PruneMatchingBackups(targetDir, FilePrefix, FileSuffix, cfg.AutoBackupRetentionCount); err != nil {
		msg := fmt.Sprintf("snapshot saved, but failed pruning old backups: %v", err)
		m.setError(msg)
	} else {
		m.setError("")
	}

	cfg.LastAutoBackupAt = time.Now().Format("2006-01-02 15:04:05")
	cfg.LastAutoBackupSHA256 = hash
	_ = m.saveCfg(cfg)

	m.mu.Lock()
	m.checkedOnce = true
	m.lastCheckedSeq = currentSeq
	m.lastBackupPath = destPath
	m.mu.Unlock()

	status := m.GetStatus()
	m.notify(status)
	return status, nil
}

func (m *Manager) setError(msg string) {
	m.mu.Lock()
	m.lastError = msg
	m.mu.Unlock()
}

func (m *Manager) notify(status Status) {
	if m.emitStatus != nil {
		m.emitStatus(status)
	}
}

// ListSnapshots returns existing auto-backup files in dir sorted oldest to newest.
func ListSnapshots(dir string) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var infos []os.FileInfo
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasPrefix(entry.Name(), FilePrefix) && strings.HasSuffix(entry.Name(), FileSuffix) {
			if info, err := entry.Info(); err == nil {
				infos = append(infos, info)
			}
		}
	}
	sort.Slice(infos, func(i, j int) bool {
		if !infos[i].ModTime().Equal(infos[j].ModTime()) {
			return infos[i].ModTime().Before(infos[j].ModTime())
		}
		return infos[i].Name() < infos[j].Name()
	})
	paths := make([]string, 0, len(infos))
	for _, info := range infos {
		paths = append(paths, filepath.Join(dir, info.Name()))
	}
	return paths
}

func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
