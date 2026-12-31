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
import SearchableSelect from '@/utils/SearchableSelect';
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

export const PurchaseExportReportModal = ({
  isOpen,
  onClose,
  categoryKey = 'PR',
  initialReportType = '',
  lockReportType = false,
}) => {
  const category = useMemo(() => getReportCategory(categoryKey), [categoryKey]);
  const availableReports = category?.reports || [];

  const [reportType, setReportType] = useState(
    initialReportType || availableReports[0]?.type || ''
  );
  const [format, setFormat] = useState('PDF');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [outletId, setOutletId] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [status, setStatus] = useState('ALL');
  const [expiringDays, setExpiringDays] = useState('30');
  const [dateError, setDateError] = useState('');

  const [vendors, setVendors] = useState([]);
  const [categories, setCategories] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);

  const { exporting, exportReport: runExportReport } = useExportReport();
  const {
    showUnitDropdown,
    units,
    selectedUnitId,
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

  // Sync defaults when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const defaultType =
      initialReportType || availableReports[0]?.type || '';
    setReportType(defaultType);
    setFormat('PDF');
    setFromDate('');
    setToDate('');
    setOutletId(
      isOutletUser && effectiveOutletId > 0
        ? String(effectiveOutletId)
        : selectedUnitId
          ? String(selectedUnitId)
          : ''
    );
    setSubOutletId('');
    setVendorId('');
    setCategoryId('');
    setRawMaterialId('');
    setStatus('ALL');
    setExpiringDays('30');
    setDateError('');
  }, [isOpen, initialReportType, availableReports, isOutletUser, effectiveOutletId, selectedUnitId]);

  // Ensure format stays PDF for pdfOnly reports
  useEffect(() => {
    if (activeMeta?.pdfOnly) {
      setFormat('PDF');
    }
  }, [activeMeta]);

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
          const raw = res?.data?.data ?? res?.data ?? [];
          setCategories(Array.isArray(raw) ? raw : []);
        })
        .catch(() => {});
    }

    if (activeFilters.has('rawMaterial') && rawMaterials.length === 0) {
      getAllRawMaterialItems({ page: 1, size: 500 })
        .then((res) => {
          const { items } = extractRawMaterialPage(res, 1, 500);
          setRawMaterials(Array.isArray(items) ? items : []);
        })
        .catch(() => {});
    }
  }, [isOpen, activeFilters, vendors.length, categories.length, rawMaterials.length]);

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (outletId && Number(outletId) > 0) return Number(outletId);
    return null;
  }, [isOutletUser, effectiveOutletId, outletId]);

  const subOutlets = useMemo(() => {
    if (!resolvedOrgId || !getSubOutlets) return [];
    return getSubOutlets(resolvedOrgId) || [];
  }, [resolvedOrgId, getSubOutlets]);

  const vendorOptions = useMemo(
    () => [
      { value: '', label: 'All Vendors' },
      ...vendors.map((v) => ({
        value: String(v.id ?? v.userId),
        label: v.companyName || v.fullName || v.vendorName || `Vendor #${v.id}`,
      })),
    ],
    [vendors]
  );

  const categoryOptions = useMemo(
    () => [
      { value: '', label: 'All Categories' },
      ...categories.map((c) => ({
        value: String(c.id),
        label: c.nameEnglish || c.name || `Category #${c.id}`,
      })),
    ],
    [categories]
  );

  const rawMaterialOptions = useMemo(
    () => [
      { value: '', label: 'All Raw Materials' },
      ...rawMaterials.map((rm) => ({
        value: String(rm.id ?? rm.rawMaterialId),
        label: rm.nameEnglish || rm.name || `Item #${rm.id}`,
      })),
    ],
    [rawMaterials]
  );

  if (!isOpen) return null;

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

    if (activeMeta?.pairedDatesRequired) {
      if ((fromDate && !toDate) || (!fromDate && toDate)) {
        const err = 'Both From Date and To Date are required when filtering by date for this report.';
        setDateError(err);
        notify.error(err);
        return;
      }
    }

    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      const err = 'From Date cannot be after To Date.';
      setDateError(err);
      notify.error(err);
      return;
    }

    const effectiveFormat = activeMeta?.pdfOnly ? 'PDF' : format;
    const payload = {
      type: reportType,
      format: effectiveFormat,
      fromDate: fromDate || null,
      toDate: toDate || null,
      companyId: !resolvedOrgId && companyId ? Number(companyId) : null,
      outletId: resolvedOrgId || null,
      subOutletId: subOutletId ? Number(subOutletId) : null,
      vendorId: vendorId ? Number(vendorId) : null,
      categoryId: categoryId ? Number(categoryId) : null,
      rawMaterialId: rawMaterialId ? Number(rawMaterialId) : null,
      status: status && status !== 'ALL' ? status : null,
      expiringDays:
        activeFilters.has('expiringDays') && Number(expiringDays) > 0
          ? Number(expiringDays)
          : null,
    };

    const ext = effectiveFormat === 'CSV' ? 'csv' : 'pdf';
    const safeTitle = (activeMeta?.title || reportType).replace(/[^a-zA-Z0-9]+/g, '_');
    const fileName = `${safeTitle}_${Date.now()}.${ext}`;

    const res = await runExportReport(payload, {
      fileName,
      successMessage: `${activeMeta?.title || 'Report'} exported successfully.`,
      errorMessage: 'Failed to export report.',
    });

    if (res?.success) {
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
                  setStatus('ALL');
                  setDateError('');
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
          {!activeMeta?.pdfOnly && (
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
          )}

          {/* Location Filters */}
          {(activeFilters.has('outlet') || activeFilters.has('subOutlet')) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeFilters.has('outlet') && showUnitDropdown && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Unit / Outlet
                  </label>
                  <SearchableSelect
                    name="reportOutletId"
                    value={outletId}
                    onChange={(e) => {
                      const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                      setOutletId(val ? String(val) : '');
                      setSubOutletId('');
                    }}
                    options={[
                      { value: '', label: 'All Units' },
                      ...units.map((u) => ({
                        value: String(u.id),
                        label: u.name || u.companyNameEnglish,
                      })),
                    ]}
                    placeholder="All Units"
                  />
                </div>
              )}

              {activeFilters.has('subOutlet') && subOutlets.length > 0 && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Site / Sub-Outlet
                  </label>
                  <SearchableSelect
                    name="reportSubOutletId"
                    value={subOutletId}
                    onChange={(e) => {
                      const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                      setSubOutletId(val ? String(val) : '');
                    }}
                    options={[
                      { value: '', label: 'All Sites' },
                      ...subOutlets.map((s) => ({
                        value: String(s.id),
                        label: s.subOutletName || s.name,
                      })),
                    ]}
                    placeholder="All Sites"
                  />
                </div>
              )}
            </div>
          )}

          {/* Contextual Filters (Vendor / Category / Raw Material / Status / Expiring Days) */}
          {(activeFilters.has('vendor') ||
            activeFilters.has('category') ||
            activeFilters.has('rawMaterial') ||
            activeFilters.has('status') ||
            activeFilters.has('expiringDays')) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeFilters.has('vendor') && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Vendor
                  </label>
                  <SearchableSelect
                    name="reportVendorId"
                    value={vendorId}
                    onChange={(e) => {
                      const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                      setVendorId(val ? String(val) : '');
                    }}
                    options={vendorOptions}
                    placeholder="All Vendors"
                  />
                </div>
              )}

              {activeFilters.has('category') && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Category
                  </label>
                  <SearchableSelect
                    name="reportCategoryId"
                    value={categoryId}
                    onChange={(e) => {
                      const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                      setCategoryId(val ? String(val) : '');
                    }}
                    options={categoryOptions}
                    placeholder="All Categories"
                  />
                </div>
              )}

              {activeFilters.has('rawMaterial') && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Raw Material Item
                  </label>
                  <SearchableSelect
                    name="reportRawMaterialId"
                    value={rawMaterialId}
                    onChange={(e) => {
                      const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                      setRawMaterialId(val ? String(val) : '');
                    }}
                    options={rawMaterialOptions}
                    placeholder="All Raw Materials"
                  />
                </div>
              )}

              {activeFilters.has('status') && activeMeta?.statusOptions && (
                <div>
                  <label className="block text-[11px] font-medium text-gray-500 mb-1">
                    Status
                  </label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent className="z-[70]">
                      {activeMeta.statusOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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
          )}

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
                Export {activeMeta?.pdfOnly ? 'PDF' : format}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PurchaseExportReportModal;

