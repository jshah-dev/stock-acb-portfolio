import { create } from 'zustand';

interface AppState {
  // Navigation & View
  activeTab: 'holdings' | 'charts' | 'dividends' | 'upload';
  setActiveTab: (tab: 'holdings' | 'charts' | 'dividends' | 'upload') => void;

  // Global Filters
  selectedAccount: string;
  setSelectedAccount: (accountID: string) => void;
  cutoffDate: string;
  setCutoffDate: (date: string) => void;
  includeClosed: boolean;
  setIncludeClosed: (include: boolean) => void;
  includeDividends: boolean;
  setIncludeDividends: (include: boolean) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;

  // Dialog / Modal Visibility
  isAddTradeOpen: boolean;
  setIsAddTradeOpen: (open: boolean) => void;
  entryModalTab: 'trade' | 'dividend';
  setEntryModalTab: (tab: 'trade' | 'dividend') => void;
  openEntryModal: (tab?: 'trade' | 'dividend') => void;
  closeEntryModal: () => void;
  isAuditOpen: boolean;
  auditFilterSymbol: string;
  openAuditModal: (symbol?: string) => void;
  closeAuditModal: () => void;
  isDividendAuditOpen: boolean;
  dividendAuditSymbol: string;
  openDividendAuditModal: (symbol: string) => void;
  closeDividendAuditModal: () => void;
  isAdjustmentsOpen: boolean;
  setIsAdjustmentsOpen: (open: boolean) => void;
  isSymbolMappingOpen: boolean;
  setIsSymbolMappingOpen: (open: boolean) => void;
  isAccountManagerOpen: boolean;
  setIsAccountManagerOpen: (open: boolean) => void;
  isMigratorOpen: boolean;
  setIsMigratorOpen: (open: boolean) => void;
  isDatabaseOpen: boolean;
  setIsDatabaseOpen: (open: boolean) => void;
  isAddDividendOpen: boolean;
  setIsAddDividendOpen: (open: boolean) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
}

const getInitialTheme = (): 'dark' | 'light' => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('portfolio_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  }
  return 'dark';
};

export const useStore = create<AppState>((set) => ({
  activeTab: 'holdings',
  setActiveTab: (tab) => set({ activeTab: tab }),

  selectedAccount: 'CONSOLIDATED',
  setSelectedAccount: (accountID) => set({ selectedAccount: accountID }),
  cutoffDate: '',
  setCutoffDate: (date) => set({ cutoffDate: date }),
  includeClosed: false,
  setIncludeClosed: (include) => set({ includeClosed: include }),
  includeDividends: false,
  setIncludeDividends: (include) => set({ includeDividends: include }),
  searchQuery: '',
  setSearchQuery: (query) => set({ searchQuery: query }),

  isAddTradeOpen: false,
  setIsAddTradeOpen: (open) => set({ isAddTradeOpen: open, entryModalTab: 'trade' }),
  entryModalTab: 'trade',
  setEntryModalTab: (tab) => set({ entryModalTab: tab }),
  openEntryModal: (tab = 'trade') => set({ isAddTradeOpen: true, entryModalTab: tab }),
  closeEntryModal: () => set({ isAddTradeOpen: false }),
  isAuditOpen: false,
  auditFilterSymbol: '',
  openAuditModal: (symbol = '') => set({ isAuditOpen: true, auditFilterSymbol: symbol }),
  closeAuditModal: () => set({ isAuditOpen: false, auditFilterSymbol: '' }),
  isDividendAuditOpen: false,
  dividendAuditSymbol: '',
  openDividendAuditModal: (symbol = '') => set({ isDividendAuditOpen: true, dividendAuditSymbol: symbol }),
  closeDividendAuditModal: () => set({ isDividendAuditOpen: false, dividendAuditSymbol: '' }),
  isAdjustmentsOpen: false,
  setIsAdjustmentsOpen: (open) => set({ isAdjustmentsOpen: open }),
  isSymbolMappingOpen: false,
  setIsSymbolMappingOpen: (open) => set({ isSymbolMappingOpen: open }),
  isAccountManagerOpen: false,
  setIsAccountManagerOpen: (open) => set({ isAccountManagerOpen: open }),
  isMigratorOpen: false,
  setIsMigratorOpen: (open) => set({ isMigratorOpen: open }),
  isDatabaseOpen: false,
  setIsDatabaseOpen: (open) => set({ isDatabaseOpen: open }),
  isAddDividendOpen: false,
  setIsAddDividendOpen: (open) => set({ isAddDividendOpen: open }),

  theme: getInitialTheme(),
  toggleTheme: () =>
    set((state) => {
      const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        localStorage.setItem('portfolio_theme', nextTheme);
        if (nextTheme === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
      return { theme: nextTheme };
    }),
}));

