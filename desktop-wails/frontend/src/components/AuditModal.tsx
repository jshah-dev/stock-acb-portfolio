import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { Transaction } from '../types/models';
import { Tooltip } from './ui/Tooltip';
import {
  X,
  Search,
  Trash2,
  Edit3,
  ArrowRight,
  Coins,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Calendar,
} from 'lucide-react';

export const AuditModal: React.FC = () => {
  const {
    isAuditOpen,
    closeAuditModal,
    auditFilterSymbol,
    selectedAccount,
    openDividendAuditModal,
    cutoffDate,
  } = useStore();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState(auditFilterSymbol || '');
  const [tradeCutoffDate, setTradeCutoffDate] = useState(cutoffDate || '');
  const [editingTrade, setEditingTrade] = useState<Transaction | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editReason, setEditReason] = useState('');
  const [deletingTradeId, setDeletingTradeId] = useState<string | null>(null);

  // Sync state whenever modal opens or external filters change
  useEffect(() => {
    if (isAuditOpen) {
      setSearch(auditFilterSymbol || '');
      setTradeCutoffDate(cutoffDate || '');
    }
  }, [isAuditOpen, auditFilterSymbol, cutoffDate]);

  const { data: symbolMappings = [] } = useQuery({
    queryKey: ['symbolMappings'],
    queryFn: () => api.getSymbolMappings(),
    enabled: isAuditOpen,
  });

  const { data: trades = [] } = useQuery({
    queryKey: ['transactions', selectedAccount],
    queryFn: () => api.getAllTransactions(selectedAccount),
    enabled: isAuditOpen,
  });

  const deleteMutation = useMutation({
    mutationFn: (tradeID: string) => api.deleteTransaction(tradeID),
    onSuccess: () => {
      setDeletingTradeId(null);
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (t: Transaction) =>
      api.updateTransaction(
        t.trade_id,
        t.account_id,
        t.symbol,
        t.transaction_type,
        Number(editQty),
        Number(editPrice),
        editDate,
        `${t.notes || ''} [Edited: ${editReason}]`.trim()
      ),
    onSuccess: () => {
      setEditingTrade(null);
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
    },
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingTrade) {
          setEditingTrade(null);
        } else if (isAuditOpen) {
          closeAuditModal();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingTrade, isAuditOpen, closeAuditModal]);

  const safeTrades = useMemo(() => (Array.isArray(trades) ? trades : []), [trades]);

  const mappedSources = useMemo(() => {
    if (!search.trim() || !Array.isArray(symbolMappings)) return [];
    const q = search.trim().toUpperCase();
    return symbolMappings
      .filter((m) => (m.target_symbol || '').toUpperCase() === q)
      .map((m) => (m.source_symbol || '').toUpperCase());
  }, [symbolMappings, search]);

  const filteredTrades = useMemo(() => {
    let result = safeTrades;

    // Filter by cutoff date if provided
    if (tradeCutoffDate) {
      result = result.filter(
        (t) => t.trade_date && t.trade_date.slice(0, 10) <= tradeCutoffDate
      );
    }

    if (!search.trim()) return result;
    const q = search.trim().toUpperCase();
    const isSpecificScript = Boolean(auditFilterSymbol && q === auditFilterSymbol.toUpperCase());

    return result.filter((t) => {
      const sym = (t.symbol || '').toUpperCase();
      const acc = (t.account_id || '').toUpperCase();
      const tid = (t.trade_id || '').toUpperCase();

      if (isSpecificScript) {
        // Strict match on the selected script or any of its mapped predecessor tickers
        return sym === q || mappedSources.includes(sym);
      }

      // General user search
      return (
        sym === q ||
        sym.includes(q) ||
        mappedSources.includes(sym) ||
        acc.includes(q) ||
        tid.includes(q)
      );
    });
  }, [safeTrades, search, auditFilterSymbol, mappedSources, tradeCutoffDate]);

  const [sortField, setSortField] = useState<string>('trade_date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      const isNum = ['quantity', 'price', 'total'].includes(field);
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
      <ChevronUp className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 ml-1 inline-block shrink-0" />
    ) : (
      <ChevronDown className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 ml-1 inline-block shrink-0" />
    );
  };

  const sortedTrades = useMemo(() => {
    if (!sortField) return filteredTrades;
    return [...filteredTrades].sort((a, b) => {
      let aVal: any = (a as any)[sortField];
      let bVal: any = (b as any)[sortField];

      if (sortField === 'total') {
        aVal = (a.quantity || 0) * (a.price || 0);
        bVal = (b.quantity || 0) * (b.price || 0);
      } else if (typeof aVal === 'string') {
        const res = aVal.localeCompare(bVal || '');
        return sortOrder === 'asc' ? res : -res;
      }

      const numA = Number(aVal) || 0;
      const numB = Number(bVal) || 0;
      return sortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [filteredTrades, sortField, sortOrder]);

  if (!isAuditOpen) return null;

  const handleClose = () => {
    setSearch('');
    closeAuditModal();
  };

  const handleClearFilter = () => {
    setSearch('');
    useStore.setState({ auditFilterSymbol: '' });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-5xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              All Trades Ledger
              {auditFilterSymbol && (
                <div className="flex items-center gap-1.5 bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded text-xs font-mono">
                  <span>Script: <strong>{auditFilterSymbol}</strong></span>
                  <button
                    onClick={handleClearFilter}
                    className="hover:text-white ml-0.5 font-bold"
                    title="Clear filter to show all trades"
                  >
                    ×
                  </button>
                </div>
              )}
            </h3>
            <p className="text-xs text-slate-400">Complete historical trade audit log & transaction editor</p>
          </div>
          <button
            onClick={handleClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Bar & Actions */}
        <div className="p-3 pr-4 sm:pr-8 md:pr-12 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter by symbol, account, or trade ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
            {search && (
              <button
                onClick={handleClearFilter}
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-white"
                title="Clear filter"
              >
                ×
              </button>
            )}
          </div>
          
          <div className="flex items-center gap-3">
            {/* Cutoff Date Filter */}
            <div
              onClick={(e) => {
                const input = (e.currentTarget.querySelector('input[type="date"]') as HTMLInputElement);
                if (input && typeof input.showPicker === 'function' && e.target !== input) {
                  try { input.showPicker(); } catch {}
                }
              }}
              className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 hover:border-slate-700 px-2.5 h-7 rounded-lg text-xs cursor-pointer transition-colors"
              title="Click anywhere on this badge or use the picker to set a cutoff date"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0 pointer-events-none" />
              <span className="text-[11px] text-slate-400 font-medium select-none pointer-events-none">Trades Until:</span>
              <input
                type="date"
                value={tradeCutoffDate}
                onChange={(e) => setTradeCutoffDate(e.target.value)}
                className="bg-transparent text-slate-200 text-xs focus:outline-none cursor-pointer"
                title="Show trades executed on or before this date"
              />
              {tradeCutoffDate && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTradeCutoffDate('');
                  }}
                  className="text-[10px] text-slate-400 hover:text-white ml-0.5 font-bold cursor-pointer"
                  title="Clear date filter"
                >
                  ✕
                </button>
              )}
            </div>

            {auditFilterSymbol && (
              <button
                onClick={() => {
                  handleClose();
                  openDividendAuditModal(auditFilterSymbol);
                }}
                className="h-7 px-2.5 bg-amber-950/60 hover:bg-amber-900/70 text-amber-300 border border-amber-800/70 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                title={`View dividend payouts for ${auditFilterSymbol}`}
              >
                <Coins className="w-3.5 h-3.5 text-amber-400" />
                <span>View {auditFilterSymbol} Dividends</span>
              </button>
            )}
            <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Showing <strong className="text-slate-900 dark:text-white font-bold">{filteredTrades.length}</strong> of{' '}
              <strong className="text-slate-900 dark:text-white font-bold">{safeTrades.length}</strong> records
              {tradeCutoffDate && (
                <span className="ml-1 text-[11px] text-emerald-400 font-mono font-medium">
                  (≤ {tradeCutoffDate})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Trades Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400 z-10">
              <tr>
                <th
                  onClick={() => handleSort('trade_date')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Trade Date" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>Trade Date</span>
                      {renderSortIcon('trade_date')}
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
                  onClick={() => handleSort('symbol')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Stock Symbol" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>Symbol</span>
                      {renderSortIcon('symbol')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('transaction_type')}
                  className="py-2.5 px-3 font-semibold cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Transaction Type" side="bottom">
                    <div className="flex items-center gap-1">
                      <span>Type</span>
                      {renderSortIcon('transaction_type')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('quantity')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Trade Quantity" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Quantity</span>
                      {renderSortIcon('quantity')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('price')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Execution Price" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Price (₹)</span>
                      {renderSortIcon('price')}
                    </div>
                  </Tooltip>
                </th>
                <th
                  onClick={() => handleSort('total')}
                  className="py-2.5 px-3 font-semibold text-right cursor-pointer select-none group hover:text-white transition-colors"
                >
                  <Tooltip content="Sort by Total Gross Trade Value" side="bottom" className="w-full justify-end">
                    <div className="flex items-center justify-end gap-1">
                      <span>Total (₹)</span>
                      {renderSortIcon('total')}
                    </div>
                  </Tooltip>
                </th>
                <th className="py-2.5 px-3 font-semibold">Notes</th>
                <th className="py-2.5 px-3 font-semibold text-center w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sortedTrades.map((t) => (
                <tr key={t.trade_id} className="hover:bg-slate-800/40">
                  <td className="py-2 px-3 text-slate-400">{t.trade_date}</td>
                  <td className="py-2 px-3 text-slate-300 font-medium">{t.account_id}</td>
                  <td className="py-2 px-3 text-white font-bold">{t.symbol}</td>
                  <td className="py-2 px-3">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        t.transaction_type === 'BUY'
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                          : 'bg-rose-950 text-rose-400 border border-rose-800/60'
                      }`}
                    >
                      {t.transaction_type}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-200">{t.quantity}</td>
                  <td className="py-2 px-3 text-right text-slate-200">
                    ₹{Number(t.price).toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right font-medium text-white">
                    ₹{(t.quantity * t.price).toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-slate-400 truncate max-w-xs">{t.notes || '-'}</td>
                  <td className="py-2 px-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <Tooltip content="Edit trade" side="top">
                        <button
                          onClick={() => {
                            setEditingTrade(t);
                            setEditQty(String(t.quantity));
                            setEditPrice(String(t.price));
                            setEditDate(t.trade_date);
                            setEditReason('');
                          }}
                          className="p-1 rounded text-slate-400 hover:text-blue-400 hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </Tooltip>
                      {deletingTradeId === t.trade_id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => deleteMutation.mutate(t.trade_id)}
                            disabled={deleteMutation.isPending}
                            className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setDeletingTradeId(null)}
                            className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <Tooltip content="Delete trade" side="top">
                          <button
                            onClick={() => setDeletingTradeId(t.trade_id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Edit Trade Modal Popup */}
        {editingTrade && (
          <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 md:p-6 animate-in fade-in">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden">
              {/* Header: fixed / shrink-0 */}
              <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-500/20">
                    <Edit3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Edit Trade ({editingTrade.symbol})
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {editingTrade.account_id} • {editingTrade.transaction_type} • ID: {editingTrade.trade_id.slice(0, 8)}...
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingTrade(null)}
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Quantity</label>
                    <input
                      type="number"
                      value={editQty}
                      onChange={(e) => setEditQty(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Price (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">Trade Date & Time</label>
                  <input
                    type="text"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500"
                    placeholder="YYYY-MM-DD HH:MM:SS"
                  />
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-400 font-medium block mb-1">
                    Reason for Change <span className="text-amber-500 font-semibold">(Mandatory)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Split 1:2, bonus issue correction, brokerage adjustment..."
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                  <span className="shrink-0 text-base leading-none">⚠️</span>
                  <span className="leading-relaxed">
                    <strong>Audit Trail Note:</strong> Modifying historical trade values will trigger an automated recalculation of ACB, cumulative exposure, and risk-free status across the portfolio.
                  </span>
                </div>
              </div>

              {/* Fixed Footer */}
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/95 flex justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingTrade(null)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-800 transition-colors cursor-pointer text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editReason.trim() || !editQty || !editPrice || updateMutation.isPending}
                  onClick={() => updateMutation.mutate(editingTrade)}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer text-xs"
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

