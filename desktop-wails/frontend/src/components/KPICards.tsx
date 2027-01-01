import React from 'react';
import { PortfolioSummary } from '../types/models';
import { ShieldCheck, IndianRupee, PieChart, Coins } from 'lucide-react';

interface Props {
  summary: PortfolioSummary;
  includeDividends: boolean;
}

const formatCurrency = (val: number | undefined) => {
  if (val === undefined || isNaN(val)) return '₹0.00';
  return '₹' + Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const KPICards: React.FC<Props> = ({ summary, includeDividends }) => {
  const safeSummary = summary || {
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
  const s = safeSummary;

  return (
    <div className="px-3 sm:px-4 pt-2 pb-2.5 bg-slate-950/40 border-b border-slate-800/60 flex flex-col gap-2 shrink-0">
      {/* Small Metadata: Portfolio Composition at top */}
      <div className="flex items-center justify-between px-1 text-xs">
        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Portfolio Composition:
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500 shadow-xs" />
            <span className="text-slate-600 dark:text-slate-400 font-medium">Active:</span>
            <strong className="text-slate-900 dark:text-white font-bold">{s.active_stocks_count}</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-xs" />
            <span className="text-slate-600 dark:text-slate-400 font-medium">Risk Free:</span>
            <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{s.risk_free_stocks_count}</strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-slate-400 shadow-xs" />
            <span className="text-slate-600 dark:text-slate-400 font-medium">Closed:</span>
            <strong className="text-slate-700 dark:text-slate-300 font-bold">{s.closed_stocks_count}</strong>
          </span>
          {s.anomalous_stocks_count > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 shadow-xs" />
                <span className="text-slate-600 dark:text-slate-400 font-medium">Anomaly:</span>
                <strong className="text-amber-700 dark:text-amber-400 font-bold">{s.anomalous_stocks_count}</strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Responsive KPI Cards Grid: 3 columns when dividends offset is off, 4 when enabled */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 ${includeDividends ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
        {/* Card 1: Actual Exposure */}
        <div className="min-w-0 bg-slate-900/90 border border-slate-800 rounded-xl p-3 xl:p-3.5 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-all pointer-events-none" />
          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
            <span className="text-[11px] xl:text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
              Actual Capital Invested
            </span>
            <PieChart className="w-4 h-4 text-blue-400 shrink-0" />
          </div>
          <div className="text-lg xl:text-xl font-bold text-white tracking-tight truncate">
            {formatCurrency(s.total_actual_exposure)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between gap-2 flex-wrap">
            <span>Gross Purchase Cost</span>
            <span className="text-blue-400 font-medium whitespace-nowrap">
              {s.active_stocks_count} Active Holdings
            </span>
          </div>
        </div>

        {/* Card 2: Net Exposure (House Money / Risk) */}
        <div className="min-w-0 bg-slate-900/90 border border-slate-800 rounded-xl p-3 xl:p-3.5 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all pointer-events-none" />
          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
            <span className="text-[11px] xl:text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1 truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Net Capital at Risk
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/60 shrink-0 whitespace-nowrap">
              House Money
            </span>
          </div>
          <div className="text-lg xl:text-xl font-bold text-white tracking-tight flex items-baseline gap-2 flex-wrap">
            <span>{formatCurrency(s.total_net_exposure)}</span>
            {s.total_net_exposure === 0 && s.active_stocks_count > 0 && (
              <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap">100% Risk Free!</span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between gap-2 flex-wrap">
            <span>After Booked Gains Offset</span>
            <span className="text-emerald-400 font-semibold whitespace-nowrap">
              {s.risk_free_stocks_count} Risk-Free Stocks
            </span>
          </div>
        </div>

        {/* Card 3: Realized P&L */}
        <div className="min-w-0 bg-slate-900/90 border border-slate-800 rounded-xl p-3 xl:p-3.5 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-all pointer-events-none" />
          <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
            <span className="text-[11px] xl:text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
              Realized Booked P&L
            </span>
            <IndianRupee className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <div
            className={`text-lg xl:text-xl font-bold tracking-tight truncate ${
              s.total_net_realized_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(s.total_net_realized_pnl)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between gap-2 flex-wrap">
            <span className="whitespace-nowrap">
              Trades: {formatCurrency(s.total_trade_booked_pnl)}
            </span>
            <span className="text-slate-400 whitespace-nowrap">
              Adj: {s.total_net_adjustments >= 0 ? '+' : ''}
              {formatCurrency(s.total_net_adjustments)}
            </span>
          </div>
        </div>

        {/* Card 4: Cumulative Dividends (only rendered when Offset Dividends is enabled) */}
        {includeDividends && (
          <div className="min-w-0 bg-slate-900/90 border border-slate-800 rounded-xl p-3 xl:p-3.5 shadow-sm relative overflow-hidden group animate-in fade-in">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-all pointer-events-none" />
            <div className="flex items-center justify-between gap-2 text-slate-400 mb-1">
              <span className="text-[11px] xl:text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1 truncate">
                <Coins className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                Cumulative Dividends
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60 shrink-0 whitespace-nowrap">
                Active Offset
              </span>
            </div>
            <div className="text-lg xl:text-xl font-bold text-amber-600 dark:text-amber-300 tracking-tight truncate">
              {formatCurrency(s.total_dividends_received)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between gap-2 flex-wrap">
              <span>Credited to Bank</span>
              <span className="text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap">Offsetting Risk</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
