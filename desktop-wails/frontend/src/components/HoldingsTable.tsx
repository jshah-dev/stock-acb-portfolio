import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { Holding } from '../types/models';
import { useStore } from '../store/useStore';
import { Tooltip } from './ui/Tooltip';
import {
  Search,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Users,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
} from 'lucide-react';

interface Props {
  holdings: Holding[];
  includeDividends: boolean;
}

const formatCurrency = (val: number | undefined) => {
  if (val === undefined || isNaN(val)) return '₹0.00';
  return '₹' + Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const HoldingsTable: React.FC<Props> = ({ holdings = [], includeDividends }) => {
  const {
    selectedAccount,
    setSelectedAccount,
    includeClosed,
    setIncludeClosed,
    includeDividends: storeIncludeDividends,
    setIncludeDividends,
    cutoffDate,
    setCutoffDate,
    searchQuery,
    setSearchQuery,
    openAuditModal,
  } = useStore();

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const safeHoldings = useMemo(() => (Array.isArray(holdings) ? holdings : []), [holdings]);

  const [sortField, setSortField] = useState<string>('symbol');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      const isNumeric = [
        'net_qty',
        'total_buy_cost',
        'total_proceeds',
        'actual_exposure',
        'booked_pnl',
        'dividend_received',
        'net_exposure',
        'effective_avg',
      ].includes(field);
      setSortOrder(isNumeric ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (field: string) => {
    if (sortField !== field) {
      return (
        <ChevronsUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500 opacity-40 group-hover:opacity-100 transition-opacity ml-1 inline-block shrink-0" />
      );
    }
    return sortOrder === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 ml-1 inline-block shrink-0" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 ml-1 inline-block shrink-0" />
    );
  };

  const filteredHoldings = useMemo(() => {
    if (!searchQuery.trim()) return safeHoldings;
    const q = searchQuery.trim().toUpperCase();
    return safeHoldings.filter(
      (h) =>
        h.symbol.includes(q) ||
        h.status.toUpperCase().includes(q) ||
        h.mapped_sources?.some((m) => m.toUpperCase().includes(q))
    );
  }, [safeHoldings, searchQuery]);

  const sortedHoldings = useMemo(() => {
    if (!sortField) return filteredHoldings;
    return [...filteredHoldings].sort((a, b) => {
      let aVal: any = (a as any)[sortField];
      let bVal: any = (b as any)[sortField];

      if (sortField === 'status') {
        const getStatusRank = (h: Holding) => {
          if (h.is_house_money) return 1;
          if (h.is_anomalous) return 4;
          if (h.is_closed) return 3;
          return 2; // Active
        };
        aVal = getStatusRank(a);
        bVal = getStatusRank(b);
      } else if (typeof aVal === 'string') {
        const res = aVal.localeCompare(bVal || '');
        return sortOrder === 'asc' ? res : -res;
      }

      const numA = Number(aVal) || 0;
      const numB = Number(bVal) || 0;
      return sortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [filteredHoldings, sortField, sortOrder]);

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden mx-2.5 sm:mx-4 mb-2.5 sm:mb-4 shadow-sm">
      {/* Table Toolbar: Account Dropdown, Search Bar, Global Filters */}
      <div className="p-2.5 sm:p-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Account Selector Dropdown & Search Input */}
        <div className="flex items-center flex-wrap sm:flex-nowrap gap-2.5 flex-1 min-w-[200px] sm:min-w-[260px] max-w-2xl">
          {/* Account Selector Dropdown */}
          <div className="relative flex items-center">
            <Users className="w-3.5 h-3.5 text-emerald-400 absolute left-2.5 pointer-events-none" />
            <select
              value={selectedAccount}
              onChange={(e) => setSelectedAccount(e.target.value)}
              className="h-8 bg-slate-950 border border-slate-700/80 hover:border-slate-600 rounded-lg pl-8 pr-8 text-xs text-slate-200 font-medium focus:outline-none focus:border-emerald-500 cursor-pointer appearance-none transition-colors"
            >
              <option value="CONSOLIDATED">🌐 Consolidated Family View</option>
              {safeAccounts.map((acc) => (
                <option key={acc.account_id} value={acc.account_id}>
                  👤 {acc.user_name} ({acc.account_id})
                </option>
              ))}
            </select>
            <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
          </div>

          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Search ticker, alias (e.g. CADILAHC), status..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 bg-slate-950 border border-slate-700/80 rounded-lg pl-8 pr-7 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-xs text-slate-500 hover:text-slate-300"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Right: Filters & Count */}
        <div className="flex items-center gap-3 text-xs">
          {/* Show Closed Toggle */}
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer select-none px-2 py-1 rounded hover:bg-slate-800/60 transition-colors">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
              className="rounded bg-slate-950 border-slate-700 text-emerald-500 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
            />
            <span className="text-slate-300">Show Closed</span>
          </label>

          {/* Offset Dividends Toggle */}
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer select-none px-2 py-1 rounded hover:bg-slate-800/60 transition-colors">
            <input
              type="checkbox"
              checked={includeDividends}
              onChange={(e) => setIncludeDividends(e.target.checked)}
              className="rounded bg-slate-950 border-slate-700 text-emerald-500 focus:ring-0 w-3.5 h-3.5 cursor-pointer"
            />
            <span className="text-emerald-400 font-medium">Offset Dividends</span>
          </label>

          {/* Cutoff Date Picker */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 px-2 h-8 rounded-lg text-xs">
            <span className="text-[11px] text-slate-400">Cutoff:</span>
            <input
              type="date"
              value={cutoffDate}
              onChange={(e) => setCutoffDate(e.target.value)}
              className="bg-transparent text-slate-200 text-xs focus:outline-none cursor-pointer"
            />
            {cutoffDate && (
              <button
                onClick={() => setCutoffDate('')}
                className="text-[10px] text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            )}
          </div>

          <div className="h-4 w-px bg-slate-800" />

          {/* Holdings Counter */}
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Showing <strong className="text-slate-900 dark:text-white font-bold">{filteredHoldings.length}</strong> of{' '}
            <strong className="text-slate-900 dark:text-white font-bold">{safeHoldings.length}</strong> positions
          </span>
        </div>
      </div>

      {/* Table Scroll Container */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full min-w-[860px] text-left border-collapse text-xs">
          <thead className="bg-slate-950/90 sticky top-0 z-10 border-b border-slate-800 shadow-sm backdrop-blur">
            <tr className="border-l-[4px] border-l-transparent">
              <th
                onClick={() => handleSort('symbol')}
                className="py-2.5 px-3 font-semibold text-slate-300 w-36 cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Stock Symbol (double-click row to view all trades)" side="bottom">
                  <div className="flex items-center gap-1">
                    <span>Stock Symbol</span>
                    {renderSortIcon('symbol')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('net_qty')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Shares Held (Buy Qty - Sell Qty)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Shares Held</span>
                    {renderSortIcon('net_qty')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('total_buy_cost')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Total Buy Cost (Total capital deployed across all purchases)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Total Buy Cost</span>
                    {renderSortIcon('total_buy_cost')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('total_proceeds')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Total Proceeds (Total capital recovered from sales)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Total Proceeds</span>
                    {renderSortIcon('total_proceeds')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('actual_exposure')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Actual Exposure (Unadjusted cost basis: Shares Held × Avg Buy Price)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Actual Exposure</span>
                    {renderSortIcon('actual_exposure')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('booked_pnl')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Booked P&L (Realized gains/losses booked from sales so far)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Booked P&L</span>
                    {renderSortIcon('booked_pnl')}
                  </div>
                </Tooltip>
              </th>
              {includeDividends && (
                <th
                  onClick={() => handleSort('dividend_received')}
                  className="py-2.5 px-3 font-semibold text-amber-300 text-right cursor-pointer select-none group hover:text-amber-200 transition-colors"
                >
                  <Tooltip content="Sort by Cumulative Dividends (Total dividend payouts offsetting capital basis)" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Dividends</span>
                      {renderSortIcon('dividend_received')}
                    </div>
                  </Tooltip>
                </th>
              )}
              <th
                onClick={() => handleSort('net_exposure')}
                className="py-2.5 px-3 font-semibold text-emerald-400 text-right cursor-pointer select-none group hover:text-emerald-300 transition-colors"
              >
                <Tooltip content="Sort by Net Exposure (Adjusted Cost Basis: ₹0.00 = 100% Risk Free House Money)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Net Exposure</span>
                    {renderSortIcon('net_exposure')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('effective_avg')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-right cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Effective Avg (Net acquisition cost per share after profit offsets)" side="bottom" className="w-full justify-end">
                  <div className="flex items-center justify-end gap-1">
                    <span>Effective Avg</span>
                    {renderSortIcon('effective_avg')}
                  </div>
                </Tooltip>
              </th>
              <th
                onClick={() => handleSort('status')}
                className="py-2.5 px-3 font-semibold text-slate-300 text-center w-36 cursor-pointer select-none group hover:text-white transition-colors"
              >
                <Tooltip content="Sort by Position Status (Risk Free, Active, Anomaly, Closed)" side="bottom" className="w-full justify-center">
                  <div className="flex items-center justify-center gap-1">
                    <span>Status</span>
                    {renderSortIcon('status')}
                  </div>
                </Tooltip>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {sortedHoldings.length === 0 ? (
              <tr>
                <td
                  colSpan={includeDividends ? 10 : 9}
                  className="py-12 text-center text-slate-500"
                >
                  No positions match the active search or filters.
                </td>
              </tr>
            ) : (
              sortedHoldings.map((h) => {
                const isHouseMoney = h.is_house_money;
                const isAnomalous = h.is_anomalous;
                const isClosed = h.is_closed;

                let rowBg = 'hover:bg-slate-800/40 border-l-[4px] border-l-transparent';
                if (isHouseMoney) {
                  rowBg = 'bg-emerald-500/10 hover:bg-emerald-500/20 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-l-[4px] border-l-emerald-600 dark:border-l-emerald-400 shadow-2xs';
                } else if (isAnomalous) {
                  rowBg = 'bg-amber-500/10 hover:bg-amber-500/20 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border-l-[4px] border-l-amber-500';
                } else if (isClosed) {
                  rowBg = 'bg-slate-100/40 dark:bg-slate-950/50 hover:bg-slate-200/50 dark:hover:bg-slate-900/60 opacity-60 border-l-[4px] border-l-slate-400/40';
                }

                return (
                  <tr
                    key={`${h.account_id}_${h.symbol}`}
                    onDoubleClick={() => openAuditModal(h.symbol)}
                    className={`transition-colors cursor-pointer select-none ${rowBg}`}
                  >
                    {/* Symbol */}
                    <td className="py-2.5 px-3 font-bold text-white">
                      <div className="flex items-center gap-1.5">
                        <Tooltip content={`Double-click to view all trades for ${h.symbol}`} side="top">
                          <span
                            className={`cursor-pointer hover:underline decoration-sky-400 underline-offset-2 ${
                              isHouseMoney ? 'text-emerald-700 dark:text-emerald-300 font-bold' : ''
                            }`}
                          >
                            {h.symbol}
                          </span>
                        </Tooltip>
                        {h.mapped_sources && h.mapped_sources.length > 0 && (
                          <Tooltip content={`Historical trades merged from: ${h.mapped_sources.join(', ')}`} side="top">
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium bg-purple-950/80 text-purple-300 border border-purple-800/60 px-1.5 py-0.2 rounded cursor-help">
                              <ArrowRight className="w-2.5 h-2.5 text-purple-400" />
                              {h.mapped_sources[0]}
                            </span>
                          </Tooltip>
                        )}
                      </div>
                    </td>

                    {/* Shares Held */}
                    <td className="py-2.5 px-3 text-right font-medium text-slate-200">
                      <Tooltip content={`Current inventory: ${h.net_qty.toLocaleString('en-IN')} shares`} side="top" className="justify-end">
                        <span>{h.net_qty.toLocaleString('en-IN')}</span>
                      </Tooltip>
                    </td>

                    {/* Total Buy Cost */}
                    <td className="py-2.5 px-3 text-right text-slate-400">
                      <Tooltip content={`Total capital invested in ${h.symbol}: ${formatCurrency(h.total_buy_cost)}`} side="top" className="justify-end">
                        <span>{formatCurrency(h.total_buy_cost)}</span>
                      </Tooltip>
                    </td>

                    {/* Total Proceeds */}
                    <td className="py-2.5 px-3 text-right text-slate-400">
                      <Tooltip content={`Total revenue realized from sales: ${formatCurrency(h.total_proceeds)}`} side="top" className="justify-end">
                        <span>{formatCurrency(h.total_proceeds)}</span>
                      </Tooltip>
                    </td>

                    {/* Actual Exposure */}
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-200">
                      <Tooltip content={`Cost basis: ${h.net_qty.toLocaleString('en-IN')} shares × ${formatCurrency(h.avg_buy_price)} avg buy price`} side="top" className="justify-end">
                        <span className="cursor-help">{formatCurrency(h.actual_exposure)}</span>
                      </Tooltip>
                    </td>

                    {/* Booked P&L */}
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        h.booked_pnl > 0
                          ? 'text-emerald-400'
                          : h.booked_pnl < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      <Tooltip
                        content={`Trade Realized: ${formatCurrency(h.trade_booked_pnl)} | Adjustments: ${formatCurrency(h.stock_adj_pnl)}`}
                        side="top"
                        className="justify-end"
                      >
                        <span className="cursor-help">
                          {h.booked_pnl > 0 ? '+' : ''}
                          {formatCurrency(h.booked_pnl)}
                        </span>
                      </Tooltip>
                    </td>

                    {/* Dividends (if enabled) */}
                    {includeDividends && (
                      <td className="py-2.5 px-3 text-right font-medium text-amber-300">
                        <Tooltip content={`Cumulative dividends received for ${h.symbol}: ${formatCurrency(h.dividend_received)}`} side="top" className="justify-end">
                          <span>{h.dividend_received > 0 ? formatCurrency(h.dividend_received) : '-'}</span>
                        </Tooltip>
                      </td>
                    )}

                    {/* Net Exposure */}
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-400">
                      <Tooltip
                        content={isHouseMoney ? 'Adjusted Cost Basis is ₹0.00! 100% of capital recovered (House Money).' : `Net capital at risk: ${formatCurrency(h.net_exposure)}`}
                        side="top"
                        className="justify-end"
                      >
                        {isHouseMoney ? (
                          <span className="text-emerald-700 dark:text-emerald-300 flex items-center justify-end gap-1 font-bold cursor-help">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ₹0.00
                          </span>
                        ) : (
                          <span className="cursor-help">{formatCurrency(h.net_exposure)}</span>
                        )}
                      </Tooltip>
                    </td>

                    {/* Effective Avg */}
                    <td className="py-2.5 px-3 text-right font-medium text-slate-300">
                      <Tooltip
                        content={isHouseMoney ? `Negative basis: ${formatCurrency(h.raw_effective_avg)}/share | Cash extracted: ${formatCurrency(h.cash_extracted)}` : isClosed ? 'Position fully exited' : `Net average cost: ${formatCurrency(h.effective_avg)}/share`}
                        side="top"
                        className="justify-end"
                      >
                        {isHouseMoney ? (
                          <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-500/25 border border-emerald-400 dark:border-emerald-500/60 px-2 py-0.5 rounded shadow-xs cursor-help">
                            Risk Free
                          </span>
                        ) : isClosed ? (
                          <span className="text-slate-500 cursor-help">₹0.00</span>
                        ) : (
                          <span className="cursor-help">{formatCurrency(h.effective_avg)}</span>
                        )}
                      </Tooltip>
                    </td>

                    {/* Status Badge */}
                    <td className="py-2.5 px-3 text-center">
                      <Tooltip
                        content={isHouseMoney ? 'Pure House Money! All capital recovered + profit extracted.' : isAnomalous ? 'Alert: Sell quantity exceeds recorded purchases.' : isClosed ? 'Position fully exited / 0 shares held.' : 'Active investment position.'}
                        side="top"
                        className="justify-center"
                      >
                        {isHouseMoney ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-emerald-100 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 border border-emerald-400 dark:border-emerald-400/60 px-2.5 py-0.5 rounded-full shadow-xs cursor-help">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            Risk Free
                          </span>
                        ) : isAnomalous ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full cursor-help">
                            <AlertTriangle className="w-3 h-3 text-amber-400" />
                            Anomaly
                          </span>
                        ) : isClosed ? (
                          <span className="text-[11px] font-medium bg-slate-800 text-slate-400 border border-slate-700 px-2 py-0.5 rounded-full cursor-help">
                            Closed
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-300 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/40 px-2.5 py-0.5 rounded-full shadow-xs cursor-help">
                            Active
                          </span>
                        )}
                      </Tooltip>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

