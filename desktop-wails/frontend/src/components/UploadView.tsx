import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { IngestionResult } from '../types/models';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Loader2,
  FileText,
  X,
  Trash2,
  Files,
} from 'lucide-react';

export const UploadView: React.FC = () => {
  const { selectedAccount } = useStore();
  const queryClient = useQueryClient();

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const [targetAccount, setTargetAccount] = useState(
    selectedAccount !== 'CONSOLIDATED' ? selectedAccount : 'ZERODHA_SELF'
  );
  const [statementType, setStatementType] = useState<'trades' | 'dividends'>('trades');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [preview, setPreview] = useState<IngestionResult | null>(null);
  const [committedCount, setCommittedCount] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Native Wails file drop listener
  useEffect(() => {
    const unregister = api.onFileDrop((paths) => {
      if (paths && paths.length > 0) {
        addFiles(paths);
      }
    });
    return unregister;
  }, [statementType, targetAccount]);

  const addFiles = (newPaths: string[]) => {
    setSelectedFiles((prev) => {
      const combined = [...prev];
      newPaths.forEach((p) => {
        const clean = p.trim();
        if (clean && !combined.includes(clean)) {
          combined.push(clean);
        }
      });
      return combined;
    });
    setPreview(null);
    setCommittedCount(null);
    setErrorMsg('');
  };

  const removeFile = (indexToRemove: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setPreview(null);
  };

  const clearFiles = () => {
    setSelectedFiles([]);
    setPreview(null);
    setErrorMsg('');
  };

  const handleBrowseFiles = async () => {
    try {
      const title =
        statementType === 'trades'
          ? 'Select Zerodha Tradebook File(s) (.xlsx, .csv)'
          : 'Select Dividend Statement File(s) (.xlsx, .csv)';
      const files = await api.selectFiles(title, statementType);
      if (files && files.length > 0) {
        addFiles(files);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to select files from system.');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const paths: string[] = [];
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        const path = (file as any).path || file.name;
        if (path) paths.push(path);
      }
      if (paths.length > 0) {
        addFiles(paths);
      }
    }
  };

  const parseMutation = useMutation({
    mutationFn: async () => {
      if (selectedFiles.length === 0) {
        throw new Error('Please select one or more statement files first.');
      }
      if (statementType === 'trades') {
        return api.parseTradebookFiles(selectedFiles, targetAccount);
      } else {
        return api.parseDividendFiles(selectedFiles, targetAccount);
      }
    },
    onSuccess: (data) => {
      setPreview(data);
      setCommittedCount(null);
      setErrorMsg('');
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Error parsing statement files.');
      setPreview(null);
    },
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (statementType === 'trades') {
        return api.commitPendingTrades();
      } else {
        return api.commitPendingDividends();
      }
    },
    onSuccess: (count) => {
      setCommittedCount(count);
      setPreview(null);
      setSelectedFiles([]);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Error committing transactions.');
    },
  });

  const getBaseName = (p: string) => {
    return p.split(/[\\/]/).pop() || p;
  };

  return (
    <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-4 flex flex-col gap-4 max-w-5xl mx-auto w-full">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col gap-4 sm:gap-5">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-emerald-400" />
            Zerodha Statement Ingestion Engine
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Offline multi-file parsing for Zerodha Tradebook exports and Dividend reports (.xlsx, .csv) with SHA-256 deduplication
          </p>
        </div>

        {/* Configuration Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="text-slate-300 font-semibold block mb-1.5">
              Statement Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatementType('trades');
                  clearFiles();
                }}
                className={`py-2 px-3 rounded-lg font-bold border transition-all ${
                  statementType === 'trades'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                }`}
              >
                Tradebook (.xlsx / .csv)
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatementType('dividends');
                  clearFiles();
                }}
                className={`py-2 px-3 rounded-lg font-bold border transition-all ${
                  statementType === 'dividends'
                    ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                }`}
              >
                Dividend Statement
              </button>
            </div>
          </div>

          <div>
            <label className="text-slate-300 font-semibold block mb-1.5">
              Destination Family Account
            </label>
            <select
              value={targetAccount}
              onChange={(e) => setTargetAccount(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-medium focus:outline-none focus:border-emerald-500"
            >
              {safeAccounts.map((a) => (
                <option key={a.account_id} value={a.account_id}>
                  {a.user_name} ({a.account_id})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Single Non-Duplicated Drag & Drop Area (Handles both drop and click-to-browse) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragOver(false);
          }}
          onDrop={handleDrop}
          onClick={handleBrowseFiles}
          className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center gap-3 cursor-pointer transition-all ${
            isDragOver
              ? 'border-emerald-500 bg-emerald-950/30 scale-[1.01]'
              : 'border-slate-700/80 hover:border-emerald-500/60 bg-slate-950/40 hover:bg-slate-950/60'
          }`}
        >
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shadow-inner">
            <UploadCloud className="w-7 h-7" />
          </div>
          <div className="text-center">
            <div className="text-sm font-bold text-white flex items-center justify-center gap-1.5">
              <span>Drop files here, or</span>
              <span className="text-emerald-400 underline underline-offset-4">browse computer</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Select one or multiple files (Hold Shift/Cmd in Finder) • Supports .xlsx and .csv
            </p>
          </div>
        </div>

        {/* Selected Files Staging (Only visible when files are selected) */}
        {selectedFiles.length > 0 && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3 animate-in fade-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Files className="w-4 h-4 text-emerald-400" />
                <span>Selected Statement Files ({selectedFiles.length})</span>
              </div>
              <button
                type="button"
                onClick={clearFiles}
                className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1 transition-colors"
                title="Clear selected files"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All
              </button>
            </div>

            {/* Selected File Chips */}
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1">
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file}-${idx}`}
                  className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 flex items-center gap-2 max-w-sm group shadow-sm"
                  title={file}
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate font-medium">{getBaseName(file)}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFile(idx);
                    }}
                    className="text-slate-500 hover:text-rose-400 ml-1 p-0.5 rounded transition-colors"
                    title="Remove this file"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Files Path Combobox (Only visible when files are selected) */}
            <div>
              <label className="text-[11px] font-medium text-slate-400 block mb-1">
                Files Path
              </label>
              <select
                aria-readonly="true"
                size={selectedFiles.length > 1 ? Math.min(selectedFiles.length, 6) : 1}
                value={selectedFiles[0] || ''}
                onChange={() => {}}
                className="w-full bg-slate-950 border border-slate-800/80 rounded-lg p-2 text-xs text-slate-300 font-mono cursor-default focus:outline-none select-all"
              >
                {selectedFiles.map((file, idx) => (
                  <option key={idx} value={file} className="py-1 px-1 text-xs font-mono text-slate-300">
                    {file}
                  </option>
                ))}
              </select>
            </div>

            {/* Action Bar */}
            <div className="pt-1 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBrowseFiles}
                className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold"
              >
                + Add more files...
              </button>

              <button
                onClick={() => parseMutation.mutate()}
                disabled={parseMutation.isPending}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-2 shadow-sm disabled:opacity-50 transition-all"
              >
                {parseMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Parsing {selectedFiles.length} file(s)...
                  </>
                ) : (
                  <>
                    Inspect & Parse ({selectedFiles.length} files)
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Error Message */}
        {errorMsg && (
          <div className="text-xs text-rose-400 flex items-center gap-1.5 bg-rose-950/40 p-2.5 rounded-lg border border-rose-900/50">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Pre-ingestion Confirmation Modal Card */}
        {preview && (
          <div className="bg-slate-950 border border-emerald-900/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  Pre-Ingestion Inspection Summary
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 truncate max-w-xl">
                  Files: {preview.file_name} ➔ Target Account: <strong className="text-slate-200">{preview.account_id}</strong>
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-400 bg-emerald-950 px-2 py-1 rounded border border-emerald-800">
                Ready for Import
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-center">
                <div className="text-slate-400 text-[11px]">Valid New Rows</div>
                <div className="text-xl font-bold text-emerald-400 mt-0.5">{preview.valid_rows}</div>
              </div>
              <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-center">
                <div className="text-slate-400 text-[11px]">Duplicate Rows (Skipped)</div>
                <div className="text-xl font-bold text-amber-400 mt-0.5">{preview.duplicate_rows}</div>
              </div>
              <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-center">
                <div className="text-slate-400 text-[11px]">Date Span Start</div>
                <div className="text-xs font-bold text-slate-200 mt-2 truncate">
                  {preview.date_range_start ? preview.date_range_start.slice(0, 10) : 'N/A'}
                </div>
              </div>
              <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-center">
                <div className="text-slate-400 text-[11px]">Date Span End</div>
                <div className="text-xs font-bold text-slate-200 mt-2 truncate">
                  {preview.date_range_end ? preview.date_range_end.slice(0, 10) : 'N/A'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => setPreview(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                disabled={commitMutation.isPending || preview.valid_rows === 0}
                onClick={() => commitMutation.mutate()}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-2 shadow-lg shadow-emerald-900/30 disabled:opacity-50"
              >
                {commitMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Committing to Database...
                  </>
                ) : (
                  <>
                    Commit {preview.valid_rows} Record(s) to Ledger
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Success Confirmation Banner */}
        {committedCount !== null && (
          <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-4 flex items-center gap-3 text-xs text-emerald-200">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            <div>
              <strong className="font-bold text-slate-900 dark:text-white block text-sm">
                Successfully Ingested {committedCount} Record(s)!
              </strong>
              The Adjusted Cost Basis ledger and family metrics have been automatically updated.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
