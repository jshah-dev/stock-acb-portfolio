import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Database, RefreshCw, Upload, ArrowRight, X } from 'lucide-react';
import { api } from './api/ipc';
import { useStore } from './store/useStore';

// Components
import { Navbar } from './components/Navbar';
import { KPICards } from './components/KPICards';
import { HoldingsTable } from './components/HoldingsTable';
import { ChartsView } from './components/ChartsView';
import { DividendsView } from './components/DividendsView';
import { UploadView } from './components/UploadView';

// Modals
import { ManualTradeModal } from './components/ManualTradeModal';
import { AuditModal } from './components/AuditModal';
import { DividendAuditModal } from './components/DividendAuditModal';
import { AdjustmentsModal } from './components/AdjustmentsModal';
import { SymbolMappingModal } from './components/SymbolMappingModal';
import { AccountManagerModal } from './components/AccountManagerModal';
import { PythonMigratorModal } from './components/PythonMigratorModal';
import { DatabaseModal } from './components/DatabaseModal';

export const App: React.FC = () => {
  const {
    activeTab,
    selectedAccount,
    cutoffDate,
    includeClosed,
    includeDividends,
    theme,
    setIsMigratorOpen,
  } = useStore();

  const queryClient = useQueryClient();
  const [dismissedLegacyBanner, setDismissedLegacyBanner] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  React.useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const { data: startupStatus } = useQuery({
    queryKey: ['startupStatus'],
    queryFn: () => api.getStartupStatus(),
  });

  const retryMutation = useMutation({
    mutationFn: () => api.retryOpenDatabase(),
    onSuccess: () => {
      setRecoveryError(null);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => {
      setRecoveryError(err?.message || String(err));
    },
  });

  const restoreRecoveryMutation = useMutation({
    mutationFn: () => api.restoreDatabase(),
    onSuccess: (restoredPath) => {
      if (restoredPath && restoredPath.trim()) {
        setRecoveryError(null);
        queryClient.invalidateQueries();
      }
    },
    onError: (err: any) => {
      setRecoveryError(err?.message || String(err));
    },
  });

  const isDbReady = startupStatus ? startupStatus.ready : true;

  // Primary Queries (enabled only when DB is ready)
  const { data: holdings = [] } = useQuery({
    queryKey: ['holdings', selectedAccount, cutoffDate, includeClosed, includeDividends],
    queryFn: () => api.getHoldings(selectedAccount, cutoffDate, includeClosed, includeDividends),
    enabled: isDbReady,
  });

  const safeHoldings = Array.isArray(holdings) ? holdings : [];

  const { data: summary } = useQuery({
    queryKey: ['summary', selectedAccount, cutoffDate, includeDividends],
    queryFn: () => api.getPortfolioSummary(selectedAccount, cutoffDate, includeDividends),
    enabled: isDbReady,
  });

  const defaultSummary = {
    total_net_exposure: 0,
    total_actual_exposure: 0,
    total_booked_profit: 0,
    total_booked_pnl: 0,
    total_trade_booked_pnl: 0,
    total_carried_profit: 0,
    total_carried_loss: 0,
    total_brokerage: 0,
    total_dividend: 0,
    total_dividends_received: 0,
    total_net_adjustments: 0,
    total_net_realized_pnl: 0,
    adjustments_count: 0,
    total_net_capital_at_risk: 0,
    total_realized_proceeds: 0,
    total_realized_pnl_closed: 0,
    total_cash_extracted: 0,
    active_stocks_count: 0,
    risk_free_stocks_count: 0,
    closed_stocks_count: 0,
    anomalous_stocks_count: 0,
  };

  if (startupStatus && !startupStatus.ready) {
    return (
      <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 items-center justify-center p-6 font-sans">
        <div className="max-w-lg w-full bg-slate-900 border border-rose-800/70 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Database Startup Blocked (Data Protected)</h1>
              <p className="text-xs text-slate-400 mt-1">
                The application could not safely open or migrate your portfolio database. To prevent silent data loss, it will not open an empty fallback database.
              </p>
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
            <div className="text-slate-400">Configured Database Path:</div>
            <div className="font-mono text-slate-200 break-all select-all">{startupStatus.db_path}</div>
            <div className="text-rose-400 pt-1 break-words">{recoveryError || startupStatus.error}</div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => restoreRecoveryMutation.mutate()}
              disabled={restoreRecoveryMutation.isPending}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {restoreRecoveryMutation.isPending ? 'Restoring...' : 'Restore from Backup...'}
            </button>
            <button
              type="button"
              onClick={() => retryMutation.mutate()}
              disabled={retryMutation.isPending}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retryMutation.isPending ? 'animate-spin' : ''}`} />
              {retryMutation.isPending ? 'Retrying...' : 'Retry Opening Database'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showLegacyDiscoveryBanner =
    !dismissedLegacyBanner &&
    startupStatus?.ready &&
    startupStatus.is_fresh_empty_db &&
    startupStatus.legacy_dbs_found &&
    startupStatus.legacy_dbs_found.length > 0;

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Top Navbar */}
      <Navbar />

      {/* Auto-detected V1 Database Prompt */}
      {showLegacyDiscoveryBanner && (
        <div className="bg-amber-950/60 border-b border-amber-700/60 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-200 min-w-0">
            <Database className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              Existing V1 portfolio database detected at{' '}
              <code className="font-mono bg-slate-900/80 px-1.5 py-0.5 rounded text-amber-300">
                {startupStatus!.legacy_dbs_found[0]}
              </code>
              . Import your historical trades, dividends, and accounts without modifying the original file.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsMigratorOpen(true)}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-md flex items-center gap-1"
            >
              Import V1 Data
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDismissedLegacyBanner(true)}
              className="p-1 text-amber-300/70 hover:text-white rounded"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards Summary Strip */}
      <KPICards summary={summary || defaultSummary} includeDividends={includeDividends} />

      {/* Main View Area */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'holdings' && (
          <HoldingsTable holdings={safeHoldings} includeDividends={includeDividends} />
        )}
        {activeTab === 'charts' && <ChartsView holdings={safeHoldings} />}
        {activeTab === 'dividends' && <DividendsView />}
        {activeTab === 'upload' && <UploadView />}
      </main>

      {/* Modals & Dialogs */}
      <ManualTradeModal />
      <AuditModal />
      <DividendAuditModal />
      <AdjustmentsModal />
      <SymbolMappingModal />
      <AccountManagerModal />
      <PythonMigratorModal />
      <DatabaseModal />
    </div>
  );
};

