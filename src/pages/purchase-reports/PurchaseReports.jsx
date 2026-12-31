import React, { useMemo, useState } from 'react';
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
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import { useExportReport } from '@/hooks/useExportReport';
import { notify } from '@/utils/toast';
import { PURCHASE_REPORT_CATEGORIES } from './purchaseReportsConfig';
import { PurchaseExportReportModal } from './PurchaseExportReportModal';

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
    setSelectedUnitId,
    effectiveOutletId,
    companyId,
    isOutletUser,
    getSubOutlets,
  } = useOrgScope();

  const { exporting, exportReport: runExportReport } = useExportReport();

  const [activeCategoryKey, setActiveCategoryKey] = useState('PR');
  const [search, setSearch] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeExportingKey, setActiveExportingKey] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalCategoryKey, setModalCategoryKey] = useState('PR');
  const [modalReportType, setModalReportType] = useState('');

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId]);

  const subOutlets = useMemo(() => {
    if (!resolvedOrgId || !getSubOutlets) return [];
    return getSubOutlets(resolvedOrgId) || [];
  }, [resolvedOrgId, getSubOutlets]);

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

  const handleQuickExport = async (report, format) => {
    if (report.pairedDatesRequired && ((fromDate && !toDate) || (!fromDate && toDate))) {
      notify.error('Both From Date and To Date are required when filtering by date for this report.');
      return;
    }
    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      notify.error('From Date cannot be after To Date.');
      return;
    }

    const effectiveFormat = report.pdfOnly ? 'PDF' : format;
    const key = `${report.type}_${effectiveFormat}`;
    setActiveExportingKey(key);

    try {
      const payload = {
        type: report.type,
        format: effectiveFormat,
        fromDate: fromDate || null,
        toDate: toDate || null,
        companyId: !resolvedOrgId && companyId ? Number(companyId) : null,
        outletId: resolvedOrgId || null,
        subOutletId: subOutletId ? Number(subOutletId) : null,
      };
      const ext = effectiveFormat === 'CSV' ? 'csv' : 'pdf';
      const safeTitle = report.title.replace(/[^a-zA-Z0-9]+/g, '_');
      await runExportReport(payload, {
        fileName: `${safeTitle}_${Date.now()}.${ext}`,
        successMessage: `${report.title} exported successfully.`,
        errorMessage: 'Failed to export report.',
      });
    } finally {
      setActiveExportingKey('');
    }
  };

  const openReportWithFilters = (report) => {
    setModalCategoryKey(activeCategory.key);
    setModalReportType(report.type);
    setModalOpen(true);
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
                <SearchableSelect
                  name="purchaseReportsUnit"
                  options={[
                    { value: '', label: 'All Units' },
                    ...units.map((u) => ({
                      value: String(u.id),
                      label: u.name || u.companyNameEnglish,
                    })),
                  ]}
                  value={selectedUnitId ? String(selectedUnitId) : ''}
                  onChange={(e) => {
                    const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                    setSelectedUnitId(val ? String(val) : '');
                    setSubOutletId('');
                  }}
                  placeholder="All Units"
                />
              </div>
            )}

            {subOutlets.length > 0 && (
              <div className="w-48">
                <SearchableSelect
                  name="purchaseReportsSubOutlet"
                  options={[
                    { value: '', label: 'All Sites' },
                    ...subOutlets.map((s) => ({
                      value: String(s.id),
                      label: s.subOutletName || s.name,
                    })),
                  ]}
                  value={subOutletId}
                  onChange={(e) => {
                    const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                    setSubOutletId(val ? String(val) : '');
                  }}
                  placeholder="All Sites"
                />
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="From Date"
                className="h-10 px-3 rounded-xl border border-[#E2E8F0] text-xs bg-white text-[#101828]"
              />
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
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
              const hasExtraFilters = report.filters.some(
                (f) => !['dateRange', 'outlet', 'subOutlet'].includes(f)
              );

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
                    </div>
                    {hasExtraFilters && (
                      <button
                        type="button"
                        onClick={() => openReportWithFilters(report)}
                        title="More filters (Vendor, Item, Status...)"
                        className="p-1.5 rounded-lg border border-[#E7EAF0] text-[#667085] hover:text-[#084E92] hover:bg-[#EEF2FE] transition cursor-pointer shrink-0"
                      >
                        <Filter size={14} />
                      </button>
                    )}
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

                    {!report.pdfOnly && (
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
                    )}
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
        />
      </div>
    </Container>
  );
};

export default PurchaseReports;

