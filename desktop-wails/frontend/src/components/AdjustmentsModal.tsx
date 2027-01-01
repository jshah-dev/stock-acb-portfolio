import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { ResizableModal } from './ui/ResizableModal';
import { Scale, X, Plus, Trash2 } from 'lucide-react';

export const AdjustmentsModal: React.FC = () => {
  const { isAdjustmentsOpen, setIsAdjustmentsOpen, selectedAccount } = useStore();
  const queryClient = useQueryClient();

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
    enabled: isAdjustmentsOpen,
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const { data: adjustments = [] } = useQuery({
    queryKey: ['pnl_adjustments', selectedAccount],
    queryFn: () => api.getPnLAdjustments(selectedAccount, '', '', 0),
    enabled: isAdjustmentsOpen,
  });
  const safeAdjustments = Array.isArray(adjustments) ? adjustments : [];

  // Form state
  const [accId, setAccId] = useState('ZERODHA_SELF');
  const [symbol, setSymbol] = useState('');
  const [category, setCategory] = useState('CARRIED_FORWARD_PROFIT');
  const [direction, setDirection] = useState<'PROFIT' | 'LOSS'>('PROFIT');
  const [amount, setAmount] = useState('');
  const [adjDate, setAdjDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [deletingAdjId, setDeletingAdjId] = useState<string | null>(null);

  const addMutation = useMutation({
    mutationFn: () =>
      api.insertPnLAdjustment(
        accId,
        Number(amount),
        `${adjDate} 00:00:00`,
        category,
        direction,
        symbol.toUpperCase().trim(),
        notes.trim()
      ),
    onSuccess: () => {
      setAmount('');
      setNotes('');
      queryClient.invalidateQueries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (adjID: string) => api.deletePnLAdjustment(adjID),
    onSuccess: () => {
      setDeletingAdjId(null);
      queryClient.invalidateQueries();
    },
  });

  const applyPreset = (cat: string, dir: 'PROFIT' | 'LOSS', notePrefix: string) => {
    setCategory(cat);
    setDirection(dir);
    setNotes(notePrefix);
  };

  if (!isAdjustmentsOpen) return null;

  return (
    <ResizableModal
      defaultWidth={960}
      defaultHeight={640}
      minWidth={540}
      minHeight={380}
      storageKey="modal_adjustments"
      onBackdropClick={() => setIsAdjustmentsOpen(false)}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-base font-bold text-white">P&L Adjustments, Carried Profits & Charges</h3>
              <p className="text-xs text-slate-400">Account-level or stock-specific adjustments modifying ACB and returns</p>
            </div>
          </div>
          <button
            onClick={() => setIsAdjustmentsOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preset Strip */}
        <div className="p-3 bg-slate-950/60 border-b border-slate-800 flex items-center gap-2 overflow-x-auto text-xs">
          <span className="text-slate-500 font-medium">Quick Presets:</span>
          <button
            onClick={() => applyPreset('CARRIED_FORWARD_PROFIT', 'PROFIT', 'Historical booked profit')}
            className="px-2.5 py-1 bg-emerald-950 text-emerald-400 border border-emerald-800 rounded font-semibold hover:bg-emerald-900"
          >
            🟢 Carried Profit
          </button>
          <button
            onClick={() => applyPreset('CARRIED_FORWARD_LOSS', 'LOSS', 'Historical carried loss')}
            className="px-2.5 py-1 bg-rose-950 text-rose-400 border border-rose-800 rounded font-semibold hover:bg-rose-900"
          >
            🔴 Carried Loss
          </button>
          <button
            onClick={() => applyPreset('BROKERAGE_CHARGES', 'LOSS', 'Brokerage, STT, and taxes')}
            className="px-2.5 py-1 bg-slate-800 text-slate-300 border border-slate-700 rounded font-semibold hover:bg-slate-700"
          >
            🔴 Brokerage & Taxes
          </button>
          <button
            onClick={() => applyPreset('DP_CHARGES', 'LOSS', 'Depository participant debit fees')}
            className="px-2.5 py-1 bg-slate-800 text-slate-300 border border-slate-700 rounded font-semibold hover:bg-slate-700"
          >
            🔴 DP Charges
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Add Adjustment Form */}
          <div className="w-full md:w-72 lg:w-80 shrink-0 bg-slate-950/40 border-b md:border-b-0 md:border-r border-slate-800 p-4 space-y-3 text-xs overflow-y-auto max-h-64 md:max-h-none">
            <h4 className="font-bold text-white text-xs uppercase tracking-wider mb-2">Record New Entry</h4>
            <div>
              <label className="text-slate-400 block mb-1">Target Account</label>
              <select
                value={accId}
                onChange={(e) => setAccId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
              >
                {safeAccounts.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.user_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Specific Stock Symbol (Optional)</label>
              <input
                type="text"
                placeholder="Leave blank for whole account"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white uppercase"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Category & Direction</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  if (e.target.value === 'CARRIED_FORWARD_PROFIT' || e.target.value === 'DIVIDEND_INCOME') {
                    setDirection('PROFIT');
                  } else {
                    setDirection('LOSS');
                  }
                }}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
              >
                <option value="CARRIED_FORWARD_PROFIT">Carried Forward Profit (Credit)</option>
                <option value="CARRIED_FORWARD_LOSS">Carried Forward Loss (Debit)</option>
                <option value="BROKERAGE_CHARGES">Brokerage & Turnover Charges (Debit)</option>
                <option value="DP_CHARGES">DP Sale Charges (Debit)</option>
                <option value="DIVIDEND_INCOME">Dividend / Corporate Payout (Credit)</option>
                <option value="OTHER_ADJUSTMENT">Other Accounting Adjustment</option>
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="5000.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white font-bold"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Effective Date</label>
              <input
                type="date"
                value={adjDate}
                onChange={(e) => setAdjDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Notes / Narration</label>
              <input
                type="text"
                placeholder="Description..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
              />
            </div>

            <button
              disabled={!amount || Number(amount) <= 0 || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded flex items-center justify-center gap-1.5 disabled:opacity-50 mt-2"
            >
              <Plus className="w-4 h-4" />
              Save Adjustment
            </button>
          </div>

          {/* Ledger Table */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Date</th>
                  <th className="py-2.5 px-3 font-semibold">Account</th>
                  <th className="py-2.5 px-3 font-semibold">Stock</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Amount (₹)</th>
                  <th className="py-2.5 px-3 font-semibold">Notes</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-16">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {safeAdjustments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">
                      No P&L adjustments recorded yet.
                    </td>
                  </tr>
                ) : (
                  safeAdjustments.map((a) => (
                    <tr key={a.adjustment_id} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3 text-slate-400">{a.adjustment_date.slice(0, 10)}</td>
                      <td className="py-2 px-3 text-slate-300 font-medium">{a.account_id}</td>
                      <td className="py-2 px-3 font-bold text-white">{a.symbol || '(Account Wide)'}</td>
                      <td className="py-2 px-3 text-slate-300">{a.category}</td>
                      <td
                        className={`py-2 px-3 text-right font-bold ${
                          a.direction === 'PROFIT' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {a.direction === 'PROFIT' ? '+' : '-'}₹{Number(a.amount).toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-slate-400 truncate max-w-xs">{a.notes || '-'}</td>
                      <td className="py-2 px-3 text-center">
                        {deletingAdjId === a.adjustment_id ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => deleteMutation.mutate(a.adjustment_id)}
                              disabled={deleteMutation.isPending}
                              className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setDeletingAdjId(null)}
                              className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setDeletingAdjId(a.adjustment_id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
    </ResizableModal>
  );
};

