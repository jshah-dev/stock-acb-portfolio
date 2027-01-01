import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { MigrationPreview, MigrationResult } from '../types/models';
import { ResizableModal } from './ui/ResizableModal';
import { Database, ShieldCheck, CheckCircle2, AlertCircle, X, ArrowRight, Loader2, FolderOpen } from 'lucide-react';

const formatError = (err: unknown, fallback: string): string => {
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string') {
    return (err as any).message || fallback;
  }
  return fallback;
};

export const PythonMigratorModal: React.FC = () => {
  const { isMigratorOpen, setIsMigratorOpen } = useStore();
  const queryClient = useQueryClient();

  const { data: startupStatus } = useQuery({
    queryKey: ['startupStatus'],
    queryFn: () => api.getStartupStatus(),
    enabled: isMigratorOpen,
  });

  const [dbPath, setDbPath] = useState('');
  const [preview, setPreview] = useState<MigrationPreview | null>(null);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isBrowsing, setIsBrowsing] = useState(false);
  const initializedForOpenRef = useRef(false);

  // Reset stale migration result/errors when reopening modal so a new file can be chosen
  useEffect(() => {
    if (!isMigratorOpen) {
      initializedForOpenRef.current = false;
      return;
    }
    setResult(null);
    setErrorMsg('');
  }, [isMigratorOpen]);

  // Pre-fill default V1 DB path once per modal open (without overriding manual clearing)
  useEffect(() => {
    if (!isMigratorOpen || !startupStatus || initializedForOpenRef.current) return;
    initializedForOpenRef.current = true;
    const detected = startupStatus.legacy_dbs_found?.[0];
    setDbPath(detected || startupStatus.default_legacy_path || '');
  }, [isMigratorOpen, startupStatus]);

  const inspectMutation = useMutation({
    mutationFn: (path: string) => api.inspectPythonDB(path),
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      setErrorMsg('');
    },
    onError: (err: unknown) => {
      setErrorMsg(formatError(err, 'Could not locate or open Python database.'));
      setPreview(null);
    },
  });

  const migrateMutation = useMutation({
    mutationFn: (path: string) => api.migrateFromPython(path),
    onSuccess: (data) => {
      setResult(data);
      queryClient.invalidateQueries();
    },
    onError: (err: unknown) => {
      setErrorMsg(formatError(err, 'Migration encountered an error.'));
    },
  });

  const handleBrowseFile = async () => {
    if (isBrowsing) return;
    setIsBrowsing(true);
    try {
      const selected = await api.selectFile('Select Python portfolio.db File', 'database');
      if (selected && selected.trim()) {
        const trimmed = selected.trim();
        setDbPath(trimmed);
        setPreview(null);
        setResult(null);
        setErrorMsg('');
        inspectMutation.mutate(trimmed);
      }
    } catch (err: unknown) {
      setErrorMsg(formatError(err, 'Failed to select file'));
    } finally {
      setIsBrowsing(false);
    }
  };

  if (!isMigratorOpen) return null;

  return (
    <ResizableModal
      defaultWidth={640}
      defaultHeight={540}
      minWidth={440}
      minHeight={340}
      storageKey="modal_migrator"
      onBackdropClick={() => setIsMigratorOpen(false)}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                1-Click Import from V1 Portfolio Database
              </h3>
              <p className="text-xs text-slate-400">
                Zero data loss, zero overwrite guarantee with read-only extraction from V1 database
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsMigratorOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Safety Guarantee Notice */}
          <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3 flex items-start gap-2.5 text-emerald-200">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold block text-emerald-300">
                Zero-Corruption Guarantee
              </strong>
              Your version v1 <code className="bg-slate-950/80 px-1 py-0.5 rounded text-emerald-400">portfolio.db</code> is
              opened strictly in <strong>read-only mode</strong> (?mode=ro). The Go application never modifies or deletes your
              original files. A safety snapshot copy is automatically archived before ingestion.
            </div>
          </div>

          {/* Database Path Input */}
          <div>
            <label className="text-slate-300 font-semibold block mb-1.5">
              Source V1 SQLite Database Path
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={dbPath}
                onChange={(e) => setDbPath(e.target.value)}
                placeholder={startupStatus?.default_legacy_path || '/path/to/portfolio.db'}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleBrowseFile}
                disabled={isBrowsing}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                title="Browse file from system"
              >
                {isBrowsing ? <Loader2 className="w-4 h-4 text-amber-400 animate-spin" /> : <FolderOpen className="w-4 h-4 text-amber-400" />}
                Browse...
              </button>
              <button
                onClick={() => inspectMutation.mutate(dbPath)}
                disabled={inspectMutation.isPending || !dbPath.trim()}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {inspectMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Scan File'}
              </button>
            </div>
            {startupStatus?.legacy_dbs_found && startupStatus.legacy_dbs_found.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Detected V1 DBs:</span>
                {startupStatus.legacy_dbs_found.map((candidate) => (
                  <button
                    key={candidate}
                    type="button"
                    onClick={() => {
                      setDbPath(candidate);
                      inspectMutation.mutate(candidate);
                    }}
                    className="text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-amber-300 px-2 py-0.5 rounded border border-slate-700 truncate max-w-full"
                    title={candidate}
                  >
                    {candidate}
                  </button>
                ))}
              </div>
            )}
            {errorMsg && (
              <div className="mt-2 text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" />
                {errorMsg}
              </div>
            )}
          </div>

          {/* Preview Card */}
          {preview && !result && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="text-slate-300 font-semibold flex items-center justify-between">
                <span>Database Content Preview</span>
                <span className="text-[11px] text-emerald-400 font-normal">Valid SQLite schema detected</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">Accounts</div>
                  <div className="text-lg font-bold text-white">{preview.accounts_count}</div>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">Transactions</div>
                  <div className="text-lg font-bold text-white">{preview.trades_count}</div>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">Dividends</div>
                  <div className="text-lg font-bold text-white">{preview.dividends_count}</div>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">Symbol Mappings</div>
                  <div className="text-lg font-bold text-white">{preview.mappings_count}</div>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">P&L Adjustments</div>
                  <div className="text-lg font-bold text-white">{preview.adjustments_count}</div>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 text-center">
                  <div className="text-[11px] text-slate-400">Date Range</div>
                  <div className="text-xs font-semibold text-slate-300 truncate mt-1">
                    {preview.earliest_trade ? `${preview.earliest_trade.slice(0, 10)}...` : 'N/A'}
                  </div>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => migrateMutation.mutate(dbPath)}
                  disabled={migrateMutation.isPending}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold flex items-center gap-2 shadow-lg shadow-emerald-900/30"
                >
                  {migrateMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Migrating Records...
                    </>
                  ) : (
                    <>
                      Confirm & Import Into Go App
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Success State */}
          {result && (
            <div className="bg-emerald-950/50 border border-emerald-800 rounded-xl p-4 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <h4 className="text-base font-bold text-white">Migration Completed Successfully!</h4>
              <p className="text-slate-300 text-xs">
                Imported {result.trades_imported} trades, {result.accounts_imported} accounts,{' '}
                {result.dividends_imported} dividends, and {result.adjustments_imported} adjustments.
              </p>
              <div className="text-[11px] text-slate-400 font-mono bg-slate-950 p-2 rounded border border-slate-800 truncate">
                Backup snapshot saved to: {result.backup_created_path}
              </div>
              <div className="pt-3">
                <button
                  onClick={() => setIsMigratorOpen(false)}
                  className="px-4 py-2 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-500"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
    </ResizableModal>
  );
};

