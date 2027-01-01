import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { ResizableModal } from './ui/ResizableModal';
import { PlusCircle, X, Sparkles, TrendingUp, Coins, CheckCircle2 } from 'lucide-react';

export const ManualTradeModal: React.FC = () => {
  const {
    isAddTradeOpen,
    setIsAddTradeOpen,
    entryModalTab,
    setEntryModalTab,
    selectedAccount,
  } = useStore();
  const queryClient = useQueryClient();

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
    enabled: isAddTradeOpen,
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  // Common form state
  const [accId, setAccId] = useState(
    selectedAccount !== 'CONSOLIDATED' ? selectedAccount : 'ZERODHA_SELF'
  );
  const [symbol, setSymbol] = useState('');

  // Trade form state
  const [type, setType] = useState<'BUY' | 'SELL'>('BUY');
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [tradeDate, setTradeDate] = useState(
    new Date().toISOString().slice(0, 19).replace('T', ' ')
  );
  const [notes, setNotes] = useState('');

  // Dividend form state
  const [divDate, setDivDate] = useState(new Date().toISOString().slice(0, 10));
  const [divAmount, setDivAmount] = useState('');
  const [divQty, setDivQty] = useState('');
  const [divDps, setDivDps] = useState('');
  const [divIsin, setDivIsin] = useState('');
  const [divRemarks, setDivRemarks] = useState('');

  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Mutations
  const addTradeMutation = useMutation({
    mutationFn: () =>
      api.insertManualTransaction(
        accId,
        symbol.toUpperCase().trim(),
        type,
        Number(qty),
        Number(price),
        tradeDate,
        notes.trim()
      ),
    onSuccess: () => {
      setSymbol('');
      setQty('');
      setPrice('');
      setNotes('');
      setIsAddTradeOpen(false);
      queryClient.invalidateQueries();
    },
  });

  const addDividendMutation = useMutation({
    mutationFn: () =>
      api.insertDividend(
        accId,
        symbol.toUpperCase().trim(),
        `${divDate} 00:00:00`,
        Number(divAmount),
        Number(divQty || 0),
        Number(divDps || 0),
        divIsin.trim(),
        divRemarks.trim()
      ),
    onSuccess: () => {
      setSymbol('');
      setDivAmount('');
      setDivQty('');
      setDivDps('');
      setDivIsin('');
      setDivRemarks('');
      setIsAddTradeOpen(false);
      queryClient.invalidateQueries();
    },
  });

  if (!isAddTradeOpen) return null;

  return (
    <ResizableModal
      defaultWidth={500}
      defaultHeight={600}
      minWidth={360}
      minHeight={380}
      storageKey="modal_manual_trade"
      onBackdropClick={() => setIsAddTradeOpen(false)}
    >
        {/* Header with Segmented Tab Switcher */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setEntryModalTab('trade')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                entryModalTab === 'trade'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Stock Trade
            </button>
            <button
              type="button"
              onClick={() => setEntryModalTab('dividend')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                entryModalTab === 'dividend'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              Dividend Payout
            </button>
          </div>

          <button
            onClick={() => setIsAddTradeOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* Tab 1: Manual Stock Trade Form */}
        {/* ------------------------------------------------------------- */}
        {entryModalTab === 'trade' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3.5 text-xs">
            {/* Account */}
            <div>
              <label className="text-slate-400 block mb-1">Target Family Account</label>
              <select
                value={accId}
                onChange={(e) => setAccId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500 font-medium"
              >
                {safeAccounts.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.user_name} ({a.account_id})
                  </option>
                ))}
              </select>
            </div>

            {/* Symbol */}
            <div>
              <label className="text-slate-400 block mb-1">Stock Ticker Symbol</label>
              <input
                type="text"
                placeholder="e.g. TCS, INFY, RELIANCE"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-bold uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Order Side Toggle */}
            <div>
              <label className="text-slate-400 block mb-1">Order Side</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setType('BUY')}
                  className={`py-2 rounded-lg font-bold border transition-all ${
                    type === 'BUY'
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => setType('SELL')}
                  className={`py-2 rounded-lg font-bold border transition-all ${
                    type === 'SELL'
                      ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  SELL
                </button>
              </div>
            </div>

            {/* Quantity & Price */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-400 block mb-1">Quantity (Shares)</label>
                <input
                  type="number"
                  min="1"
                  placeholder="100"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-400">Execution Price (₹)</label>
                  <button
                    type="button"
                    onClick={() => setPrice('0.00')}
                    className="text-[10px] text-emerald-400 hover:text-emerald-300 flex items-center gap-0.5 font-medium"
                    title="Bonus issue has ₹0.00 acquisition price"
                  >
                    <Sparkles className="w-2.5 h-2.5" /> Bonus (₹0)
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="150.00"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Trade Timestamp */}
            <div>
              <label className="text-slate-400 block mb-1">Trade Timestamp</label>
              <input
                type="text"
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Notes */}
            <div>
              <label className="text-slate-400 block mb-1">Notes / Narration</label>
              <input
                type="text"
                placeholder="e.g. IPO allotment, off-market transfer, bonus issue..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Action buttons */}
            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setIsAddTradeOpen(false)}
                className="px-4 py-2 rounded-lg text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                disabled={!symbol.trim() || !qty || price === '' || addTradeMutation.isPending}
                onClick={() => addTradeMutation.mutate()}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50 transition-all shadow-md shadow-emerald-900/30"
              >
                {addTradeMutation.isPending ? 'Saving...' : 'Save Trade Entry'}
              </button>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* Tab 2: Manual Dividend Payout Form */}
        {/* ------------------------------------------------------------- */}
        {entryModalTab === 'dividend' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3.5 text-xs">
            {/* Account */}
            <div>
              <label className="text-slate-400 block mb-1">Target Family Account</label>
              <select
                value={accId}
                onChange={(e) => setAccId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500 font-medium"
              >
                {safeAccounts.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.user_name} ({a.account_id})
                  </option>
                ))}
              </select>
            </div>

            {/* Symbol */}
            <div>
              <label className="text-slate-400 block mb-1">Stock Ticker Symbol</label>
              <input
                type="text"
                placeholder="e.g. INFY, TCS, HDFCBANK"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-bold uppercase focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Payout Date & Amount */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-400 block mb-1">Payout Date</label>
                <input
                  type="date"
                  value={divDate}
                  onChange={(e) => setDivDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Net Dividend (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="1250.00"
                  value={divAmount}
                  onChange={(e) => setDivAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Optional Details: Shares Held & DPS */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-400 block mb-1">Shares Held (Optional)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="100"
                  value={divQty}
                  onChange={(e) => setDivQty(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">DPS (₹) (Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="12.50"
                  value={divDps}
                  onChange={(e) => setDivDps(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Remarks / Narration */}
            <div>
              <label className="text-slate-400 block mb-1">Remarks / Bank Narration (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Interim dividend, final payout..."
                value={divRemarks}
                onChange={(e) => setDivRemarks(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Action buttons */}
            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setIsAddTradeOpen(false)}
                className="px-4 py-2 rounded-lg text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                disabled={!symbol.trim() || !divAmount || Number(divAmount) <= 0 || addDividendMutation.isPending}
                onClick={() => addDividendMutation.mutate()}
                className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold disabled:opacity-50 transition-all shadow-md shadow-amber-900/30"
              >
                {addDividendMutation.isPending ? 'Saving...' : 'Save Dividend Record'}
              </button>
            </div>
          </div>
        )}
    </ResizableModal>
  );
};
