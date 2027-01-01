import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { AutoBackupStatus } from '../types/models';
import { ResizableModal } from './ui/ResizableModal';
import {
  Database,
  X,
  FolderOpen,
  Download,
  Upload,
  Copy,
  Check,
  AlertTriangle,
  HardDrive,
  FileCheck2,
  Clock,
  TrendingUp,
  Coins,
  Scale,
  Users,
  Cloud,
  RefreshCw,
  Save,
} from 'lucide-react';

export const DatabaseModal: React.FC = () => {
  const { isDatabaseOpen, setIsDatabaseOpen } = useStore();
  const queryClient = useQueryClient();

  const [copied, setCopied] = useState(false);
  const [backupToast, setBackupToast] = useState<{ path: string } | null>(null);
  const [restoreToast, setRestoreToast] = useState<{ path: string } | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto-backup local form state
  const [abEnabled, setAbEnabled] = useState(false);
  const [abDir, setAbDir] = useState('');
  const [abInterval, setAbInterval] = useState(30);
  const [abRetention, setAbRetention] = useState(10);
  const [abOnExit, setAbOnExit] = useState(true);
  const [abDirty, setAbDirty] = useState(false);
  const [abToast, setAbToast] = useState<string | null>(null);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDatabaseOpen) {
        setIsDatabaseOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDatabaseOpen, setIsDatabaseOpen]);

  const { data: dbInfo, refetch } = useQuery({
    queryKey: ['dbInfo'],
    queryFn: () => api.getDatabaseInfo(),
    enabled: isDatabaseOpen,
  });

  const { data: autoBackupStatus, refetch: refetchAutoBackup } = useQuery({
    queryKey: ['autoBackupStatus'],
    queryFn: () => api.getAutoBackupStatus(),
    enabled: isDatabaseOpen,
  });

  useEffect(() => {
    if (autoBackupStatus && !abDirty) {
      setAbEnabled(autoBackupStatus.enabled);
      setAbDir(autoBackupStatus.backup_dir || '');
      setAbInterval(autoBackupStatus.interval_minutes || 30);
      setAbRetention(autoBackupStatus.retention_count || 10);
      setAbOnExit(autoBackupStatus.backup_on_exit);
    }
  }, [autoBackupStatus, abDirty]);

  useEffect(() => {
    if (!isDatabaseOpen) return;
    return api.onAutoBackupStatus((status: AutoBackupStatus) => {
      queryClient.setQueryData(['autoBackupStatus'], status);
    });
  }, [isDatabaseOpen, queryClient]);

  const saveAutoBackupMutation = useMutation({
    mutationFn: (params: {
      enabled: boolean;
      backupDir: string;
      intervalMinutes: number;
      retentionCount: number;
      backupOnExit: boolean;
    }) =>
      api.saveAutoBackupSettings(
        params.enabled,
        params.backupDir,
        params.intervalMinutes,
        params.retentionCount,
        params.backupOnExit,
      ),
    onSuccess: (status) => {
      queryClient.setQueryData(['autoBackupStatus'], status);
      setAbEnabled(status.enabled);
      setAbDir(status.backup_dir || '');
      setAbInterval(status.interval_minutes || 30);
      setAbRetention(status.retention_count || 10);
      setAbOnExit(status.backup_on_exit);
      setAbDirty(false);
      setErrorMsg(null);
      setAbToast(status.enabled ? 'Cloud-folder auto-backup saved & active.' : 'Cloud-folder auto-backup paused.');
      setTimeout(() => setAbToast(null), 3500);
    },
    onError: (err: any) => {
      setErrorMsg(err?.message || String(err));
    },
  });

  const triggerAutoBackupMutation = useMutation({
    mutationFn: () => api.triggerAutoBackupNow(),
    onSuccess: (status) => {
      queryClient.setQueryData(['autoBackupStatus'], status);
      setErrorMsg(null);
      setAbToast(`Snapshot saved (${status.snapshot_count}/${status.retention_count} kept).`);
      setTimeout(() => setAbToast(null), 3500);
      refetchAutoBackup();
    },
    onError: (err: any) => {
      setErrorMsg(`Cloud backup failed: ${err?.message || String(err)}`);
    },
  });

  const handleBrowseBackupDir = async () => {
    try {
      const selected = await api.selectBackupDirectory();
      if (selected && selected.trim()) {
        setAbDir(selected.trim());
        setAbDirty(true);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to select folder');
    }
  };

  const handleToggleAutoBackup = () => {
    const nextEnabled = !abEnabled;
    if (nextEnabled && !abDir.trim()) {
      setAbEnabled(true);
      setAbDirty(true);
      setErrorMsg('Select your Google Drive or sync folder below, then click Save Settings.');
      return;
    }
    setAbEnabled(nextEnabled);
    saveAutoBackupMutation.mutate({
      enabled: nextEnabled,
      backupDir: abDir.trim(),
      intervalMinutes: Math.max(1, abInterval || 30),
      retentionCount: Math.max(1, abRetention || 10),
      backupOnExit: abOnExit,
    });
  };

  const backupMutation = useMutation({
    mutationFn: () => api.backupDatabase(),
    onSuccess: (savedPath) => {
      if (savedPath && savedPath.trim()) {
        setBackupToast({ path: savedPath.trim() });
        setErrorMsg(null);
      }
    },
    onError: (err: any) => {
      setErrorMsg(`Backup failed: ${err.message || err}`);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => api.restoreDatabase(),
    onSuccess: (restoredPath) => {
      if (restoredPath && restoredPath.trim()) {
        setRestoreToast({ path: restoredPath.trim() });
        setConfirmRestore(false);
        setErrorMsg(null);
        // Refresh all query caches
        queryClient.invalidateQueries();
        refetch();
      }
    },
    onError: (err: any) => {
      setErrorMsg(`Restore failed: ${err.message || err}`);
      setConfirmRestore(false);
    },
  });

  if (!isDatabaseOpen) return null;

  const handleCopyPath = () => {
    if (dbInfo?.path) {
      navigator.clipboard.writeText(dbInfo.path);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <ResizableModal
      defaultWidth={760}
      defaultHeight={660}
      minWidth={480}
      minHeight={380}
      storageKey="modal_database"
      className="animate-in fade-in"
      onBackdropClick={() => setIsDatabaseOpen(false)}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Database Location & Backups
              </h3>
              <p className="text-xs text-slate-400">
                Inspect local SQLite storage, create atomic snapshots, or restore backups
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsDatabaseOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 min-h-0 p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Active Database Card */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-cyan-400" />
                Active SQLite Storage File
              </span>
              {dbInfo && (
                <div className="flex items-center gap-2">
                  {dbInfo.schema_version !== undefined && (
                    <span className="text-[11px] bg-cyan-950/70 text-cyan-300 border border-cyan-800/60 px-2 py-0.5 rounded font-mono font-medium">
                      Schema v{dbInfo.schema_version}
                    </span>
                  )}
                  <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono font-medium">
                    {dbInfo.file_size}
                  </span>
                  <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" />
                    {dbInfo.last_modified}
                  </span>
                </div>
              )}
            </div>

            {/* Path Box */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={dbInfo?.path || 'Loading database path...'}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-300 font-mono select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyPath}
                className="h-9 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
                title="Copy database path"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => dbInfo?.path && api.revealInFinder(dbInfo.path)}
                className="h-9 px-3 bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-800/80 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
                title="Reveal database in file manager"
              >
                <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                Open Folder
              </button>
            </div>

            {/* Row Counts Metric Grid */}
            {dbInfo && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
                <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2">
                  <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                    <Users className="w-3 h-3 text-cyan-400" /> Accounts
                  </div>
                  <div className="text-sm font-bold text-white font-mono mt-0.5">{dbInfo.accounts_count}</div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2">
                  <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                    <TrendingUp className="w-3 h-3 text-emerald-400" /> Trades
                  </div>
                  <div className="text-sm font-bold text-white font-mono mt-0.5">{dbInfo.trades_count}</div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2">
                  <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                    <Coins className="w-3 h-3 text-amber-400" /> Dividends
                  </div>
                  <div className="text-sm font-bold text-white font-mono mt-0.5">{dbInfo.dividends_count}</div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800/80 rounded-lg p-2">
                  <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
                    <Scale className="w-3 h-3 text-purple-400" /> Adjustments
                  </div>
                  <div className="text-sm font-bold text-white font-mono mt-0.5">{dbInfo.adjustments_count}</div>
                </div>
              </div>
            )}
          </div>

          {/* Backup Action Card */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-emerald-400" />
                  Manual Live Backup
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Export an atomic snapshot of your complete portfolio database to an external drive, Google Drive,
                  OneDrive, or local folder.
                </p>
              </div>
              <button
                type="button"
                onClick={() => backupMutation.mutate()}
                disabled={backupMutation.isPending}
                className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm transition-colors shrink-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {backupMutation.isPending ? 'Backing Up...' : 'Backup Database Now'}
              </button>
            </div>

            {/* Backup Success Toast */}
            {backupToast && (
              <div className="bg-emerald-950/50 border border-emerald-800/80 rounded-lg p-2.5 flex items-center justify-between gap-3 text-xs text-emerald-300">
                <div className="flex items-center gap-2 truncate">
                  <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">Saved to: <strong>{backupToast.path}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => api.revealInFinder(backupToast.path)}
                  className="px-2 py-0.5 bg-emerald-800 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold transition-colors shrink-0"
                >
                  Open Folder
                </button>
              </div>
            )}
          </div>

          {/* Restore Action Card */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-amber-400" />
                  Restore from Backup Snapshot
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Overwrite active database with a selected <code className="text-amber-300">.db</code> backup. A safety backup
                  of your current state will be created automatically before restoring.
                </p>
              </div>

              {!confirmRestore ? (
                <button
                  type="button"
                  onClick={() => setConfirmRestore(true)}
                  className="h-8 px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs rounded-lg flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  Restore...
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => restoreMutation.mutate()}
                    disabled={restoreMutation.isPending}
                    className="h-8 px-3 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-lg flex items-center gap-1 shadow-sm transition-colors"
                  >
                    Confirm Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(false)}
                    className="h-8 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Restore Success Toast */}
            {restoreToast && (
              <div className="bg-emerald-950/50 border border-emerald-800/80 rounded-lg p-2.5 flex items-center justify-between gap-3 text-xs text-emerald-300">
                <div className="flex items-center gap-2 truncate">
                  <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">Restored successfully from: <strong>{restoreToast.path}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => api.revealInFinder(restoreToast.path)}
                  className="px-2 py-0.5 bg-emerald-800 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold transition-colors shrink-0"
                >
                  Open Folder
                </button>
              </div>
            )}
          </div>

          {/* Periodic Cloud-Folder Sync Backup Card */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-cyan-400" />
                  Automatic Cloud-Folder Sync Backup (Optional)
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Periodically exports a single-file snapshot to your local Google Drive / OneDrive folder while the app
                  is open—only when data changes—and removes the oldest snapshots once your limit is reached.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={abEnabled}
                onClick={handleToggleAutoBackup}
                disabled={saveAutoBackupMutation.isPending}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                  abEnabled ? 'bg-emerald-600' : 'bg-slate-700'
                }`}
                title={abEnabled ? 'Disable automatic cloud-folder backup' : 'Enable automatic cloud-folder backup'}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    abEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Destination Folder */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-slate-400 block">
                Google Drive / Sync Destination Folder
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={abDir}
                  onChange={(e) => {
                    setAbDir(e.target.value);
                    setAbDirty(true);
                  }}
                  placeholder="e.g. G:\My Drive\StockACB Backups"
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={handleBrowseBackupDir}
                  className="h-8 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  Browse...
                </button>
                {abDir.trim() && (
                  <button
                    type="button"
                    onClick={() => api.revealInFinder(autoBackupStatus?.last_backup_path || abDir)}
                    className="h-8 px-2.5 bg-cyan-950 hover:bg-cyan-900 text-cyan-300 border border-cyan-800/80 rounded-lg text-xs font-medium shrink-0"
                    title="Open backup folder"
                  >
                    Open
                  </button>
                )}
              </div>

              {autoBackupStatus?.suggested_dirs && autoBackupStatus.suggested_dirs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-slate-500">Detected:</span>
                  {autoBackupStatus.suggested_dirs.map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => {
                        const suggestedTarget = `${dir.replace(/[\\/]+$/, '')}${dir.includes('\\') ? '\\' : '/'}StockACB Backups`;
                        setAbDir(suggestedTarget);
                        setAbDirty(true);
                      }}
                      className="text-[11px] font-mono bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800 px-2 py-0.5 rounded truncate max-w-xs"
                      title={`Use ${dir}`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Interval & Retention Limit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1">
                  Check Interval (When App Open)
                </label>
                <select
                  value={abInterval}
                  onChange={(e) => {
                    setAbInterval(Number(e.target.value));
                    setAbDirty(true);
                  }}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value={15}>Every 15 minutes</option>
                  <option value={30}>Every 30 minutes (Default)</option>
                  <option value={60}>Every 1 hour</option>
                  <option value={240}>Every 4 hours</option>
                  <option value={1440}>Every 24 hours</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1">
                  Max Snapshots to Keep (Default: 10)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={abRetention}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setAbRetention(Number.isNaN(val) ? 1 : Math.max(1, Math.min(100, val)));
                      setAbDirty(true);
                    }}
                    className="w-20 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  />
                  {[5, 10, 20, 30].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setAbRetention(preset);
                        setAbDirty(true);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors ${
                        abRetention === preset
                          ? 'bg-cyan-950 text-cyan-300 border-cyan-700'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Backup on Exit */}
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={abOnExit}
                onChange={(e) => {
                  setAbOnExit(e.target.checked);
                  setAbDirty(true);
                }}
                className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
              />
              Also backup automatically when closing the app (if changes were made)
            </label>

            {/* Status & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
              <div className="text-[11px] text-slate-400 space-y-0.5">
                <div>
                  Snapshots:{' '}
                  <span className="font-mono text-slate-200">
                    {autoBackupStatus?.snapshot_count ?? 0} / {abRetention}
                  </span>
                  {autoBackupStatus?.last_backup_at && (
                    <span className="ml-2 text-slate-500">
                      • Last: <span className="font-mono text-slate-300">{autoBackupStatus.last_backup_at}</span>
                    </span>
                  )}
                </div>
                {autoBackupStatus?.last_error && (
                  <div className="text-amber-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-sm">{autoBackupStatus.last_error}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {abDir.trim() && (
                  <button
                    type="button"
                    onClick={() => triggerAutoBackupMutation.mutate()}
                    disabled={triggerAutoBackupMutation.isPending || abDirty}
                    title={abDirty ? 'Save settings before triggering manual snapshot' : 'Write a snapshot immediately'}
                    className="h-8 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${triggerAutoBackupMutation.isPending ? 'animate-spin' : ''}`} />
                    Backup Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    saveAutoBackupMutation.mutate({
                      enabled: abEnabled,
                      backupDir: abDir.trim(),
                      intervalMinutes: Math.max(1, abInterval || 30),
                      retentionCount: Math.max(1, abRetention || 10),
                      backupOnExit: abOnExit,
                    })
                  }
                  disabled={saveAutoBackupMutation.isPending}
                  className={`h-8 px-3.5 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                    abDirty
                      ? 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  {saveAutoBackupMutation.isPending ? 'Saving...' : abDirty ? 'Save Settings' : 'Saved'}
                </button>
              </div>
            </div>

            {abToast && (
              <div className="bg-emerald-950/50 border border-emerald-800/80 rounded-lg p-2 text-xs text-emerald-300 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{abToast}</span>
              </div>
            )}
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="bg-rose-950/50 border border-rose-900 rounded-lg p-3 text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 pr-8 bg-slate-950/80 border-t border-slate-800 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => setIsDatabaseOpen(false)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
    </ResizableModal>
  );
};
