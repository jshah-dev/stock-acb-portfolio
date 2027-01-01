import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { Dividend } from '../types/models';
import { INDIAN_FY_OPTIONS, getIndianFY } from '../types/financialYear';
import { Tooltip } from './ui/Tooltip';
import {
  Coins,
  Plus,
  Trash2,
  Users,
  Search,
  Edit3,
  X,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ExternalLink,
  Calendar,
} from 'lucide-react';

interface ScriptDividendSummary {
  symbol: string;
  total_amount: number;
  payout_count: number;
  latest_qty: number;
  latest_dps: number;
  avg_dps: number;
  latest_date: string;
  accounts: string[];
}

export const DividendsView: React.FC = () => {
  const {
    selectedAccount,
    setSelectedAccount,
    cutoffDate,
    openEntryModal,
    openDividendAuditModal,
  } = useStore();
  const queryClient = useQueryClient();

  // Mode: Consolidated by Script (default) vs All Transactions Ledger
  const [viewMode, setViewMode] = useState<'consolidated' | 'ledger'>('consolidated');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [deletingDivId, setDeletingDivId] = useState<string | null>(null);

  // Financial Year & Date Range Filter State
  const [selectedFY, setSelectedFY] = useState<string>('ALL');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  const currentFYOption = useMemo(
    () => INDIAN_FY_OPTIONS.find((f) => f.id === selectedFY) || INDIAN_FY_OPTIONS[0],
    [selectedFY]
  );

  const { effectiveStartDate, effectiveEndDate } = useMemo(() => {
    if (selectedFY === 'CUSTOM') {
      return {
        effectiveStartDate: customStartDate,
        effectiveEndDate: customEndDate,
      };
    }
    if (selectedFY === 'ALL') {
      return {
        effectiveStartDate: '',
        effectiveEndDate: cutoffDate || '',
      };
    }
    return {
      effectiveStartDate: currentFYOption.startDate,
      effectiveEndDate: currentFYOption.endDate,
    };
  }, [selectedFY, currentFYOption, customStartDate, customEndDate, cutoffDate]);

  // Sorting state for Consolidated View
  const [consSortField, setConsSortField] = useState<string>('total_amount');
  const [consSortOrder, setConsSortOrder] = useState<'asc' | 'desc'>('desc');

  // Sorting state for Ledger View
  const [ledgerSortField, setLedgerSortField] = useState<string>('dividend_date');
  const [ledgerSortOrder, setLedgerSortOrder] = useState<'asc' | 'desc'>('desc');

  // Edit Single Dividend State
  const [editingDividend, setEditingDividend] = useState<Dividend | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editDps, setEditDps] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editIsin, setEditIsin] = useState('');

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const { data: dividends = [] } = useQuery({
    queryKey: ['dividends', selectedAccount, symbolFilter, effectiveStartDate, effectiveEndDate],
    queryFn: () => api.getDividends(selectedAccount, symbolFilter, effectiveStartDate, effectiveEndDate, 0),
  });

  const safeDividends = useMemo(() => (Array.isArray(dividends) ? dividends : []), [dividends]);
  const totalDividend = useMemo(
    () => safeDividends.reduce((acc, d) => acc + (Number(d.amount) || 0), 0),
    [safeDividends]
  );

  // Consolidated Grouping by Stock Symbol
  const consolidatedDividends = useMemo(() => {
    const map = new Map<
      string,
      {
        symbol: string;
        total_amount: number;
        payout_count: number;
        latest_qty: number;
        latest_dps: number;
        dps_list: number[];
        latest_date: string;
        accounts: Set<string>;
      }
    >();

    for (const d of safeDividends) {
      const sym = (d.symbol || '').toUpperCase().trim();
      if (!sym) continue;
      let entry = map.get(sym);
      if (!entry) {
        entry = {
          symbol: sym,
          total_amount: 0,
          payout_count: 0,
          latest_qty: 0,
          latest_dps: 0,
          dps_list: [],
          latest_date: '',
          accounts: new Set<string>(),
        };
        map.set(sym, entry);
      }

      entry.total_amount += Number(d.amount) || 0;
      entry.payout_count += 1;
      if (d.account_id) entry.accounts.add(d.account_id);
      if (Number(d.dividend_per_share) > 0) {
        entry.dps_list.push(Number(d.dividend_per_share));
      }

      // Track latest payout date, qty and dps
      if (!entry.latest_date || (d.dividend_date && d.dividend_date > entry.latest_date)) {
        entry.latest_date = d.dividend_date ? d.dividend_date.slice(0, 10) : '';
        if (d.quantity) entry.latest_qty = d.quantity;
        if (d.dividend_per_share) entry.latest_dps = d.dividend_per_share;
      }
    }

    const list: ScriptDividendSummary[] = [];
    for (const [, e] of map.entries()) {
      const avg_dps =
        e.dps_list.length > 0
          ? e.dps_list.reduce((a, b) => a + b, 0) / e.dps_list.length
          : 0;
      list.push({
        symbol: e.symbol,
        total_amount: e.total_amount,
        payout_count: e.payout_count,
        latest_qty: e.latest_qty,
        latest_dps: e.latest_dps,
        avg_dps,
        latest_date: e.latest_date,
        accounts: Array.from(e.accounts),
      });
    }

    return list;
  }, [safeDividends]);

  // Sort Consolidated
  const handleConsSort = (field: string) => {
    if (consSortField === field) {
      setConsSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setConsSortField(field);
      const isNum = ['total_amount', 'payout_count', 'latest_qty', 'latest_dps', 'avg_dps'].includes(field);
      setConsSortOrder(isNum ? 'desc' : 'asc');
    }
  };

  const sortedConsolidated = useMemo(() => {
    if (!consSortField) return consolidatedDividends;
    return [...consolidatedDividends].sort((a, b) => {
      const aVal: any = (a as any)[consSortField];
      const bVal: any = (b as any)[consSortField];
      if (typeof aVal === 'string') {
        const res = aVal.localeCompare(bVal || '');
        return consSortOrder === 'asc' ? res : -res;
      }
      const numA = Number(aVal) || 0;
      const numB = Number(bVal) || 0;
      return consSortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [consolidatedDividends, consSortField, consSortOrder]);

  // Sort Ledger
  const handleLedgerSort = (field: string) => {
    if (ledgerSortField === field) {
      setLedgerSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setLedgerSortField(field);
      const isNum = ['quantity', 'dividend_per_share', 'amount'].includes(field);
      setLedgerSortOrder(isNum ? 'desc' : 'asc');
    }
  };

  const sortedLedger = useMemo(() => {
    if (!ledgerSortField) return safeDividends;
    return [...safeDividends].sort((a, b) => {
      const aVal: any = (a as any)[ledgerSortField];
      const bVal: any = (b as any)[ledgerSortField];
      if (typeof aVal === 'string') {
        const res = aVal.localeCompare(bVal || '');
        return ledgerSortOrder === 'asc' ? res : -res;
      }
      const numA = Number(aVal) || 0;
      const numB = Number(bVal) || 0;
      return ledgerSortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [safeDividends, ledgerSortField, ledgerSortOrder]);

  const renderSortIcon = (currentField: string, activeField: string, order: 'asc' | 'desc') => {
    if (activeField !== currentField) {
      return (
        <ChevronsUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500 opacity-40 group-hover:opacity-100 transition-opacity ml-1 inline-block shrink-0" />
      );
    }
    return order === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 ml-1 inline-block shrink-0" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 ml-1 inline-block shrink-0" />
    );
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDividend(id),
    onSuccess: () => {
      setDeletingDivId(null);
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (d: Dividend) =>
      api.updateDividend(
        d.dividend_id,
        d.account_id,
        d.symbol,
        editDate,
        Number(editAmount) || 0,
        Number(editQty) || 0,
        Number(editDps) || 0,
        editIsin,
        editRemarks
      ),
    onSuccess: () => {
      setEditingDividend(null);
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
    },
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && editingDividend) {
        setEditingDividend(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingDividend]);

  return (
    <div className="flex-1 min-h-0 overflow-auto p-2.5 sm:p-4 flex flex-col gap-3">
      {/* Dividends Container */}
      <div className="flex-1 min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm flex flex-col">
        {/* Simplified Compact Toolbar */}
        <div className="p-2.5 sm:p-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Account Selector Dropdown, Indian FY Filter & Symbol Search */}
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[200px]">
            {/* Account Selector */}
            <div className="relative flex items-center">
              <Users className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 absolute left-2.5 pointer-events-none" />
              <select
                value={selectedAccount}
                onChange={(e) => setSelectedAccount(e.target.value)}
                className="h-8 bg-slate-950 border border-slate-700/80 hover:border-slate-600 rounded-lg pl-8 pr-7 text-xs text-slate-200 font-medium focus:outline-none focus:border-amber-500 cursor-pointer appearance-none transition-colors"
              >
                <option value="CONSOLIDATED">🌐 Consolidated Family View</option>
                {safeAccounts.map((acc) => (
                  <option key={acc.account_id} value={acc.account_id}>
                    👤 {acc.user_name} ({acc.account_id})
                  </option>
                ))}
              </select>
              <div className="absolute right-2 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>

            {/* Indian Financial Year Selector */}
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 absolute left-2.5 pointer-events-none" />
              <select
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="h-8 bg-slate-950 border border-slate-700/80 hover:border-slate-600 rounded-lg pl-8 pr-7 text-xs text-slate-200 font-medium focus:outline-none focus:border-amber-500 cursor-pointer appearance-none transition-colors"
                title="Filter dividends by Indian Financial Year (Apr - Mar) or custom date range"
              >
                {INDIAN_FY_OPTIONS.map((fy) => (
                  <option key={fy.id} value={fy.id}>
                    {fy.label}
                  </option>
                ))}
              </select>
              <div className="absolute right-2 pointer-events-none text-slate-400 text-[10px]">▼</div>
            </div>

            {/* Custom Date Pickers when CUSTOM is selected */}
            {selectedFY === 'CUSTOM' && (
              <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 h-8 text-xs">
                <span className="text-[11px] text-slate-400 font-medium">From:</span>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-transparent text-slate-900 dark:text-white text-xs focus:outline-none cursor-pointer"
                />
                <span className="text-slate-500">→</span>
                <span className="text-[11px] text-slate-400 font-medium">To:</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-transparent text-slate-900 dark:text-white text-xs focus:outline-none cursor-pointer"
                />
                {(customStartDate || customEndDate) && (
                  <button
                    onClick={() => {
                      setCustomStartDate('');
                      setCustomEndDate('');
                    }}
                    className="text-[10px] text-slate-400 hover:text-white ml-0.5 font-bold cursor-pointer"
                    title="Clear custom date range"
                  >
                    ✕
                  </button>
                )}
              </div>
            )}

            {/* Symbol Filter */}
            <div className="relative min-w-[150px] max-w-xs flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Filter by ticker..."
                value={symbolFilter}
                onChange={(e) => setSymbolFilter(e.target.value.toUpperCase())}
                className="w-full h-8 bg-slate-950 border border-slate-700/80 rounded-lg pl-8 pr-7 text-xs text-slate-900 dark:text-white uppercase focus:outline-none focus:border-amber-500"
              />
              {symbolFilter && (
                <button
                  onClick={() => setSymbolFilter('')}
                  className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-200"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Right: View Mode Toggle, KPI Summary & Add Dividend CTA */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* View Mode Toggle: Consolidated vs Ledger */}
            <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
              <button
                onClick={() => setViewMode('consolidated')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === 'consolidated'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Consolidated view: Group dividends by stock ticker"
              >
                <span>📊 Consolidated By Script</span>
                <span
                  className={`text-[10px] px-1.5 rounded-full font-bold ${
                    viewMode === 'consolidated'
                      ? 'bg-amber-800/80 text-amber-100'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {consolidatedDividends.length}
                </span>
              </button>
              <button
                onClick={() => setViewMode('ledger')}
                className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === 'ledger'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Ledger view: Show every individual payout transaction"
              >
                <span>📝 All Transactions</span>
                <span
                  className={`text-[10px] px-1.5 rounded-full font-bold ${
                    viewMode === 'ledger'
                      ? 'bg-amber-800/80 text-amber-100'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {safeDividends.length}
                </span>
              </button>
            </div>

            {/* Metrics */}
            <div className="flex items-center gap-2.5 text-xs bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
              {selectedFY !== 'ALL' && (
                <>
                  <span className="fy-badge bg-amber-100 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 font-bold px-2 py-0.5 rounded text-[11px]">
                    {selectedFY === 'CUSTOM'
                      ? `${customStartDate || 'Start'} → ${customEndDate || 'Now'}`
                      : currentFYOption.shortLabel}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                </>
              )}
              <span className="text-slate-500 dark:text-slate-400">
                Payouts:{' '}
                <strong className="text-slate-900 dark:text-white font-bold">
                  {safeDividends.length}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-500 dark:text-slate-400">
                Total:{' '}
                <strong className="text-amber-600 dark:text-amber-300 font-bold">
                  ₹{totalDividend.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </span>
            </div>

            {/* Record Dividend Button */}
            <button
              onClick={() => openEntryModal('dividend')}
              className="h-8 px-3 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Dividend</span>
            </button>
          </div>
        </div>

        {/* View Mode 1: Consolidated by Script Table */}
        {viewMode === 'consolidated' ? (
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/90 sticky top-0 z-10 border-b border-slate-800 shadow-sm backdrop-blur text-slate-300">
                <tr>
                  <th
                    onClick={() => handleConsSort('symbol')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors w-40"
                  >
                    <Tooltip content="Sort by Stock Symbol" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>Stock Symbol</span>
                        {renderSortIcon('symbol', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('total_amount')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-amber-300 text-amber-400 transition-colors"
                  >
                    <Tooltip content="Sort by Total Net Dividends" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Total Dividends</span>
                        {renderSortIcon('total_amount', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('payout_count')}
                    className="py-2.5 px-3 font-semibold text-center cursor-pointer select-none group hover:text-white transition-colors w-28"
                  >
                    <Tooltip content="Sort by Number of Dividend Payouts" side="bottom" className="w-full justify-center">
                      <div className="flex items-center justify-center gap-1">
                        <span>Payouts</span>
                        {renderSortIcon('payout_count', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('latest_qty')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Latest Eligible Shares" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Latest Shares</span>
                        {renderSortIcon('latest_qty', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('latest_dps')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Latest Dividend Per Share" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Latest DPS (₹)</span>
                        {renderSortIcon('latest_dps', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('avg_dps')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Historical Average DPS" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Avg DPS (₹)</span>
                        {renderSortIcon('avg_dps', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleConsSort('latest_date')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Most Recent Payout Date" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>Latest Payout</span>
                        {renderSortIcon('latest_date', consSortField, consSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Account(s)</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-36">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedConsolidated.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-16 text-center text-slate-500">
                      No dividend distributions match the active search or filters. Click &quot;Record Dividend&quot; or import a statement.
                    </td>
                  </tr>
                ) : (
                  sortedConsolidated.map((item) => (
                    <tr
                      key={item.symbol}
                      onClick={() => openDividendAuditModal(item.symbol)}
                      className="hover:bg-slate-800/40 cursor-pointer select-none transition-colors group"
                    >
                      {/* Stock Symbol */}
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-500 dark:text-amber-300">
                        <div className="flex items-center gap-1.5">
                          <Tooltip content={`Click to inspect all ${item.payout_count} dividend transactions for ${item.symbol}`} side="top">
                            <span className="cursor-pointer hover:underline decoration-amber-400 underline-offset-2">{item.symbol}</span>
                          </Tooltip>
                        </div>
                      </td>

                      {/* Total Net Dividends */}
                      <td className="py-2.5 px-3 text-right font-bold text-amber-600 dark:text-amber-300 text-sm font-mono">
                        ₹{item.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      {/* Payout Count */}
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                          {item.payout_count} {item.payout_count === 1 ? 'payout' : 'payouts'}
                        </span>
                      </td>

                      {/* Latest Shares */}
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300 font-medium">
                        {item.latest_qty > 0 ? item.latest_qty.toLocaleString('en-IN') : '—'}
                      </td>

                      {/* Latest DPS */}
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                        {item.latest_dps > 0 ? `₹${item.latest_dps.toFixed(2)}` : '—'}
                      </td>

                      {/* Avg DPS */}
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                        {item.avg_dps > 0 ? `₹${item.avg_dps.toFixed(2)}` : '—'}
                      </td>

                      {/* Latest Payout Date */}
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                        {item.latest_date || '—'}
                      </td>

                      {/* Accounts */}
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        <div className="flex flex-wrap gap-1">
                          {item.accounts.map((acc) => (
                            <span
                              key={acc}
                              className="text-[10px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 font-medium text-slate-300"
                            >
                              {acc}
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* Action Button: View Payouts */}
                      <td className="py-2.5 px-3 text-center">
                        <Tooltip content={`View transactions for ${item.symbol}`} side="top">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openDividendAuditModal(item.symbol);
                            }}
                            className="h-7 px-2.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Coins className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                            <span>View Payouts</span>
                            <ExternalLink className="w-3 h-3 opacity-60" />
                          </button>
                        </Tooltip>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* View Mode 2: Detailed Line-by-Line Ledger Table */
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/90 sticky top-0 z-10 border-b border-slate-800 shadow-sm backdrop-blur text-slate-300">
                <tr>
                  <th
                    onClick={() => handleLedgerSort('dividend_date')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Posting Date" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>Posting Date</span>
                        {renderSortIcon('dividend_date', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('account_id')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Account ID" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>Account</span>
                        {renderSortIcon('account_id', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('symbol')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Stock Symbol" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>Stock Symbol</span>
                        {renderSortIcon('symbol', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('quantity')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Shares Held" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Shares Held</span>
                        {renderSortIcon('quantity', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('dividend_per_share')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by Dividend Per Share" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>DPS (₹)</span>
                        {renderSortIcon('dividend_per_share', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('amount')}
                    className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-amber-300 text-amber-400 transition-colors"
                  >
                    <Tooltip content="Sort by Total Net Amount" side="bottom" className="w-full justify-end">
                      <div className="flex items-center justify-end gap-1">
                        <span>Total Net (₹)</span>
                        {renderSortIcon('amount', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th
                    onClick={() => handleLedgerSort('isin')}
                    className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                  >
                    <Tooltip content="Sort by ISIN" side="bottom">
                      <div className="flex items-center gap-1">
                        <span>ISIN</span>
                        {renderSortIcon('isin', ledgerSortField, ledgerSortOrder)}
                      </div>
                    </Tooltip>
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Remarks</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-24">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedLedger.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-16 text-center text-slate-500">
                      No dividend distributions recorded. Click &quot;Record Dividend&quot; or import a statement.
                    </td>
                  </tr>
                ) : (
                  sortedLedger.map((d) => (
                    <tr
                      key={d.dividend_id}
                      onDoubleClick={() => openDividendAuditModal(d.symbol)}
                      className="hover:bg-slate-800/40 cursor-pointer select-none transition-colors"
                    >
                      <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-1.5">
                          <span>{d.dividend_date.slice(0, 10)}</span>
                          <span className="fy-badge text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700/70 shadow-2xs">
                            {getIndianFY(d.dividend_date)}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300 font-medium">
                        {d.account_id}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-amber-500 dark:text-amber-300">
                        <Tooltip content={`Double-click to view all dividend transactions for ${d.symbol}`} side="top">
                          <span className="cursor-pointer hover:underline decoration-amber-400 underline-offset-2">{d.symbol}</span>
                        </Tooltip>
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {d.quantity || '-'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                        {d.dividend_per_share > 0 ? `₹${d.dividend_per_share.toFixed(2)}` : '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-amber-600 dark:text-amber-300 font-mono">
                        ₹{d.amount.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500 dark:text-slate-400">
                        {d.isin || '-'}
                      </td>
                      <td className="py-2 px-3 text-slate-500 dark:text-slate-400 truncate max-w-xs">
                        {d.remarks || '-'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Tooltip content="Edit dividend entry" side="top">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingDividend(d);
                                setEditDate(d.dividend_date.slice(0, 10));
                                setEditQty(String(d.quantity || 0));
                                setEditDps(String(d.dividend_per_share || 0));
                                setEditAmount(String(d.amount || 0));
                                setEditRemarks(d.remarks || '');
                                setEditIsin(d.isin || '');
                              }}
                              className="p-1 rounded text-slate-400 hover:text-amber-500 hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </Tooltip>

                          {deletingDivId === d.dividend_id ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteMutation.mutate(d.dividend_id);
                                }}
                                disabled={deleteMutation.isPending}
                                className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeletingDivId(null);
                                }}
                                className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <Tooltip content="Delete dividend entry" side="top">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeletingDivId(d.dividend_id);
                                }}
                                className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Dividend Modal Popup */}
      {editingDividend && (
        <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 md:p-6 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden">
            {/* Header: fixed / shrink-0 */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-500 dark:text-amber-400 border border-amber-500/20">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Edit Dividend ({editingDividend.symbol})
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {editingDividend.account_id} • ID: {editingDividend.dividend_id.slice(0, 8)}...
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingDividend(null)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Form Body */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5 text-xs">
              <div>
                <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Posting Date</label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Shares Held (Qty)</label>
                  <input
                    type="number"
                    value={editQty}
                    onChange={(e) => {
                      const q = e.target.value;
                      setEditQty(q);
                      const numQ = Number(q) || 0;
                      const numD = Number(editDps) || 0;
                      if (numQ > 0 && numD > 0) {
                        setEditAmount((numQ * numD).toFixed(2));
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">DPS (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editDps}
                    onChange={(e) => {
                      const dps = e.target.value;
                      setEditDps(dps);
                      const numQ = Number(editQty) || 0;
                      const numD = Number(dps) || 0;
                      if (numQ > 0 && numD > 0) {
                        setEditAmount((numQ * numD).toFixed(2));
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Total Net Dividend (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-amber-600 dark:text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">ISIN</label>
                <input
                  type="text"
                  value={editIsin}
                  onChange={(e) => setEditIsin(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  placeholder="e.g. INE002A01018"
                />
              </div>

              <div>
                <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Remarks / Corporate Action Note</label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  placeholder="e.g. Interim Dividend FY24..."
                />
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                <span className="shrink-0 text-base leading-none">💡</span>
                <span className="leading-relaxed">
                  <strong>Net Exposure Recalculation:</strong> Updating dividend proceeds dynamically recalibrates the active offset against ACB when &quot;Offset Dividends&quot; is enabled.
                </span>
              </div>
            </div>

            {/* Fixed Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/95 flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditingDividend(null)}
                className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-800 transition-colors cursor-pointer text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!editDate || !editAmount || Number(editAmount) <= 0 || updateMutation.isPending}
                onClick={() => updateMutation.mutate(editingDividend)}
                className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer text-xs"
              >
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
