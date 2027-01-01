import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { Dividend } from '../types/models';
import { INDIAN_FY_OPTIONS, getIndianFY } from '../types/financialYear';
import { Tooltip } from './ui/Tooltip';
import { ResizableModal } from './ui/ResizableModal';
import { X, Search, Trash2, Coins, TrendingUp, Plus, Users, Calendar, Edit3, ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';

export const DividendAuditModal: React.FC = () => {
  const {
    isDividendAuditOpen,
    dividendAuditSymbol,
    closeDividendAuditModal,
    selectedAccount,
    openAuditModal,
    openEntryModal,
  } = useStore();
  const queryClient = useQueryClient();

  const [modalAccount, setModalAccount] = useState<string>(selectedAccount);
  const [search, setSearch] = useState<string>('');
  const [deletingDivId, setDeletingDivId] = useState<string | null>(null);

  // Financial Year Filter State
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
        effectiveEndDate: '',
      };
    }
    return {
      effectiveStartDate: currentFYOption.startDate,
      effectiveEndDate: currentFYOption.endDate,
    };
  }, [selectedFY, currentFYOption, customStartDate, customEndDate]);

  // Edit Single Dividend State
  const [editingDividend, setEditingDividend] = useState<Dividend | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editDps, setEditDps] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editIsin, setEditIsin] = useState('');

  // Sync state when modal opens
  useEffect(() => {
    if (isDividendAuditOpen) {
      setModalAccount(selectedAccount);
      setSearch('');
      setSelectedFY('ALL');
      setCustomStartDate('');
      setCustomEndDate('');
      setDeletingDivId(null);
      setEditingDividend(null);
    }
  }, [isDividendAuditOpen, selectedAccount]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDividendAuditOpen && !editingDividend) {
        closeDividendAuditModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDividendAuditOpen, editingDividend, closeDividendAuditModal]);

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
    enabled: isDividendAuditOpen,
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const { data: dividends = [], isLoading } = useQuery({
    queryKey: ['dividends', modalAccount, dividendAuditSymbol, effectiveStartDate, effectiveEndDate],
    queryFn: () => api.getDividends(modalAccount, dividendAuditSymbol, effectiveStartDate, effectiveEndDate, 0),
    enabled: isDividendAuditOpen && !!dividendAuditSymbol,
  });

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

  const safeDividends = useMemo(() => (Array.isArray(dividends) ? dividends : []), [dividends]);

  // Aggregate Metrics for this script
  const totalAmount = useMemo(
    () => safeDividends.reduce((acc, d) => acc + (Number(d.amount) || 0), 0),
    [safeDividends]
  );

  const avgDPS = useMemo(() => {
    const valid = safeDividends.filter((d) => (Number(d.dividend_per_share) || 0) > 0);
    if (valid.length === 0) return 0;
    return valid.reduce((acc, d) => acc + Number(d.dividend_per_share), 0) / valid.length;
  }, [safeDividends]);

  // Search filtering within the script's dividend transactions
  const filteredDividends = useMemo(() => {
    if (!search.trim()) return safeDividends;
    const q = search.trim().toUpperCase();
    return safeDividends.filter(
      (d) =>
        (d.account_id || '').toUpperCase().includes(q) ||
        (d.remarks || '').toUpperCase().includes(q) ||
        (d.isin || '').toUpperCase().includes(q) ||
        (d.dividend_date || '').includes(q)
    );
  }, [safeDividends, search]);

  const [sortField, setSortField] = useState<string>('dividend_date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      const isNum = ['quantity', 'dividend_per_share', 'amount'].includes(field);
      setSortOrder(isNum ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (field: string) => {
    if (sortField !== field) {
      return (
        <ChevronsUpDown className="w-3 h-3 text-slate-400 dark:text-slate-500 opacity-40 group-hover:opacity-100 transition-opacity ml-1 inline-block shrink-0" />
      );
    }
    return sortOrder === 'asc' ? (
      <ChevronUp className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 ml-1 inline-block shrink-0" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 ml-1 inline-block shrink-0" />
    );
  };

  const sortedDividends = useMemo(() => {
    if (!sortField) return filteredDividends;
    return [...filteredDividends].sort((a, b) => {
      const aVal: any = (a as any)[sortField];
      const bVal: any = (b as any)[sortField];
      if (typeof aVal === 'string') {
        const res = aVal.localeCompare(bVal || '');
        return sortOrder === 'asc' ? res : -res;
      }
      const numA = Number(aVal) || 0;
      const numB = Number(bVal) || 0;
      return sortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [filteredDividends, sortField, sortOrder]);

  if (!isDividendAuditOpen || !dividendAuditSymbol) return null;

  return (
    <ResizableModal
      defaultWidth={1040}
      defaultHeight={680}
      minWidth={560}
      minHeight={380}
      storageKey="modal_dividend_audit"
      className="animate-in fade-in"
      onBackdropClick={closeDividendAuditModal}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Dividend Transactions</span>
                <span className="text-xs bg-amber-950 text-amber-300 border border-amber-800/80 px-2 py-0.5 rounded font-mono font-bold">
                  {dividendAuditSymbol}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                All historical corporate dividend payouts & distributions for {dividendAuditSymbol}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                closeDividendAuditModal();
                openAuditModal(dividendAuditSymbol);
              }}
              className="h-8 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title={`View trades ledger for ${dividendAuditSymbol}`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>View Trades</span>
            </button>

            <button
              onClick={closeDividendAuditModal}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar & KPI Badges */}
        <div className="p-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Account Selector, FY Filter & Search */}
          <div className="flex items-center gap-2.5 flex-wrap flex-1 min-w-[320px]">
            {/* Account Selector */}
            <div className="relative flex items-center">
              <Users className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 pointer-events-none" />
              <select
                value={modalAccount}
                onChange={(e) => setModalAccount(e.target.value)}
                className="h-8 bg-slate-900 border border-slate-700/80 hover:border-slate-600 rounded-lg pl-8 pr-7 text-xs text-slate-200 font-medium focus:outline-none focus:border-amber-500 cursor-pointer appearance-none transition-colors"
              >
                <option value="CONSOLIDATED">🌐 Consolidated View</option>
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
              <Calendar className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 pointer-events-none" />
              <select
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="h-8 bg-slate-900 border border-slate-700/80 hover:border-slate-600 rounded-lg pl-8 pr-7 text-xs text-slate-200 font-medium focus:outline-none focus:border-amber-500 cursor-pointer appearance-none transition-colors"
                title="Filter payouts by Indian Financial Year (Apr - Mar) or custom date range"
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
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 h-8 text-xs">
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

            {/* In-table Search */}
            <div className="relative min-w-[150px] max-w-xs flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Filter remarks, date, ISIN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-8 bg-slate-900 border border-slate-700/80 rounded-lg pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-white"
                  title="Clear search"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Right: Metrics & Add Dividend */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 text-xs bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800">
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
                Payouts: <strong className="text-slate-900 dark:text-white font-mono font-bold">{safeDividends.length}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-500 dark:text-slate-400">
                Avg DPS:{' '}
                <strong className="text-slate-800 dark:text-slate-200 font-mono font-semibold">
                  {avgDPS > 0 ? `₹${avgDPS.toFixed(2)}` : '—'}
                </strong>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="text-slate-500 dark:text-slate-400">
                Total Received:{' '}
                <strong className="text-amber-600 dark:text-amber-300 font-bold font-mono">
                  ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </strong>
              </span>
            </div>

            <button
              onClick={() => {
                closeDividendAuditModal();
                openEntryModal('dividend');
              }}
              className="h-8 px-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              title={`Record new dividend for ${dividendAuditSymbol}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Dividend</span>
            </button>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400 z-10">
              <tr>
                <th
                  onClick={() => handleSort('dividend_date')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Posting Date" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>Posting Date</span>
                      {renderSortIcon('dividend_date')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('account_id')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Account ID" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>Account</span>
                      {renderSortIcon('account_id')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('quantity')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Shares Held" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Shares Held</span>
                      {renderSortIcon('quantity')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('dividend_per_share')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Dividend Per Share" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>DPS (₹)</span>
                      {renderSortIcon('dividend_per_share')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('amount')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-amber-300 text-amber-400 transition-colors"
                >
                  <Tooltip content="Sort by Total Net Amount" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Net Amount (₹)</span>
                      {renderSortIcon('amount')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('isin')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by ISIN" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>ISIN</span>
                      {renderSortIcon('isin')}
                    </div>
                  </Tooltip>
                </th>
                <th className="py-2.5 px-3 font-semibold">Remarks</th>
                <th className="py-2.5 px-3 font-semibold text-center w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedDividends.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-slate-500">
                    {isLoading ? (
                      'Loading dividend transactions...'
                    ) : (
                      <>
                        No dividend transactions found for <strong className="text-slate-800 dark:text-slate-200">{dividendAuditSymbol}</strong>
                        {search && ' matching active filter'}.
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                sortedDividends.map((d) => (
                  <tr key={d.dividend_id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>{d.dividend_date.slice(0, 10)}</span>
                        <span className="fy-badge text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700/70 shadow-2xs">
                          {getIndianFY(d.dividend_date)}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 font-medium">{d.account_id}</td>
                    <td className="py-2.5 px-3 text-right text-slate-300 font-mono">
                      {d.quantity ? d.quantity.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300 font-mono">
                      {d.dividend_per_share > 0 ? `₹${d.dividend_per_share.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-amber-300 font-mono">
                      ₹{d.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">{d.isin || '—'}</td>
                    <td className="py-2.5 px-3 text-slate-400 truncate max-w-xs">{d.remarks || '—'}</td>
                    <td className="py-2.5 px-3 text-center">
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
                            className="p-1 rounded text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </Tooltip>

                        {deletingDivId === d.dividend_id ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => deleteMutation.mutate(d.dividend_id)}
                              disabled={deleteMutation.isPending}
                              className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setDeletingDivId(null)}
                              className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <Tooltip content="Delete this dividend entry" side="top">
                            <button
                              onClick={() => setDeletingDivId(d.dividend_id)}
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

        {/* Footer */}
        <div className="p-3 pr-8 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 shrink-0">
          <div>
            Showing <strong className="text-slate-900 dark:text-white font-bold">{filteredDividends.length}</strong> of{' '}
            <strong className="text-slate-900 dark:text-white font-bold">{safeDividends.length}</strong> dividend payouts for{' '}
            <strong className="text-amber-600 dark:text-amber-300 font-mono font-bold">{dividendAuditSymbol}</strong>
          </div>
          <button
            onClick={closeDividendAuditModal}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-medium transition-colors"
          >
            Close
          </button>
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
    </ResizableModal>
  );
};
