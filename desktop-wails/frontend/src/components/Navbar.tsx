import React, { useState } from 'react';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import {
  FileSpreadsheet,
  PlusCircle,
  History,
  Scale,
  GitCompare,
  Users,
  Download,
  Database,
  BarChart3,
  Coins,
  UploadCloud,
  CheckCircle2,
  Loader2,
  X,
  HardDrive,
  Sun,
  Moon,
  Calendar,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    cutoffDate,
    setCutoffDate,
    includeClosed,
    openEntryModal,
    openAuditModal,
    setIsAdjustmentsOpen,
    setIsSymbolMappingOpen,
    setIsAccountManagerOpen,
    setIsMigratorOpen,
    setIsDatabaseOpen,
    theme,
    toggleTheme,
  } = useStore();

  const [exportLoading, setExportLoading] = useState(false);
  const [exportToast, setExportToast] = useState<{ path: string } | null>(null);

  const handleExport = async () => {
    try {
      setExportLoading(true);
      const path = await api.exportExcel(cutoffDate, includeClosed);
      if (path && path.trim()) {
        setExportToast({ path: path.trim() });
      }
    } catch (err: any) {
      alert(`Export failed: ${err.message || err}`);
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <>
      <header className="bg-slate-900 border-b border-slate-800 shadow-md shrink-0 flex flex-col">
        {/* ROW 1: Brand Logo, Segmented View Navigation Tabs, Primary Action Buttons */}
        <div className="px-4 py-2 flex items-center justify-between flex-wrap gap-3">
          {/* Left: Brand Logo & Title */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo.png"
              alt="Stock ACB Logo"
              className="w-8 h-8 rounded-lg object-contain shadow-sm border border-slate-700/50"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/app_icon.png';
              }}
            />
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Stock ACB Tracker
              </span>
              <span
                title="House Money v2.0: High-performance Go + React + SQLite engine with 100% offline security, zero data leakage, and automated ACB calculations."
                className="cursor-help text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
              >
                v2.0
              </span>
            </div>
          </div>

          {/* Center: Segmented View Navigation Tabs */}
          <nav className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0">
            <button
              onClick={() => setActiveTab('holdings')}
              className={`flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'holdings'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm border border-slate-700/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Holdings</span>
            </button>
            <button
              onClick={() => setActiveTab('charts')}
              className={`flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'charts'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm border border-slate-700/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Charts</span>
            </button>
            <button
              onClick={() => setActiveTab('dividends')}
              className={`flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'dividends'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm border border-slate-700/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Dividends</span>
            </button>
            <button
              onClick={() => setActiveTab('upload')}
              className={`flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'upload'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm border border-slate-700/60'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Ingest Statement</span>
            </button>
          </nav>

          {/* Right: Key Actions (Record Entry, Excel Export, Theme Toggle) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => openEntryModal('trade')}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Record a manual stock trade or dividend payout"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Record Entry</span>
            </button>

            <button
              onClick={handleExport}
              disabled={exportLoading}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
              title="Export formatted multi-sheet Excel report"
            >
              {exportLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium inline-flex items-center justify-center transition-all cursor-pointer"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-blue-500" />
              )}
            </button>
          </div>
        </div>

        {/* ROW 2: Utility & Management Ribbon + Cutoff Date Filter */}
        <div className="pl-4 pr-10 sm:pr-16 md:pr-24 lg:pr-32 py-1.5 bg-slate-950/70 border-t border-slate-800/80 flex items-center justify-between flex-wrap gap-2 text-xs">
          {/* Left: Management Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => openAuditModal()}
              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="View and audit all historical trades"
            >
              <History className="w-3.5 h-3.5 text-blue-400" />
              <span>All Trades</span>
            </button>

            <button
              onClick={() => setIsAdjustmentsOpen(true)}
              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Manage P&L adjustments and manual deductions"
            >
              <Scale className="w-3.5 h-3.5 text-amber-400" />
              <span>Adjustments</span>
            </button>

            <button
              onClick={() => setIsSymbolMappingOpen(true)}
              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Map corporate action ticker changes (e.g. CADILAHC -> ZYDUSLIFE)"
            >
              <GitCompare className="w-3.5 h-3.5 text-purple-400" />
              <span>Aliases</span>
            </button>

            <button
              onClick={() => setIsAccountManagerOpen(true)}
              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Manage family investor accounts"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span>Accounts</span>
            </button>

            <button
              onClick={() => setIsDatabaseOpen(true)}
              className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Inspect database storage location, create backups, or restore data"
            >
              <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
              <span>Database</span>
            </button>

            {/* Renamed: "Import from V1" */}
            <button
              onClick={() => setIsMigratorOpen(true)}
              className="h-7 px-2.5 rounded-md bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-800/60 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer"
              title="Import historical data from version v1 portfolio.db"
            >
              <Database className="w-3.5 h-3.5 text-amber-400" />
              <span>Import from V1</span>
            </button>
          </div>

          {/* Right: Datepicker to filter trades/holdings until a specific day */}
          <div className="flex items-center gap-2">
            <div
              onClick={(e) => {
                const input = (e.currentTarget.querySelector('input[type="date"]') as HTMLInputElement);
                if (input && typeof input.showPicker === 'function' && e.target !== input) {
                  try { input.showPicker(); } catch {}
                }
              }}
              className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 px-2.5 h-7 rounded-md text-xs cursor-pointer transition-colors shadow-xs"
              title="Click anywhere on this badge or use the picker to set a cutoff date"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0 pointer-events-none" />
              <span className="text-[11px] text-slate-400 font-medium select-none pointer-events-none">Trades Until:</span>
              <input
                type="date"
                value={cutoffDate}
                onChange={(e) => setCutoffDate(e.target.value)}
                className="bg-transparent text-slate-900 dark:text-white text-xs focus:outline-none cursor-pointer"
                title="Filter portfolio positions and trades up to this cutoff date"
              />
              {cutoffDate && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCutoffDate('');
                  }}
                  className="text-[10px] text-slate-400 hover:text-white ml-0.5 font-bold cursor-pointer"
                  title="Clear cutoff date filter"
                >
                  ✕
                </button>
              )}
            </div>
            {cutoffDate && (
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-1.5 py-0.5 rounded">
                Until: {cutoffDate}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Modern Desktop Export Toast Notification */}
      {exportToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900/95 backdrop-blur-md border border-emerald-500/50 shadow-2xl rounded-xl p-3.5 flex items-center gap-3 text-xs text-white max-w-md animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-emerald-300">Excel Report Exported!</div>
            <div className="text-[11px] text-slate-300 truncate" title={exportToast.path}>
              {exportToast.path}
            </div>
          </div>
          <button
            onClick={() => api.revealInFinder(exportToast.path)}
            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-white font-semibold text-[11px] whitespace-nowrap shadow-sm transition-colors cursor-pointer"
          >
            Show in Finder
          </button>
          <button
            onClick={() => setExportToast(null)}
            className="text-slate-400 hover:text-white p-1 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
