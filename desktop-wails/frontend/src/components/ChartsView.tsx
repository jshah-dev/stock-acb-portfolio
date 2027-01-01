import React, { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import ReactEChartsRaw from 'echarts-for-react';
import { api } from '../api/ipc';
import { useStore } from '../store/useStore';
import { Holding } from '../types/models';
import { ResizableModal } from './ui/ResizableModal';
import {
  Users,
  Maximize2,
  X,
  PieChart,
  ShieldCheck,
  TrendingUp,
  Table,
  CheckCircle2,
} from 'lucide-react';

const ReactECharts = ((ReactEChartsRaw as any).default || ReactEChartsRaw) as typeof ReactEChartsRaw;

interface Props {
  holdings: Holding[];
}

const formatCurrency = (val: number | undefined) => {
  if (val === undefined || isNaN(val)) return '₹0.00';
  return '₹' + Number(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const ChartsView: React.FC<Props> = ({ holdings }) => {
  const { selectedAccount, setSelectedAccount, theme } = useStore();
  const [zoomedChart, setZoomedChart] = useState<'donut' | 'recovery' | 'pnl' | null>(null);

  const isLight = theme === 'light';

  const chartTheme = useMemo(() => {
    if (isLight) {
      return {
        textColor: '#0f172a',
        axisLabelColor: '#1e293b',
        legendColor: '#0f172a',
        mutedTextColor: '#475569',
        dimTextColor: '#94a3b8',
        borderColor: '#cbd5e1',
        splitLineColor: '#f1f5f9',
        axisLineColor: '#94a3b8',
        donutBorderColor: '#ffffff',
        emphasisTextColor: '#0f172a',
        tooltipBg: '#ffffff',
        tooltipBorder: '#cbd5e1',
        tooltipText: '#0f172a',
        tooltipExtraCss: 'box-shadow: 0 10px 25px -3px rgba(0, 0, 0, 0.15), 0 4px 6px -4px rgba(0, 0, 0, 0.08); border-radius: 8px; border: 1.5px solid #cbd5e1; padding: 10px 14px; background: #ffffff !important; color: #0f172a !important;',
        dataZoomBorder: '#cbd5e1',
        dataZoomTextColor: '#334155',
        dataZoomFiller: 'rgba(16, 185, 129, 0.25)',
      };
    }
    return {
      textColor: '#f8fafc',
      axisLabelColor: '#cbd5e1',
      legendColor: '#e2e8f0',
      mutedTextColor: '#94a3b8',
      dimTextColor: '#475569',
      borderColor: '#334155',
      splitLineColor: '#1e293b',
      axisLineColor: '#334155',
      donutBorderColor: '#0f172a',
      emphasisTextColor: '#f8fafc',
      tooltipBg: '#1e293b',
      tooltipBorder: '#475569',
      tooltipText: '#f8fafc',
      tooltipExtraCss: 'box-shadow: 0 15px 30px -5px rgba(0, 0, 0, 0.6); border-radius: 8px; border: 1.5px solid #475569; padding: 10px 14px; background: #1e293b !important; color: #f8fafc !important;',
      dataZoomBorder: '#334155',
      dataZoomTextColor: '#94a3b8',
      dataZoomFiller: 'rgba(16, 185, 129, 0.15)',
    };
  }, [isLight]);

  const { data: accounts = [] } = useQuery({
    queryKey: ['accounts'],
    queryFn: () => api.getAccounts(),
  });
  const safeAccounts = Array.isArray(accounts) ? accounts : [];

  const safeHoldings = useMemo(() => (Array.isArray(holdings) ? holdings : []), [holdings]);
  const activeHoldings = useMemo(
    () => safeHoldings.filter((h) => !h.is_closed && !h.is_anomalous),
    [safeHoldings]
  );

  // Keyboard Escape listener to close zoomed modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedChart(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Summary Metrics
  const totalActualExposure = useMemo(
    () => activeHoldings.reduce((sum, h) => sum + h.actual_exposure, 0),
    [activeHoldings]
  );
  const houseMoneyCount = useMemo(
    () => activeHoldings.filter((h) => h.is_house_money).length,
    [activeHoldings]
  );

  // -------------------------------------------------------------
  // 1. Capital Allocation Donut Data
  // -------------------------------------------------------------
  // Card view: Top 8 holdings + "Other Holdings" to prevent clutter
  const donutCardData = useMemo(() => {
    const sorted = [...activeHoldings]
      .filter((h) => h.actual_exposure > 0)
      .sort((a, b) => b.actual_exposure - a.actual_exposure);

    if (sorted.length <= 8) {
      return sorted.map((h) => ({ name: h.symbol, value: h.actual_exposure }));
    }

    const top8 = sorted.slice(0, 7).map((h) => ({ name: h.symbol, value: h.actual_exposure }));
    const otherSum = sorted.slice(7).reduce((sum, h) => sum + h.actual_exposure, 0);
    top8.push({ name: `Other (${sorted.length - 7} stocks)`, value: otherSum });
    return top8;
  }, [activeHoldings]);

  // Full individual data for the zoomed modal
  const donutFullData = useMemo(() => {
    return [...activeHoldings]
      .filter((h) => h.actual_exposure > 0)
      .sort((a, b) => b.actual_exposure - a.actual_exposure)
      .map((h) => ({ name: h.symbol, value: h.actual_exposure }));
  }, [activeHoldings]);

  const getDonutOption = (isZoomed = false) => ({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'item',
      className: 'echarts-highcontrast-tooltip',
      backgroundColor: chartTheme.tooltipBg,
      borderColor: chartTheme.tooltipBorder,
      borderWidth: 1.5,
      padding: [10, 14],
      textStyle: { color: chartTheme.tooltipText, fontSize: 12 },
      extraCssText: chartTheme.tooltipExtraCss,
      formatter: (params: any) => {
        const val = Number(params.value) || 0;
        const pct = params.percent ?? 0;
        const headerColor = isLight ? '#0284c7' : '#38bdf8';
        const dividerColor = isLight ? '#e2e8f0' : '#334155';
        const labelColor = isLight ? '#64748b' : '#94a3b8';
        const valueColor = isLight ? '#0f172a' : '#ffffff';
        const badgeColor = isLight ? '#047857' : '#34d399';
        const badgeBg = isLight ? '#ecfdf5' : 'rgba(16, 185, 129, 0.2)';
        const badgeBorder = isLight ? '#a7f3d0' : 'rgba(16, 185, 129, 0.4)';
        return `
          <div style="min-width: 150px; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 12px; line-height: 1.5;">
            <div style="font-weight: 700; font-size: 13px; color: ${headerColor}; margin-bottom: 6px; border-bottom: 1px solid ${dividerColor}; padding-bottom: 4px; display: flex; align-items: center; justify-content: space-between;">
              <span style="color: ${headerColor}; font-weight: 700;">${params.name}</span>
              <span style="font-size: 11px; font-weight: 700; color: ${badgeColor}; background: ${badgeBg}; border: 1px solid ${badgeBorder}; padding: 1px 6px; border-radius: 4px;">${pct}%</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; color: ${chartTheme.tooltipText};">
              <span style="color: ${labelColor}; font-weight: 500;">Exposure:</span>
              <span style="font-weight: 700; font-variant-numeric: tabular-nums; color: ${valueColor};">₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        `;
      },
    },
    legend: {
      type: 'scroll',
      orient: 'vertical',
      right: isZoomed ? '5%' : '2%',
      top: 20,
      bottom: 20,
      textStyle: { color: chartTheme.legendColor, fontSize: isZoomed ? 12 : 11, fontWeight: 500 },
      pageTextStyle: { color: chartTheme.mutedTextColor },
      pageIconColor: '#10b981',
      pageIconInactiveColor: chartTheme.dimTextColor,
    },
    series: [
      {
        name: 'Capital Allocation',
        type: 'pie',
        radius: isZoomed ? ['45%', '78%'] : ['40%', '70%'],
        center: isZoomed ? ['38%', '50%'] : ['35%', '50%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 6,
          borderColor: chartTheme.donutBorderColor,
          borderWidth: 2,
        },
        label: { show: false },
        emphasis: {
          label: {
            show: true,
            fontSize: isZoomed ? 15 : 13,
            fontWeight: 'bold',
            color: chartTheme.emphasisTextColor,
          },
        },
        data: isZoomed ? donutFullData : donutCardData,
      },
    ],
  });

  // -------------------------------------------------------------
  // 2. Exposure Recovery Bar Chart (Actual vs Net Risk)
  // -------------------------------------------------------------
  const recoverySymbols = useMemo(() => activeHoldings.map((h) => h.symbol), [activeHoldings]);
  const actualExposures = useMemo(() => activeHoldings.map((h) => h.actual_exposure), [activeHoldings]);
  const netExposures = useMemo(() => activeHoldings.map((h) => h.net_exposure), [activeHoldings]);

  const getRecoveryOption = (isZoomed = false) => ({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      className: 'echarts-highcontrast-tooltip',
      axisPointer: { type: 'shadow' },
      backgroundColor: chartTheme.tooltipBg,
      borderColor: chartTheme.tooltipBorder,
      borderWidth: 1.5,
      padding: [10, 14],
      textStyle: { color: chartTheme.tooltipText, fontSize: 12 },
      extraCssText: chartTheme.tooltipExtraCss,
      formatter: (params: any[]) => {
        if (!params || !params.length) return '';
        const title = params[0].name;
        const headerColor = isLight ? '#0284c7' : '#38bdf8';
        const dividerColor = isLight ? '#e2e8f0' : '#334155';
        const labelColor = isLight ? '#64748b' : '#94a3b8';
        const valueColor = isLight ? '#0f172a' : '#ffffff';
        return `
          <div style="min-width: 180px; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 12px; line-height: 1.5;">
            <div style="font-weight: 700; font-size: 13px; color: ${headerColor}; margin-bottom: 6px; border-bottom: 1px solid ${dividerColor}; padding-bottom: 4px;">
              <span style="color: ${headerColor}; font-weight: 700;">${title}</span>
            </div>
            ${params
              .map((p) => {
                const val = Number(p.value) || 0;
                const dotColor = p.color || (p.seriesIndex === 0 ? (isLight ? '#2563eb' : '#3b82f6') : (isLight ? '#059669' : '#10b981'));
                return `
                  <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 4px;">
                    <span style="display: flex; align-items: center; gap: 6px; color: ${labelColor}; font-weight: 500;">
                      <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: ${dotColor};"></span>
                      ${p.seriesName}:
                    </span>
                    <span style="font-weight: 700; font-variant-numeric: tabular-nums; color: ${valueColor};">
                      ₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                `;
              })
              .join('')}
          </div>
        `;
      },
    },
    legend: {
      data: ['Actual Exposure', 'Net Capital at Risk'],
      textStyle: { color: chartTheme.legendColor, fontSize: 11, fontWeight: 600 },
      top: 0,
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: isZoomed ? '12%' : '14%',
      top: '12%',
      containLabel: true,
    },
    dataZoom: [
      { type: 'inside', start: 0, end: Math.min(100, (15 / Math.max(1, recoverySymbols.length)) * 100) },
      {
        type: 'slider',
        height: 14,
        bottom: 2,
        borderColor: chartTheme.dataZoomBorder,
        fillerColor: chartTheme.dataZoomFiller,
        textStyle: { color: chartTheme.dataZoomTextColor, fontSize: 10, fontWeight: 500 },
      },
    ],
    xAxis: {
      type: 'category',
      data: recoverySymbols,
      axisLabel: { color: chartTheme.axisLabelColor, fontSize: 10, rotate: 25, fontWeight: 600 },
      axisLine: { lineStyle: { color: chartTheme.axisLineColor } },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: chartTheme.axisLabelColor,
        fontSize: 10,
        fontWeight: 600,
        formatter: (v: number) => `₹${(v / 1000).toFixed(0)}k`,
      },
      splitLine: { lineStyle: { color: chartTheme.splitLineColor } },
    },
    series: [
      {
        name: 'Actual Exposure',
        type: 'bar',
        data: actualExposures,
        itemStyle: { color: isLight ? '#2563eb' : '#3b82f6', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: 'Net Capital at Risk',
        type: 'bar',
        data: netExposures,
        itemStyle: { color: isLight ? '#059669' : '#10b981', borderRadius: [4, 4, 0, 0] },
      },
    ],
  });

  // -------------------------------------------------------------
  // 3. Realized Booked P&L Distribution
  // -------------------------------------------------------------
  const pnlHoldings = useMemo(
    () =>
      safeHoldings
        .filter((h) => Math.abs(h.booked_pnl) > 0)
        .sort((a, b) => b.booked_pnl - a.booked_pnl),
    [safeHoldings]
  );
  const pnlSymbols = useMemo(() => pnlHoldings.map((h) => h.symbol), [pnlHoldings]);
  const pnlValues = useMemo(
    () =>
      pnlHoldings.map((h) => ({
        value: h.booked_pnl,
        itemStyle: {
          color: h.booked_pnl >= 0 ? (isLight ? '#059669' : '#10b981') : (isLight ? '#e11d48' : '#f43f5e'),
          borderRadius: h.booked_pnl >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
        },
      })),
    [pnlHoldings, isLight]
  );

  const getPnlOption = (isZoomed = false) => ({
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      className: 'echarts-highcontrast-tooltip',
      axisPointer: { type: 'shadow' },
      backgroundColor: chartTheme.tooltipBg,
      borderColor: chartTheme.tooltipBorder,
      borderWidth: 1.5,
      padding: [10, 14],
      textStyle: { color: chartTheme.tooltipText, fontSize: 12 },
      extraCssText: chartTheme.tooltipExtraCss,
      formatter: (params: any[]) => {
        if (!params || !params.length) return '';
        const p = params[0];
        const val = Number(p.value) || 0;
        const isProfit = val >= 0;
        const valColor = isProfit ? (isLight ? '#047857' : '#34d399') : (isLight ? '#b91c1c' : '#fb7185');
        const sign = isProfit ? '+' : '';
        const headerColor = isLight ? '#0284c7' : '#38bdf8';
        const dividerColor = isLight ? '#e2e8f0' : '#334155';
        const labelColor = isLight ? '#64748b' : '#94a3b8';
        return `
          <div style="min-width: 170px; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; font-size: 12px; line-height: 1.5;">
            <div style="font-weight: 700; font-size: 13px; color: ${headerColor}; margin-bottom: 6px; border-bottom: 1px solid ${dividerColor}; padding-bottom: 4px;">
              <span style="color: ${headerColor}; font-weight: 700;">${p.name}</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
              <span style="color: ${labelColor}; font-weight: 500;">Booked P&L:</span>
              <span style="font-weight: 700; font-variant-numeric: tabular-nums; color: ${valColor};">
                ${sign}₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        `;
      },
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: isZoomed ? '12%' : '14%',
      top: '12%',
      containLabel: true,
    },
    dataZoom: [
      { type: 'inside', start: 0, end: Math.min(100, (15 / Math.max(1, pnlSymbols.length)) * 100) },
      {
        type: 'slider',
        height: 14,
        bottom: 2,
        borderColor: chartTheme.dataZoomBorder,
        fillerColor: isLight ? 'rgba(59, 130, 246, 0.25)' : 'rgba(59, 130, 246, 0.15)',
        textStyle: { color: chartTheme.dataZoomTextColor, fontSize: 10, fontWeight: 500 },
      },
    ],
    xAxis: {
      type: 'category',
      data: pnlSymbols,
      axisLabel: { color: chartTheme.axisLabelColor, fontSize: 10, rotate: 25, fontWeight: 600 },
      axisLine: { lineStyle: { color: chartTheme.axisLineColor } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: chartTheme.axisLabelColor, fontSize: 10, fontWeight: 600, formatter: (v: number) => `₹${(v / 1000).toFixed(0)}k` },
      splitLine: { lineStyle: { color: chartTheme.splitLineColor } },
    },
    series: [
      {
        name: 'Booked P&L',
        type: 'bar',
        data: pnlValues,
      },
    ],
  });

  return (
    <div className="flex-1 overflow-auto p-4 flex flex-col gap-4">
      {/* Top Toolbar: Account Dropdown & Metrics Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          {/* Account Dropdown */}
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

          <div className="h-4 w-px bg-slate-800" />

          {/* Quick Metrics */}
          <div className="flex items-center gap-4 text-xs flex-wrap">
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              Active Holdings: <strong className="text-slate-900 dark:text-white font-bold">{activeHoldings.length}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              House Money Free:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{houseMoneyCount} stocks</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              Total Invested: <strong className="text-slate-900 dark:text-white font-bold">{formatCurrency(totalActualExposure)}</strong>
            </span>
          </div>
        </div>

        <div className="text-[11px] text-slate-600 dark:text-slate-400 font-medium italic hidden md:block">
          Click &quot;Zoom View&quot; on any chart for full-screen analysis & complete data breakdown
        </div>
      </div>

      {/* Main Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Donut Allocation */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-blue-500 dark:text-blue-400" />
              <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Capital Allocation (Weights)
              </h2>
            </div>
            <button
              onClick={() => setZoomedChart('donut')}
              className="h-7 px-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700/80 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Expand full-screen view"
            >
              <Maximize2 className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
              <span>Zoom View</span>
            </button>
          </div>

          <div className="flex-1 min-h-[300px]">
            {donutCardData.length > 0 ? (
              <ReactECharts option={getDonutOption(false)} notMerge={true} style={{ height: '320px', width: '100%' }} />
            ) : (
              <div className="h-full flex items-center justify-center text-slate-600 dark:text-slate-400 text-xs py-16">
                No active capital invested to display.
              </div>
            )}
          </div>
        </div>

        {/* Chart 2: Exposure Recovery */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Exposure Recovery (House Money)
              </h2>
            </div>
            <button
              onClick={() => setZoomedChart('recovery')}
              className="h-7 px-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700/80 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Expand full-screen view"
            >
              <Maximize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Zoom View</span>
            </button>
          </div>

          <div className="flex-1 min-h-[300px]">
            {recoverySymbols.length > 0 ? (
              <ReactECharts option={getRecoveryOption(false)} notMerge={true} style={{ height: '320px', width: '100%' }} />
            ) : (
              <div className="h-full flex items-center justify-center text-slate-600 dark:text-slate-400 text-xs py-16">
                No active holdings to display.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chart 3: Realized P&L */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Realized Booked P&L Distribution
            </h2>
          </div>
          <button
            onClick={() => setZoomedChart('pnl')}
            className="h-7 px-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700/80 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Expand full-screen view"
          >
            <Maximize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Zoom View</span>
          </button>
        </div>

        <div className="min-h-[260px]">
          {pnlSymbols.length > 0 ? (
            <ReactECharts option={getPnlOption(false)} notMerge={true} style={{ height: '280px', width: '100%' }} />
          ) : (
            <div className="h-44 flex items-center justify-center text-slate-600 dark:text-slate-400 text-xs">
              No realized profits or losses booked yet.
            </div>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* Zoomed Analytical Pop-up Modal */}
      {/* ------------------------------------------------------------- */}
      {zoomedChart && (
        <ResizableModal
          defaultWidth={1080}
          defaultHeight={680}
          minWidth={520}
          minHeight={360}
          storageKey="modal_chart_zoom"
          backdropClassName="backdrop-blur-md"
          onBackdropClick={() => setZoomedChart(null)}
        >
            {/* Modal Header */}
            <div className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 font-bold">
                  {zoomedChart === 'donut' && <PieChart className="w-5 h-5 text-blue-500 dark:text-blue-400" />}
                  {zoomedChart === 'recovery' && <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
                  {zoomedChart === 'pnl' && <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {zoomedChart === 'donut' && 'Capital Allocation & Portfolio Weights (Enlarged)'}
                    {zoomedChart === 'recovery' && 'Exposure Recovery: Capital Invested vs. Risk (Enlarged)'}
                    {zoomedChart === 'pnl' && 'Realized Booked P&L Distribution (Enlarged)'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Account: <strong className="text-slate-900 dark:text-slate-200">{selectedAccount}</strong> • Complete analytical breakdown
                  </p>
                </div>
              </div>

              <button
                onClick={() => setZoomedChart(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 overflow-hidden p-3 sm:p-4 flex flex-col lg:flex-row gap-3 sm:gap-4">
              {/* Left Canvas: High-res Chart */}
              <div className="flex-1 min-h-0 min-w-0 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex flex-col">
                <div className="flex-1 min-h-[240px]">
                  {zoomedChart === 'donut' && (
                    <ReactECharts option={getDonutOption(true)} notMerge={true} style={{ height: '100%', width: '100%' }} />
                  )}
                  {zoomedChart === 'recovery' && (
                    <ReactECharts option={getRecoveryOption(true)} notMerge={true} style={{ height: '100%', width: '100%' }} />
                  )}
                  {zoomedChart === 'pnl' && (
                    <ReactECharts option={getPnlOption(true)} notMerge={true} style={{ height: '100%', width: '100%' }} />
                  )}
                </div>
              </div>

              {/* Right Side: Analytical Data Table */}
              <div className="w-full lg:w-80 xl:w-96 shrink-0 max-h-48 lg:max-h-none bg-slate-950/80 border border-slate-800/80 rounded-xl flex flex-col overflow-hidden">
                <div className="p-3 bg-slate-100 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-slate-200 flex items-center gap-2">
                  <Table className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Breakdown Data Ledger</span>
                </div>

                <div className="flex-1 overflow-auto text-xs">
                  {zoomedChart === 'donut' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-950 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-400 font-bold">
                        <tr>
                          <th className="py-2 px-3">Stock</th>
                          <th className="py-2 px-3 text-right">Exposure</th>
                          <th className="py-2 px-3 text-right">Weight</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {donutFullData.map((d) => {
                          const pct = totalActualExposure > 0 ? ((d.value / totalActualExposure) * 100).toFixed(1) : '0';
                          return (
                            <tr key={d.name} className="hover:bg-slate-800/40">
                              <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">{d.name}</td>
                              <td className="py-2 px-3 text-right text-slate-800 dark:text-slate-200 font-medium">{formatCurrency(d.value)}</td>
                              <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">{pct}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}

                  {zoomedChart === 'recovery' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-950 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-400 font-bold">
                        <tr>
                          <th className="py-2 px-3">Stock</th>
                          <th className="py-2 px-3 text-right">Actual</th>
                          <th className="py-2 px-3 text-right">Net Risk</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {activeHoldings.map((h) => (
                          <tr key={h.symbol} className="hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              {h.symbol}
                              {h.is_house_money && (
                                <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400 px-1 py-0.2 rounded border border-emerald-300 dark:border-emerald-800 font-semibold">
                                  Free
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right text-blue-600 dark:text-blue-400 font-medium">{formatCurrency(h.actual_exposure)}</td>
                            <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400 font-bold">{formatCurrency(h.net_exposure)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}

                  {zoomedChart === 'pnl' && (
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-950 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-400 font-bold">
                        <tr>
                          <th className="py-2 px-3">Stock</th>
                          <th className="py-2 px-3 text-right">Booked P&L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {pnlHoldings.map((h) => (
                          <tr key={h.symbol} className="hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">{h.symbol}</td>
                            <td
                              className={`py-2 px-3 text-right font-bold ${
                                h.booked_pnl >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {h.booked_pnl >= 0 ? '+' : ''}{formatCurrency(h.booked_pnl)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
        </ResizableModal>
      )}
    </div>
  );
};
