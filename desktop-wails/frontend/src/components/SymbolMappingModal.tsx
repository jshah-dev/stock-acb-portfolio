import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { ResizableModal } from './ui/ResizableModal';
import { GitCompare, X, Plus, Trash2, ArrowRight } from 'lucide-react';

export const SymbolMappingModal: React.FC = () => {
  const { isSymbolMappingOpen, setIsSymbolMappingOpen } = useStore();
  const queryClient = useQueryClient();

  const { data: mappings = [] } = useQuery({
    queryKey: ['symbol_mappings'],
    queryFn: () => api.getSymbolMappings(),
    enabled: isSymbolMappingOpen,
  });
  const safeMappings = Array.isArray(mappings) ? mappings : [];

  const [sourceSymbol, setSourceSymbol] = useState('');
  const [targetSymbol, setTargetSymbol] = useState('');
  const [notes, setNotes] = useState('');
  const [deletingSymbol, setDeletingSymbol] = useState<string | null>(null);

  const addMutation = useMutation({
    mutationFn: () =>
      api.addSymbolMapping(sourceSymbol.toUpperCase().trim(), targetSymbol.toUpperCase().trim(), notes.trim()),
    onSuccess: () => {
      setSourceSymbol('');
      setTargetSymbol('');
      setNotes('');
      queryClient.invalidateQueries();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (src: string) => api.deleteSymbolMapping(src),
    onSuccess: () => {
      setDeletingSymbol(null);
      queryClient.invalidateQueries();
    },
  });

  if (!isSymbolMappingOpen) return null;

  return (
    <ResizableModal
      defaultWidth={780}
      defaultHeight={540}
      minWidth={480}
      minHeight={340}
      storageKey="modal_symbol_mapping"
      onBackdropClick={() => setIsSymbolMappingOpen(false)}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-purple-400" />
            <div>
              <h3 className="text-base font-bold text-white">Corporate Action Symbol Name Mappings</h3>
              <p className="text-xs text-slate-400">Heals cost basis across ticker changes (e.g. CADILAHC ➔ ZYDUSLIFE)</p>
            </div>
          </div>
          <button
            onClick={() => setIsSymbolMappingOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Add Mapping Form */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">Old Historical Ticker</label>
            <input
              type="text"
              placeholder="e.g. CADILAHC"
              value={sourceSymbol}
              onChange={(e) => setSourceSymbol(e.target.value.toUpperCase())}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white font-bold uppercase"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">New Canonical Ticker</label>
            <input
              type="text"
              placeholder="e.g. ZYDUSLIFE"
              value={targetSymbol}
              onChange={(e) => setTargetSymbol(e.target.value.toUpperCase())}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white font-bold uppercase"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Notes / Reason</label>
            <input
              type="text"
              placeholder="e.g. Corporate rebrand 2022"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              disabled={!sourceSymbol.trim() || !targetSymbol.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              className="w-full py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Add Mapping
            </button>
          </div>
        </div>

        {/* Mappings Table */}
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Historical Symbol</th>
                <th className="py-2.5 px-3 font-semibold text-center w-8">➔</th>
                <th className="py-2.5 px-3 font-semibold">Canonical Symbol</th>
                <th className="py-2.5 px-3 font-semibold">Notes</th>
                <th className="py-2.5 px-3 font-semibold text-center w-16">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {safeMappings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No corporate action symbol mappings registered.
                  </td>
                </tr>
              ) : (
                safeMappings.map((m) => (
                  <tr key={m.source_symbol} className="hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-mono font-bold text-slate-300">{m.source_symbol}</td>
                    <td className="py-2 px-3 text-center text-purple-400">
                      <ArrowRight className="w-3.5 h-3.5 mx-auto" />
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-emerald-400">{m.target_symbol}</td>
                    <td className="py-2 px-3 text-slate-400 truncate">{m.notes || '-'}</td>
                    <td className="py-2 px-3 text-center">
                      {deletingSymbol === m.source_symbol ? (
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => deleteMutation.mutate(m.source_symbol)}
                            disabled={deleteMutation.isPending}
                            className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setDeletingSymbol(null)}
                            className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeletingSymbol(m.source_symbol)}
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
    </ResizableModal>
  );
};

