export interface FYOption {
  id: string;
  label: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
}

export const INDIAN_FY_OPTIONS: FYOption[] = [
  { id: 'ALL', label: 'All Financial Years (All Time)', shortLabel: 'All Time', startDate: '', endDate: '' },
  { id: 'FY2026-27', label: 'FY 2026-27 (Apr 2026 - Mar 2027)', shortLabel: 'FY 2026-27', startDate: '2026-04-01', endDate: '2027-03-31' },
  { id: 'FY2025-26', label: 'FY 2025-26 (Apr 2025 - Mar 2026)', shortLabel: 'FY 2025-26', startDate: '2025-04-01', endDate: '2026-03-31' },
  { id: 'FY2024-25', label: 'FY 2024-25 (Apr 2024 - Mar 2025)', shortLabel: 'FY 2024-25', startDate: '2024-04-01', endDate: '2025-03-31' },
  { id: 'FY2023-24', label: 'FY 2023-24 (Apr 2023 - Mar 2024)', shortLabel: 'FY 2023-24', startDate: '2023-04-01', endDate: '2024-03-31' },
  { id: 'FY2022-23', label: 'FY 2022-23 (Apr 2022 - Mar 2023)', shortLabel: 'FY 2022-23', startDate: '2022-04-01', endDate: '2023-03-31' },
  { id: 'FY2021-22', label: 'FY 2021-22 (Apr 2021 - Mar 2022)', shortLabel: 'FY 2021-22', startDate: '2021-04-01', endDate: '2022-03-31' },
  { id: 'FY2020-21', label: 'FY 2020-21 (Apr 2020 - Mar 2021)', shortLabel: 'FY 2020-21', startDate: '2020-04-01', endDate: '2021-03-31' },
  { id: 'FY2019-20', label: 'FY 2019-20 (Apr 2019 - Mar 2020)', shortLabel: 'FY 2019-20', startDate: '2019-04-01', endDate: '2020-03-31' },
  { id: 'CUSTOM', label: 'Custom Date Range...', shortLabel: 'Custom', startDate: 'CUSTOM', endDate: 'CUSTOM' },
];

/**
 * Given a date string (YYYY-MM-DD), compute its Indian FY string (e.g. "FY 2024-25").
 */
export function getIndianFY(dateStr: string): string {
  if (!dateStr || dateStr.length < 4) return '';
  const d = new Date(dateStr.slice(0, 10));
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  if (month >= 4) {
    const nextYear2Digits = String(year + 1).slice(-2);
    return `FY ${year}-${nextYear2Digits}`;
  } else {
    const thisYear2Digits = String(year).slice(-2);
    return `FY ${year - 1}-${thisYear2Digits}`;
  }
}
