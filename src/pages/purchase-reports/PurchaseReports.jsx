import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  PackageCheck,
  ShoppingBag,
  ShoppingCart,
  Tag,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { AccessDenied } from '@/components/common/AccessDenied';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import { useExportReport } from '@/hooks/useExportReport';
import { notify } from '@/utils/toast';
import { PURCHASE_REPORT_CATEGORIES } from './purchaseReportsConfig';
import { PurchaseExportReportModal } from './PurchaseExportReportModal';
import {
  buildReportPayload,
  clearSavedFilters,
  describeFilters,
  getSavedFilters,
  saveFilters,
} from './reportFilterMemory';

const CATEGORY_ICONS = {
  PR: ClipboardList,
  PO: ShoppingCart,
  RATE: Tag,
  GRN: PackageCheck,
  PURCHASE_ENTRY: ShoppingBag,
};

export const PurchaseReports = () => {
  const { canView } = usePagePermissions([
    'Purchase Reports',
    'Purchase Requisition',
    'Generate Purchase Order',
    'Approve Purchase Order',
    'Purchase Invoice List',
    'Purchase Invoice Report',
    'GRN List',
  ]);

  const {
    showUnitDropdown,
    units,
    selectedUnitId,
    effectiveOutletId,
    companyId,
    isOutletUser,
    getSubOutlets,
  } = useOrgScope();

  const { exporting, exportReport: runExportReport } = useExportReport();

  const [activeCategoryKey, setActiveCategoryKey] = useState('PR');
  const [search, setSearch] = useState('');
  const [unitIds, setUnitIds] = useState(() => (selectedUnitId ? [String(selectedUnitId)] : []));
  const [subOutletIds, setSubOutletIds] = useState([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeExportingKey, setActiveExportingKey] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalCategoryKey, setModalCategoryKey] = useState('PR');
  const [modalReportType, setModalReportType] = useState('');
  const [modalOverrides, setModalOverrides] = useState({});

  const [savedFilters, setSavedFilters] = useState({});
  const [barChangedAt, setBarChangedAt] = useState({ units: 0, sites: 0, dates: 0 });

  const refreshSavedFilters = useCallback(
    () => setSavedFilters(getSavedFilters(companyId)),
    [companyId]
  );
  useEffect(refreshSavedFilters, [refreshSavedFilters]);

  const markBarChanged = (part) =>
    setBarChangedAt((prev) => ({ ...prev, [part]: Date.now() }));

  const selectedOutletIds = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return [String(effectiveOutletId)];
    return unitIds;
  }, [isOutletUser, effectiveOutletId, unitIds]);

  const unitOptions = useMemo(
    () => units.map((u) => ({ id: String(u.id), name: u.name || u.companyNameEnglish })),
    [units]
  );

  const subOutletOptions = useMemo(
    () =>
      selectedOutletIds.flatMap((id) =>
        (getSubOutlets?.(Number(id)) || []).map((s) => ({
          id: String(s.id),
          name: s.subOutletName || s.name,
        }))
      ),
    [selectedOutletIds, getSubOutlets]
  );

  const activeCategory = useMemo(
    () =>
      PURCHASE_REPORT_CATEGORIES.find((c) => c.key === activeCategoryKey) ||
      PURCHASE_REPORT_CATEGORIES[0],
    [activeCategoryKey]
  );

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeCategory.reports;
    return activeCategory.reports.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [activeCategory, search]);

  // Page filter bar values the user changed after the report was last run
  const barOverrides = (type) => {
    const savedAt = savedFilters[type]?.savedAt || 0;
    const sitesChanged = barChangedAt.units > savedAt || barChangedAt.sites > savedAt;
    return {
      ...(sitesChanged && { outletIds: selectedOutletIds, subOutletIds }),
      ...(barChangedAt.dates > savedAt && { fromDate, toDate }),
    };
  };

  // What a card's export buttons will use
  const filtersFor = (type) => ({
    fromDate,
    toDate,
    outletIds: selectedOutletIds,
    subOutletIds,
    ...savedFilters[type],
    ...barOverrides(type),
    ...(isOutletUser && effectiveOutletId > 0 && { outletIds: selectedOutletIds }),
  });

  const handleQuickExport = async (report, format) => {
    const filters = filtersFor(report.type);
    if (filters.fromDate && filters.toDate && new Date(filters.fromDate) > new Date(filters.toDate)) {
      notify.error('From Date cannot be after To Date.');
      return;
    }

    const key = `${report.type}_${format}`;
    setActiveExportingKey(key);

    try {
      const payload = buildReportPayload(report, format, filters, companyId);
      const ext = format === 'CSV' ? 'csv' : 'pdf';
      const safeTitle = report.title.replace(/[^a-zA-Z0-9]+/g, '_');
      const res = await runExportReport(payload, {
        fileName: `${safeTitle}_${Date.now()}.${ext}`,
        successMessage: `${report.title} exported successfully.`,
        errorMessage: 'Failed to export report.',
      });
      if (res?.success) {
        saveFilters(companyId, report.type, filters);
        refreshSavedFilters();
      }
    } finally {
      setActiveExportingKey('');
    }
  };

  const openReportWithFilters = (report) => {
    setModalCategoryKey(activeCategory.key);
    setModalReportType(report.type);
    setModalOverrides(barOverrides(report.type));
    setModalOpen(true);
  };

  const clearReportFilters = (type) => {
    clearSavedFilters(companyId, type);
    setBarChangedAt({ units: 0, sites: 0, dates: 0 });
    refreshSavedFilters();
  };

  if (!canView) {
    return <AccessDenied pageTitle="Purchase Reports" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-4">
        <PageHeader
          title="Purchase Module Reports"
          description="Generate PDF and CSV reports across PR/Indent, Purchase Orders, Rate Contracts, GRN, and Purchase Entries"
        />

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2">
          {PURCHASE_REPORT_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.key] || FileText;
            const isActive = activeCategoryKey === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategoryKey(cat.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  isActive
                    ? 'bg-[#084E92] text-white shadow-xs'
                    : 'bg-white border border-[#E2E8F0] text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Icon size={14} />
                {cat.label}
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                    isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {cat.reports.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Shared Filter Bar */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[200px]">
              <SearchBar
                value={search}
                onChange={(e) => setSearch(e?.target ? e.target.value : e)}
                onClear={() => setSearch('')}
                placeholder={`Search ${activeCategory.label}...`}
              />
            </div>

            {showUnitDropdown && (
              <div className="w-52">
                <MultiSelectFilter
                  options={unitOptions}
                  selected={unitIds}
                  onChange={(vals) => {
                    setUnitIds(vals);
                    setSubOutletIds([]);
                    markBarChanged('units');
                  }}
                  placeholder="All Units"
                />
              </div>
            )}

            {subOutletOptions.length > 0 && (
              <div className="w-48">
                <MultiSelectFilter
                  options={subOutletOptions}
                  selected={subOutletIds}
                  onChange={(vals) => {
                    setSubOutletIds(vals);
                    markBarChanged('sites');
                  }}
                  placeholder="All Sites"
                />
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  markBarChanged('dates');
                }}
                title="From Date"
                className="h-10 px-3 rounded-xl border border-[#E2E8F0] text-xs bg-white text-[#101828]"
              />
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => {
                  setToDate(e.target.value);
                  markBarChanged('dates');
                }}
                title="To Date"
                className="h-10 px-3 rounded-xl border border-[#E2E8F0] text-xs bg-white text-[#101828]"
              />
            </div>
          </div>
        </div>

        {/* Report Cards Grid */}
        {filteredReports.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E7EAF0] py-16 text-center text-sm text-[#98A2B3]">
            No reports match your search.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredReports.map((report) => {
              const isPdfBusy = exporting && activeExportingKey === `${report.type}_PDF`;
              const isCsvBusy = exporting && activeExportingKey === `${report.type}_CSV`;
              const summary = savedFilters[report.type]
                ? describeFilters(filtersFor(report.type))
                : '';
              return (
                <div
                  key={report.type}
                  className="bg-white border border-[#E7EAF0] rounded-2xl p-4 flex flex-col justify-between gap-4 shadow-2xs hover:border-[#C7D7FE] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#101828]">{report.title}</h4>
                      <p className="text-xs text-[#667085] mt-1 leading-relaxed">
                        {report.description}
                      </p>
                      {summary && (
                        <p className="text-[11px] text-[#084E92] mt-2">
                          Last used: {summary}
                          <button
                            type="button"
                            onClick={() => clearReportFilters(report.type)}
                            className="ml-2 font-semibold underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </p>
                      )}
                    </div>
                    <button
                        type="button"
                        onClick={() => openReportWithFilters(report)}
                        title="Filters"
                        className="p-1.5 rounded-lg border border-[#E7EAF0] text-[#667085] hover:text-[#084E92] hover:bg-[#EEF2FE] transition cursor-pointer shrink-0"
                      >
                        <Filter size={14} />
                      </button>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-[#F2F4F7]">
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleQuickExport(report, 'PDF')}
                      className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-xl bg-[#084E92] text-white text-xs font-semibold hover:bg-[#073e77] transition cursor-pointer disabled:opacity-50"
                    >
                      {isPdfBusy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Download size={13} />
                      )}
                      Export PDF
                    </button>

                    <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleQuickExport(report, 'CSV')}
                        className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-xl bg-white border border-[#E7EAF0] text-[#101828] text-xs font-semibold hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
                      >
                        {isCsvBusy ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <FileSpreadsheet size={13} className="text-[#084E92]" />
                        )}
                        Export CSV
                      </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <PurchaseExportReportModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          categoryKey={modalCategoryKey}
          initialReportType={modalReportType}
          lockReportType={true}
          initialFromDate={fromDate}
          initialToDate={toDate}
          initialOutletIds={selectedOutletIds}
          initialSubOutletIds={subOutletIds}
          overrides={modalOverrides}
          onFiltersChanged={refreshSavedFilters}
        />
      </div>
    </Container>
  );
};

export default PurchaseReports;

