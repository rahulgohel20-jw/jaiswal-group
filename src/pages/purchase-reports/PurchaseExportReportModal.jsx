import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { notify } from '@/utils/toast';
import { useExportReport } from '@/hooks/useExportReport';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  getAllActiveVendors,
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
} from '@/services/apiServices';
import { extractRawMaterialPage } from '@/utils/rawMaterialPagination';
import {
  PURCHASE_REPORT_CATEGORIES,
  findReportMeta,
  getReportCategory,
} from './purchaseReportsConfig';
import {
  buildReportPayload,
  clearSavedFilters,
  getSavedFilters,
  saveFilters,
} from './reportFilterMemory';

// Drops remembered ids that no longer exist, once the list has loaded
const stillListed = (values, options) =>
  options.length ? values.filter((v) => options.some((o) => o.id === v)) : values;

export const PurchaseExportReportModal = ({
  isOpen,
  onClose,
  categoryKey = 'PR',
  initialReportType = '',
  lockReportType = false,
  initialFromDate = '',
  initialToDate = '',
  initialOutletIds = [],
  initialSubOutletIds = [],
  overrides = {},
  onFiltersChanged,
}) => {
  const category = useMemo(() => getReportCategory(categoryKey), [categoryKey]);
  const availableReports = category?.reports || [];

  const [reportType, setReportType] = useState(
    initialReportType || availableReports[0]?.type || ''
  );
  const [format, setFormat] = useState('PDF');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [outletIds, setOutletIds] = useState([]);
  const [subOutletIds, setSubOutletIds] = useState([]);
  const [vendorIds, setVendorIds] = useState([]);
  const [categoryIds, setCategoryIds] = useState([]);
  const [rawMaterialIds, setRawMaterialIds] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [expiringDays, setExpiringDays] = useState('30');
  const [dateError, setDateError] = useState('');

  const [vendors, setVendors] = useState([]);
  const [categories, setCategories] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);

  const { exporting, exportReport: runExportReport } = useExportReport();
  const {
    showUnitDropdown,
    units,
    effectiveOutletId,
    companyId,
    isOutletUser,
    getSubOutlets,
  } = useOrgScope();

  const activeMeta = useMemo(
    () => findReportMeta(reportType) || availableReports[0] || null,
    [reportType, availableReports]
  );

  const activeFilters = useMemo(
    () => new Set(activeMeta?.filters || ['dateRange']),
    [activeMeta]
  );

  // What was used last time for this report wins over the page's starting values;
  // `overrides` holds what the user changed on the page since then
  const fillFilters = (type) => {
    const f = {
      fromDate: initialFromDate,
      toDate: initialToDate,
      outletIds: initialOutletIds,
      subOutletIds: initialSubOutletIds,
      ...getSavedFilters(companyId)[type],
      ...overrides,
    };
    setFormat(f.format || 'PDF');
    setFromDate(f.fromDate || '');
    setToDate(f.toDate || '');
    setOutletIds(f.outletIds || []);
    setSubOutletIds(f.subOutletIds || []);
    setVendorIds(f.vendorIds || []);
    setCategoryIds(f.categoryIds || []);
    setRawMaterialIds(f.rawMaterialIds || []);
    setStatuses(f.statuses || []);
    setExpiringDays(f.expiringDays || '30');
    setDateError('');
  };

  useEffect(() => {
    if (!isOpen) return;
    const defaultType =
      initialReportType || availableReports[0]?.type || '';
    setReportType(defaultType);
    fillFilters(defaultType);
    // Values are filled once, when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialReportType]);

  // Lazy-load dropdown masters only when needed by active report
  useEffect(() => {
    if (!isOpen) return;

    if (activeFilters.has('vendor') && vendors.length === 0) {
      getAllActiveVendors()
        .then((res) => {
          const raw = res?.data?.data ?? res?.data ?? [];
          setVendors(Array.isArray(raw) ? raw : []);
        })
        .catch(() => {});
    }

    if (activeFilters.has('category') && categories.length === 0) {
      getAllRawMaterialCategory(0)
        .then((res) => {
          const data = res?.data?.data ?? res?.data ?? [];
          const raw = data?.['Raw Material Category Details'] ?? data;
          setCategories(Array.isArray(raw) ? raw : []);
        })
        .catch(() => {});
    }

    if (activeFilters.has('rawMaterial') && rawMaterials.length === 0) {
      getAllRawMaterialItems()
        .then((res) => {
          const { items } = extractRawMaterialPage(res);
          setRawMaterials(Array.isArray(items) ? items : []);
        })
        .catch(() => {});
    }
  }, [isOpen, activeFilters, vendors.length, categories.length, rawMaterials.length]);

  const selectedOutletIds = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return [String(effectiveOutletId)];
    return outletIds;
  }, [isOutletUser, effectiveOutletId, outletIds]);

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

  const vendorOptions = useMemo(
    () =>
      vendors.map((v) => ({
        id: String(v.id ?? v.userId),
        name: v.companyName || v.fullName || v.vendorName || `Vendor #${v.id}`,
      })),
    [vendors]
  );

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        id: String(c.id),
        name: c.nameEnglish || c.name || `Category #${c.id}`,
      })),
    [categories]
  );

  const rawMaterialOptions = useMemo(
    () =>
      rawMaterials.map((rm) => ({
        id: String(rm.id ?? rm.rawMaterialId),
        name: rm.nameEnglish || rm.name || `Item #${rm.id}`,
      })),
    [rawMaterials]
  );

  const statusOptions = (activeMeta?.statusOptions || [])
    .filter((o) => o.value !== 'ALL')
    .map((o) => ({ id: o.value, name: o.label }));

  if (!isOpen) return null;

  const handleReset = () => {
    clearSavedFilters(companyId, reportType);
    setFromDate('');
    setToDate('');
    setOutletIds([]);
    setSubOutletIds([]);
    setVendorIds([]);
    setCategoryIds([]);
    setRawMaterialIds([]);
    setStatuses([]);
    setExpiringDays('30');
    setDateError('');
    onFiltersChanged?.();
  };

  const handleClose = () => {
    if (exporting) return;
    setDateError('');
    onClose();
  };

  const handleSubmit = async () => {
    setDateError('');

    if (!reportType) {
      notify.error('Please select a report.');
      return;
    }

    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      const err = 'From Date cannot be after To Date.';
      setDateError(err);
      notify.error(err);
      return;
    }

    const effectiveFormat = format;
    const offered = (name, values) => (activeFilters.has(name) ? values : []);
    const applied = {
      format: effectiveFormat,
      fromDate,
      toDate,
      outletIds: selectedOutletIds,
      subOutletIds: offered('subOutlet', stillListed(subOutletIds, subOutletOptions)),
      vendorIds: offered('vendor', stillListed(vendorIds, vendorOptions)),
      categoryIds: offered('category', stillListed(categoryIds, categoryOptions)),
      rawMaterialIds: offered('rawMaterial', stillListed(rawMaterialIds, rawMaterialOptions)),
      statuses: offered('status', statuses),
      expiringDays: activeFilters.has('expiringDays') ? expiringDays : '30',
    };
    const payload = buildReportPayload(activeMeta, effectiveFormat, applied, companyId);

    const ext = effectiveFormat === 'CSV' ? 'csv' : 'pdf';
    const safeTitle = (activeMeta?.title || reportType).replace(/[^a-zA-Z0-9]+/g, '_');
    const fileName = `${safeTitle}_${Date.now()}.${ext}`;

    const res = await runExportReport(payload, {
      fileName,
      successMessage: `${activeMeta?.title || 'Report'} exported successfully.`,
      errorMessage: 'Failed to export report.',
    });

    if (res?.success) {
      saveFilters(companyId, reportType, applied);
      onFiltersChanged?.();
      handleClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl mx-4 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-5 border-b border-[#E7EAF0]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FE] flex items-center justify-center text-[#2952E3] shrink-0">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#101828]">
                {lockReportType && activeMeta ? activeMeta.title : category?.label || 'Export Purchase Report'}
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                {activeMeta?.description || category?.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={exporting}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors text-gray-400 hover:text-gray-600 cursor-pointer disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Report Selector */}
          {!lockReportType && (
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Select Report
              </label>
              <Select
                value={reportType}
                onValueChange={(val) => {
                  setReportType(val);
                  fillFilters(val);
                }}
              >
                <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs font-medium text-[#101828]">
                  <SelectValue placeholder="Choose a report" />
                </SelectTrigger>
                <SelectContent className="z-[70]">
                  {availableReports.map((r) => (
                    <SelectItem key={r.type} value={r.type}>
                      {r.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Export Format */}
          <div>
            <label className="block text-xs font-semibold text-[#344054] mb-1.5">
              Export Format
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('PDF')}
                className={`flex items-center justify-center gap-2 h-10 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  format === 'PDF'
                    ? 'bg-[#EEF2FE] border-[#2952E3] text-[#084E92]'
                    : 'bg-white border-[#E7EAF0] text-[#344054] hover:bg-gray-50'
                }`}
              >
                <FileText size={15} />
                PDF Document
              </button>
              <button
                type="button"
                onClick={() => setFormat('CSV')}
                className={`flex items-center justify-center gap-2 h-10 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  format === 'CSV'
                    ? 'bg-[#EEF2FE] border-[#2952E3] text-[#084E92]'
                    : 'bg-white border-[#E7EAF0] text-[#344054] hover:bg-gray-50'
                }`}
              >
                <FileSpreadsheet size={15} />
                CSV / Excel
              </button>
            </div>
          </div>

          {/* Filters: every list allows several values; nothing selected means all */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeFilters.has('outlet') && showUnitDropdown && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Unit / Outlet
                </label>
                <MultiSelectFilter
                  options={unitOptions}
                  selected={outletIds}
                  onChange={(vals) => {
                    setOutletIds(vals);
                    setSubOutletIds([]);
                  }}
                  placeholder="All Units"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('subOutlet') && subOutletOptions.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Site / Sub-Outlet
                </label>
                <MultiSelectFilter
                  options={subOutletOptions}
                  selected={stillListed(subOutletIds, subOutletOptions)}
                  onChange={setSubOutletIds}
                  placeholder="All Sites"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('vendor') && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Vendor
                </label>
                <MultiSelectFilter
                  options={vendorOptions}
                  selected={stillListed(vendorIds, vendorOptions)}
                  onChange={setVendorIds}
                  placeholder="All Vendors"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('category') && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Category
                </label>
                <MultiSelectFilter
                  options={categoryOptions}
                  selected={stillListed(categoryIds, categoryOptions)}
                  onChange={setCategoryIds}
                  placeholder="All Categories"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('rawMaterial') && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Raw Material Item
                </label>
                <MultiSelectFilter
                  options={rawMaterialOptions}
                  selected={stillListed(rawMaterialIds, rawMaterialOptions)}
                  onChange={setRawMaterialIds}
                  placeholder="All Raw Materials"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('status') && statusOptions.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Status
                </label>
                <MultiSelectFilter
                  options={statusOptions}
                  selected={statuses}
                  onChange={setStatuses}
                  placeholder="All Status"
                  contentClassName="z-[70]"
                />
              </div>
            )}
            {activeFilters.has('expiringDays') && (
              <div>
                <label className="block text-[11px] font-medium text-gray-500 mb-1">
                  Expiring Within (Days)
                </label>
                <Select value={expiringDays} onValueChange={setExpiringDays}>
                  <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                    <SelectValue placeholder="Next 30 Days" />
                  </SelectTrigger>
                  <SelectContent className="z-[70]">
                    <SelectItem value="7">Next 7 Days</SelectItem>
                    <SelectItem value="15">Next 15 Days</SelectItem>
                    <SelectItem value="30">Next 30 Days</SelectItem>
                    <SelectItem value="60">Next 60 Days</SelectItem>
                    <SelectItem value="90">Next 90 Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* Date Range */}
          {activeFilters.has('dateRange') && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#344054]">
                  Date Range
                </label>
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                      setDateError('');
                    }}
                    className="text-[11px] text-[#2952E3] hover:underline cursor-pointer"
                  >
                    Clear Dates
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-gray-500 block mb-1">From Date</label>
                  <div className="relative">
                    <Calendar
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => {
                        setFromDate(e.target.value);
                        if (dateError) setDateError('');
                      }}
                      className="w-full h-10 border border-[#E7EAF0] rounded-xl pl-9 pr-3 text-xs text-[#101828] bg-white outline-none focus:border-[#2952E3] focus:ring-1 focus:ring-[#2952E3]/20"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-gray-500 block mb-1">To Date</label>
                  <div className="relative">
                    <Calendar
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <input
                      type="date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(e) => {
                        setToDate(e.target.value);
                        if (dateError) setDateError('');
                      }}
                      className="w-full h-10 border border-[#E7EAF0] rounded-xl pl-9 pr-3 text-xs text-[#101828] bg-white outline-none focus:border-[#2952E3] focus:ring-1 focus:ring-[#2952E3]/20"
                    />
                  </div>
                </div>
              </div>
              {dateError && (
                <p className="text-xs text-[#C0293D] mt-1.5 flex items-center gap-1">
                  <AlertTriangle size={12} />
                  {dateError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-[#E7EAF0] bg-[#F9FAFC]">
          <button
            type="button"
            onClick={handleReset}
            disabled={exporting}
            className="mr-auto text-xs font-semibold text-[#2952E3] hover:underline cursor-pointer disabled:opacity-50"
          >
            Reset filters
          </button>
          <button
            type="button"
            onClick={handleClose}
            disabled={exporting}
            className="px-4 py-2 rounded-xl border border-[#E7EAF0] text-xs font-semibold text-[#344054] hover:bg-white transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={exporting}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#084E92] text-white text-xs font-semibold hover:bg-[#073e77] transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
          >
            {exporting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Download size={14} />
                Export {format}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PurchaseExportReportModal;

