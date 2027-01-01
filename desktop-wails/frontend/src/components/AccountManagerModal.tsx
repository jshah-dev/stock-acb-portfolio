import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { Account } from '../types/models';
import { Tooltip } from './ui/Tooltip';
import { ResizableModal } from './ui/ResizableModal';
import { Users, X, Plus, Trash2, Edit3, AlertCircle } from 'lucide-react';

export const AccountManagerModal: React.FC = () => {
  const { isAccountManagerOpen, setIsAccountManagerOpen, selectedAccount, setSelectedAccount } = useStore();
  const queryClient = useQueryClient();

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
    enabled: isAccountManagerOpen,
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  // New account form state
  const [accId, setAccId] = useState('');
  const [userName, setUserName] = useState('');
  const [broker, setBroker] = useState('Zerodha');

  // Edit account modal state
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editAccId, setEditAccId] = useState('');
  const [editUserName, setEditUserName] = useState('');
  const [editBroker, setEditBroker] = useState('Zerodha');

  // Delete & error state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const startEditing = (a: Account) => {
    setEditingAccount(a);
    setEditAccId(a.account_id);
    setEditUserName(a.user_name);
    setEditBroker(a.broker || 'Zerodha');
    setErrorMsg('');
    setConfirmDeleteId(null);
  };

  const addMutation = useMutation({
    mutationFn: () => api.addAccount(accId.toUpperCase().trim(), userName.trim(), broker.trim()),
    onSuccess: () => {
      setAccId('');
      setUserName('');
      setErrorMsg('');
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
    },
    onError: (err: any) => {
      setErrorMsg(err?.message || 'Failed to add account.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingAccount) return Promise.reject(new Error('No account selected for update'));
      return api.updateAccount(
        editingAccount.account_id,
        editAccId.toUpperCase().trim(),
        editUserName.trim(),
        editBroker.trim()
      );
    },
    onSuccess: () => {
      const oldId = editingAccount?.account_id;
      const newId = editAccId.toUpperCase().trim();
      if (oldId && selectedAccount === oldId && oldId !== newId) {
        setSelectedAccount(newId);
      }
      setEditingAccount(null);
      setErrorMsg('');
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
    },
    onError: (err: any) => {
      setErrorMsg(err?.message || 'Failed to update account.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAccount(id),
    onSuccess: (_, deletedId) => {
      setConfirmDeleteId(null);
      setErrorMsg('');
      if (selectedAccount === deletedId) {
        setSelectedAccount('CONSOLIDATED');
      }
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['holdings'] });
      queryClient.invalidateQueries({ queryKey: ['summary'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['dividends'] });
    },
    onError: (err: any) => {
      setConfirmDeleteId(null);
      setErrorMsg(err?.message || 'Failed to delete account.');
    },
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingAccount) {
          setEditingAccount(null);
        } else if (isAccountManagerOpen) {
          setIsAccountManagerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editingAccount, isAccountManagerOpen, setIsAccountManagerOpen]);

  if (!isAccountManagerOpen) return null;

  return (
    <ResizableModal
      defaultWidth={760}
      defaultHeight={580}
      minWidth={460}
      minHeight={360}
      storageKey="modal_accounts"
      onBackdropClick={() => {
        setErrorMsg('');
        setConfirmDeleteId(null);
        setEditingAccount(null);
        setIsAccountManagerOpen(false);
      }}
    >
        {/* Header */}
        <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-bold text-white">Family Accounts Manager</h3>
              <p className="text-xs text-slate-400">Manage individual investor demat portfolios & broker tags</p>
            </div>
          </div>
          <button
            onClick={() => {
              setErrorMsg('');
              setConfirmDeleteId(null);
              setEditingAccount(null);
              setIsAccountManagerOpen(false);
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert Banner */}
        {errorMsg && (
          <div className="px-4 py-2 bg-rose-950/60 border-b border-rose-900/60 text-xs text-rose-300 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg('')}
              className="text-rose-400 hover:text-rose-200 text-xs font-bold ml-2"
            >
              ✕
            </button>
          </div>
        )}

        {/* Add Account Strip */}
        <div className="p-4 bg-slate-950/60 border-b border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">Account ID</label>
            <input
              type="text"
              placeholder="ZERODHA_MOM"
              value={accId}
              onChange={(e) => setAccId(e.target.value.toUpperCase())}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white font-bold uppercase"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Display Name</label>
            <input
              type="text"
              placeholder="Mother's Account"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Broker</label>
            <input
              type="text"
              value={broker}
              onChange={(e) => setBroker(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              disabled={!accId.trim() || !userName.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              className="w-full py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Add Account
            </button>
          </div>
        </div>

        {/* Accounts Table */}
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Account ID</th>
                <th className="py-2.5 px-3 font-semibold">Display User Name</th>
                <th className="py-2.5 px-3 font-semibold">Broker</th>
                <th className="py-2.5 px-3 font-semibold text-right">Transactions</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {safeAccounts.map((a) => (
                <tr
                  key={a.account_id}
                  onDoubleClick={() => startEditing(a)}
                  title="Double-click to edit account details"
                  className="hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="py-2 px-3 font-mono font-bold text-white">
                    <Tooltip content="Double-click to edit account details" side="top">
                      <span className="cursor-pointer hover:underline decoration-sky-400 underline-offset-2">{a.account_id}</span>
                    </Tooltip>
                  </td>
                  <td className="py-2 px-3 text-slate-200 font-medium">{a.user_name}</td>
                  <td className="py-2 px-3 text-slate-400">{a.broker}</td>
                  <td className="py-2 px-3 text-right text-slate-300 font-medium">
                    {a.transaction_count} trades
                  </td>
                  <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                    {confirmDeleteId === a.account_id ? (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => deleteMutation.mutate(a.account_id)}
                          disabled={deleteMutation.isPending}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold rounded shadow-sm"
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => startEditing(a)}
                          title={`Edit account ${a.user_name} (${a.account_id})`}
                          className="p-1 rounded text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setErrorMsg('');
                            setConfirmDeleteId(a.account_id);
                          }}
                          title={`Delete account ${a.account_id}`}
                          className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Edit Account Modal Popup */}
        {editingAccount && (
          <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 md:p-6 animate-in fade-in">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh] sm:max-h-[88vh] overflow-hidden">
              {/* Header: fixed / shrink-0 */}
              <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center text-cyan-400 border border-cyan-500/20">
                    <Edit3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">Edit Account Details</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {editingAccount.account_id}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingAccount(null)}
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5 text-xs">
                {/* Transaction count badge */}
                <div className="px-3.5 py-2.5 bg-slate-950/70 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Linked Trades & Activities:</span>
                  <span className="font-bold text-cyan-400 font-mono">
                    {editingAccount.transaction_count} transaction{editingAccount.transaction_count === 1 ? '' : 's'}
                  </span>
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-300 font-medium block mb-1">
                    Account ID <span className="text-cyan-500 dark:text-cyan-400 font-mono font-normal">(Unique Identifier)</span>
                  </label>
                  <input
                    type="text"
                    value={editAccId}
                    onChange={(e) => setEditAccId(e.target.value.toUpperCase())}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white font-mono font-bold uppercase focus:outline-none focus:border-cyan-500"
                    placeholder="e.g. ZERODHA_MOM"
                  />
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-300 font-medium block mb-1">Display User Name</label>
                  <input
                    type="text"
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 font-medium"
                    placeholder="e.g. Mother's Portfolio"
                  />
                </div>

                <div>
                  <label className="text-slate-600 dark:text-slate-300 font-medium block mb-1">Broker</label>
                  <input
                    type="text"
                    value={editBroker}
                    onChange={(e) => setEditBroker(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                    placeholder="e.g. Zerodha, Groww, Angel One..."
                  />
                </div>

                <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 rounded-xl text-[11px] text-blue-800 dark:text-blue-300 flex items-start gap-2.5">
                  <span className="shrink-0 text-base leading-none">💡</span>
                  <span className="leading-relaxed">
                    <strong>Cascade Note:</strong> Renaming the Account ID will automatically and safely update all historical trades, dividends, and cash adjustments linked to this account without data loss.
                  </span>
                </div>
              </div>

              {/* Fixed Footer */}
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900/95 flex justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="px-4 py-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-800 transition-colors cursor-pointer text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editAccId.trim() || !editUserName.trim() || updateMutation.isPending}
                  onClick={() => updateMutation.mutate()}
                  className="px-5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer text-xs"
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
