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
  getActiveAssetBrands,
  getActiveAssetCategories,
  getActiveConditions,
  getActiveStatuses,
  getAllAssetAuditEvents,
  getAllActiveEmployees,
  getAllActiveWithSearchPaginated,
  getAllDepartmentMaster,
  getAssetUnitLocationsByOrganization,
  getSubCategoriesByCategory,
} from '@/services/apiServices';
import {
  ALL_ASSET_REPORTS,
  AUDIT_STATUS_OPTIONS,
  DISCREPANCY_STATUS_OPTIONS,
  GROUP_BY_OPTIONS,
  MAINTENANCE_STATUS_OPTIONS,
  QR_PRINTED_OPTIONS,
  TRANSFER_TYPE_OPTIONS,
  findAssetReportMeta,
  getAssetReportCategory,
} from './assetReportsConfig';

const extractList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data?.data?.['Department Details'])) return res.data.data['Department Details'];
  if (Array.isArray(res?.data?.data?.departmentDetails)) return res.data.data.departmentDetails;
  if (Array.isArray(res?.data?.['Department Details'])) return res.data['Department Details'];
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const getAssetLabel = (a) => {
  if (!a) return '';
  const name = a.itemName || a.assetName || a.name || `Asset #${a.id}`;
  return a.assetCode ? `${a.assetCode} - ${name}` : name;
};

const toNumOrNull = (val) => {
  const n = Number(val);
  return val !== '' && val !== null && val !== undefined && !Number.isNaN(n) && n > 0 ? n : null;
};

const ASSET_PAGE_SIZE = 20;

export const AssetExportReportModal = ({
  isOpen,
  onClose,
  categoryKey = 'INVENTORY',
  initialReportType = '',
  allowedReportTypes = null,
  lockReportType = false,
  initialFilters = {},
}) => {
  const category = useMemo(() => getAssetReportCategory(categoryKey), [categoryKey]);

  const availableReports = useMemo(() => {
    if (Array.isArray(allowedReportTypes) && allowedReportTypes.length > 0) {
      const allowedSet = new Set(allowedReportTypes);
      return ALL_ASSET_REPORTS.filter((r) => allowedSet.has(r.type));
    }
    return category?.reports || ALL_ASSET_REPORTS;
  }, [allowedReportTypes, category]);

  const [reportType, setReportType] = useState('');
  const [format, setFormat] = useState('PDF');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [custodianType, setCustodianType] = useState('');
  const [custodianValue, setCustodianValue] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subCategoryId, setSubCategoryId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [conditionId, setConditionId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [auditEventId, setAuditEventId] = useState('');
  const [auditStatus, setAuditStatus] = useState('');
  const [maintenanceStatus, setMaintenanceStatus] = useState('');
  const [discrepancyStatus, setDiscrepancyStatus] = useState('');
  const [transferType, setTransferType] = useState('');
  const [groupBy, setGroupBy] = useState('ORGANIZATION');
  const [isPrinted, setIsPrinted] = useState('');
  const [dateError, setDateError] = useState('');

  const [locations, setLocations] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [categories, setCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [conditions, setConditions] = useState([]);
  const [brands, setBrands] = useState([]);
  const [assets, setAssets] = useState([]);
  const [selectedAssetOption, setSelectedAssetOption] = useState(null);
  const [assetSearch, setAssetSearch] = useState('');
  const [debouncedAssetSearch, setDebouncedAssetSearch] = useState('');
  const [assetPage, setAssetPage] = useState(0);
  const [assetHasMore, setAssetHasMore] = useState(false);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadingMoreAssets, setLoadingMoreAssets] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [auditEvents, setAuditEvents] = useState([]);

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
    () => findAssetReportMeta(reportType) || availableReports[0] || null,
    [reportType, availableReports]
  );

  const activeFilters = useMemo(
    () => new Set(activeMeta?.filters || ['dateRange']),
    [activeMeta]
  );

  // For ASSET_AUDIT_EVENT_REPORT, selecting a specific Audit Event switches to Single-Event Mode
  const isSingleAuditEventMode =
    activeMeta?.type === 'ASSET_AUDIT_EVENT_REPORT' && Boolean(auditEventId);

  const initialFiltersKey = useMemo(() => JSON.stringify(initialFilters || {}), [initialFilters]);

  useEffect(() => {
    if (!isOpen) return;
    const parsedFilters = initialFilters || {};
    const defaultType =
      initialReportType || availableReports[0]?.type || '';
    const defaultOrg =
      parsedFilters.organizationId !== undefined && parsedFilters.organizationId !== null
        ? String(parsedFilters.organizationId || '')
        : isOutletUser && effectiveOutletId > 0
          ? String(effectiveOutletId)
          : selectedUnitId
            ? String(selectedUnitId)
            : '';

    setReportType(defaultType);
    setFormat(parsedFilters.format || 'PDF');
    setFromDate(parsedFilters.fromDate || '');
    setToDate(parsedFilters.toDate || '');
    setOrganizationId(defaultOrg);
    setSubOutletId(parsedFilters.subOutletId ? String(parsedFilters.subOutletId) : '');
    setLocationId(parsedFilters.locationId ? String(parsedFilters.locationId) : '');
    setDepartmentId(parsedFilters.departmentId ? String(parsedFilters.departmentId) : '');
    setCustodianType(parsedFilters.custodianType || '');
    setCustodianValue(parsedFilters.custodianValue ? String(parsedFilters.custodianValue) : '');
    setCategoryId(parsedFilters.categoryId ? String(parsedFilters.categoryId) : '');
    setSubCategoryId(parsedFilters.subCategoryId ? String(parsedFilters.subCategoryId) : '');
    setStatusId(parsedFilters.statusId ? String(parsedFilters.statusId) : '');
    setConditionId(parsedFilters.conditionId ? String(parsedFilters.conditionId) : '');
    setBrandId(parsedFilters.brandId ? String(parsedFilters.brandId) : '');
    setAssetId(parsedFilters.assetId ? String(parsedFilters.assetId) : '');
    setSelectedAssetOption(null);
    setAssetSearch('');
    setDebouncedAssetSearch('');
    setAssetPage(0);
    setAuditEventId(parsedFilters.auditEventId ? String(parsedFilters.auditEventId) : '');
    setAuditStatus(parsedFilters.auditStatus || '');
    setMaintenanceStatus(parsedFilters.maintenanceStatus || '');
    setDiscrepancyStatus(parsedFilters.discrepancyStatus || '');
    setTransferType(parsedFilters.transferType || '');
    setGroupBy(parsedFilters.groupBy || 'ORGANIZATION');
    setIsPrinted(
      parsedFilters.isPrinted !== undefined && parsedFilters.isPrinted !== null
        ? String(parsedFilters.isPrinted)
        : ''
    );
    setDateError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialReportType, initialFiltersKey, isOutletUser, effectiveOutletId, selectedUnitId]);

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (organizationId && Number(organizationId) > 0) return Number(organizationId);
    return null;
  }, [isOutletUser, effectiveOutletId, organizationId]);

  const subOutlets = useMemo(() => {
    if (!resolvedOrgId || !getSubOutlets) return [];
    return getSubOutlets(resolvedOrgId) || [];
  }, [resolvedOrgId, getSubOutlets]);

  // Load locations when org changes
  useEffect(() => {
    if (!isOpen || !activeFilters.has('location')) return;
    const targetOrgId = resolvedOrgId || (companyId ? Number(companyId) : null);
    if (!targetOrgId) {
      setLocations([]);
      return;
    }

    let cancelled = false;
    setLoadingLocations(true);
    getAssetUnitLocationsByOrganization(targetOrgId)
      .then((res) => {
        if (!cancelled) setLocations(extractList(res));
      })
      .catch(() => {
        if (!cancelled) setLocations([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLocations(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeFilters, resolvedOrgId, companyId]);

  // Load sub-categories when category changes
  useEffect(() => {
    if (!isOpen || !activeFilters.has('subCategory') || !categoryId) {
      setSubCategories([]);
      return;
    }
    let cancelled = false;
    getSubCategoriesByCategory(categoryId)
      .then((res) => {
        if (!cancelled) setSubCategories(extractList(res));
      })
      .catch(() => {
        if (!cancelled) setSubCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeFilters, categoryId]);

  // Lazy-load dropdown masters only when required by the active report
  useEffect(() => {
    if (!isOpen) return;

    if (activeFilters.has('category') && categories.length === 0) {
      getActiveAssetCategories()
        .then((res) => setCategories(extractList(res)))
        .catch(() => {});
    }
    if (activeFilters.has('status') && statuses.length === 0) {
      getActiveStatuses()
        .then((res) => setStatuses(extractList(res)))
        .catch(() => {});
    }
    if (activeFilters.has('condition') && conditions.length === 0) {
      getActiveConditions()
        .then((res) => setConditions(extractList(res)))
        .catch(() => {});
    }
    if (activeFilters.has('brand') && brands.length === 0) {
      getActiveAssetBrands()
        .then((res) => setBrands(extractList(res)))
        .catch(() => {});
    }
    if ((activeFilters.has('department') || activeFilters.has('custodian')) && departments.length === 0) {
      getAllDepartmentMaster()
        .then((res) => setDepartments(extractList(res)))
        .catch(() => {});
    }
    if (activeFilters.has('custodian') && employees.length === 0) {
      getAllActiveEmployees()
        .then((res) => setEmployees(extractList(res)))
        .catch(() => {});
    }
  }, [
    isOpen,
    activeFilters,
    categories.length,
    statuses.length,
    conditions.length,
    brands.length,
    departments.length,
    employees.length,
  ]);

  // Debounce asset search term
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAssetSearch(assetSearch.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [assetSearch]);

  // Fetch paginated assets with search
  const fetchPaginatedAssets = async (pageToLoad, searchTerm, append = false) => {
    if (append) {
      setLoadingMoreAssets(true);
    } else {
      setLoadingAssets(true);
    }

    try {
      const res = await getAllActiveWithSearchPaginated({
        page: pageToLoad,
        size: ASSET_PAGE_SIZE,
        search: searchTerm || undefined,
      });
      const pageData = res?.data?.data ?? res?.data ?? {};
      const list = Array.isArray(pageData?.content)
        ? pageData.content
        : extractList(res);

      setAssets((prev) => {
        if (!append) return list;
        const seen = new Set(prev.map((item) => String(item.id)));
        const merged = [...prev];
        list.forEach((item) => {
          if (!seen.has(String(item.id))) {
            seen.add(String(item.id));
            merged.push(item);
          }
        });
        return merged;
      });

      setAssetPage(pageToLoad);
      if (typeof pageData?.last === 'boolean') {
        setAssetHasMore(!pageData.last);
      } else if (typeof pageData?.totalPages === 'number') {
        setAssetHasMore(pageToLoad + 1 < pageData.totalPages);
      } else {
        setAssetHasMore(list.length === ASSET_PAGE_SIZE);
      }
    } catch {
      if (!append) setAssets([]);
      setAssetHasMore(false);
    } finally {
      setLoadingAssets(false);
      setLoadingMoreAssets(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !activeFilters.has('asset')) return;
    fetchPaginatedAssets(0, debouncedAssetSearch, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeFilters, debouncedAssetSearch]);

  // Load Audit Events when needed (re-fetches if org filter changes)
  useEffect(() => {
    if (!isOpen || !activeFilters.has('auditEvent')) return;
    let cancelled = false;
    const params = resolvedOrgId ? { organizationId: resolvedOrgId } : {};
    getAllAssetAuditEvents(params)
      .then((res) => {
        if (!cancelled) setAuditEvents(extractList(res));
      })
      .catch(() => {
        if (!cancelled) setAuditEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeFilters, resolvedOrgId]);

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

    if (!isSingleAuditEventMode && fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      const err = 'From Date cannot be after To Date.';
      setDateError(err);
      notify.error(err);
      return;
    }

    if (custodianType && !custodianValue) {
      notify.error(`Please select ${custodianType === 'USER' ? 'an Employee' : 'a Department'} for the Custodian filter.`);
      return;
    }

    const payload = {
      type: reportType,
      format,
    };

    if (isSingleAuditEventMode) {
      payload.id = Number(auditEventId);
    } else {
      if (activeFilters.has('auditEvent') && auditEventId) {
        payload.id = Number(auditEventId);
      }
      if (activeFilters.has('dateRange')) {
        if (fromDate) payload.fromDate = fromDate;
        if (toDate) payload.toDate = toDate;
      }
      if (activeFilters.has('organization')) {
        if (resolvedOrgId) {
          payload.organizationId = resolvedOrgId;
        } else if (companyId) {
          payload.companyId = Number(companyId);
        }
      }
      if (activeFilters.has('location') && toNumOrNull(locationId)) {
        payload.assetUnitLocationId = Number(locationId);
      }
      if (activeFilters.has('subOutlet') && toNumOrNull(subOutletId)) {
        payload.subOutletId = Number(subOutletId);
      }
      if (activeFilters.has('department') && toNumOrNull(departmentId)) {
        payload.departmentId = Number(departmentId);
      }
      if (activeFilters.has('custodian') && custodianType && toNumOrNull(custodianValue)) {
        payload.custodianType = custodianType;
        payload.custodianValue = Number(custodianValue);
      }
      if (activeFilters.has('category') && toNumOrNull(categoryId)) {
        payload.categoryId = Number(categoryId);
      }
      if (activeFilters.has('subCategory') && toNumOrNull(subCategoryId)) {
        payload.subCategoryId = Number(subCategoryId);
      }
      if (activeFilters.has('status') && toNumOrNull(statusId)) {
        payload.statusId = Number(statusId);
      }
      if (activeFilters.has('condition') && toNumOrNull(conditionId)) {
        payload.conditionId = Number(conditionId);
      }
      if (activeFilters.has('brand') && toNumOrNull(brandId)) {
        payload.brandId = Number(brandId);
      }
      if (activeFilters.has('asset') && toNumOrNull(assetId)) {
        payload.assetId = Number(assetId);
      }
      if (activeFilters.has('auditStatus') && auditStatus) {
        payload.auditStatus = auditStatus;
      }
      if (activeFilters.has('maintenanceStatus') && maintenanceStatus) {
        payload.maintenanceStatus = maintenanceStatus;
      }
      if (activeFilters.has('discrepancyStatus') && discrepancyStatus) {
        payload.discrepancyStatus = discrepancyStatus;
      }
      if (activeFilters.has('transferType') && transferType) {
        payload.transferType = transferType;
      }
      if (activeFilters.has('groupBy') && groupBy) {
        payload.groupBy = groupBy;
      }
      if (activeFilters.has('isPrinted') && (isPrinted === 'true' || isPrinted === 'false')) {
        payload.isPrinted = isPrinted === 'true';
      }
    }

    const ext = format === 'CSV' ? 'csv' : 'pdf';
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

  const custodianValueOptions =
    custodianType === 'USER'
      ? [
          { value: '', label: 'Select Employee' },
          ...employees.map((emp) => ({
            value: String(emp.id),
            label:
              emp.fullName ||
              [emp.firstName, emp.lastName].filter(Boolean).join(' ') ||
              emp.employeeName ||
              `Employee #${emp.id}`,
          })),
        ]
      : custodianType === 'DEPT'
        ? [
            { value: '', label: 'Select Department' },
            ...departments.map((d) => ({
              value: String(d.id),
              label: d.name || d.departmentName || d.deptName || `Department #${d.id}`,
            })),
          ]
        : [{ value: '', label: 'Select Custodian Type First' }];

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl mx-4 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-5 border-b border-[#E7EAF0]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FE] flex items-center justify-center text-[#2952E3] shrink-0">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#101828]">
                {lockReportType && activeMeta ? activeMeta.title : category?.label || 'Export Asset Report'}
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
          {!lockReportType && availableReports.length > 1 && (
            <div>
              <label className="block text-xs font-semibold text-[#344054] mb-1.5">
                Select Report
              </label>
              <Select
                value={reportType}
                onValueChange={(val) => {
                  setReportType(val);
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

          {/* Audit Event Picker (Single-Event Mode for Audit Event Report / Filter for Discrepancy) */}
          {activeFilters.has('auditEvent') && (
            <div>
              <label className="block text-[11px] font-medium text-gray-500 mb-1">
                Specific Audit Event{' '}
                {activeMeta?.type === 'ASSET_AUDIT_EVENT_REPORT'
                  ? '(Optional — leave blank for Multi-Event Summary)'
                  : '(Optional)'}
              </label>
              <SearchableSelect
                name="assetReportAuditEvent"
                value={auditEventId}
                onChange={(e) => {
                  const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                  setAuditEventId(val ? String(val) : '');
                }}
                options={(() => {
                  const mapped = auditEvents.map((ev) => ({
                    value: String(ev.id),
                    label: `${ev.eventCode || `EVT-${String(ev.id).padStart(4, '0')}`}${
                      ev.organizationName ? ` • ${ev.organizationName}` : ''
                    }${ev.assetUnitLocationName ? ` (${ev.assetUnitLocationName})` : ''}`,
                  }));
                  if (
                    auditEventId &&
                    initialFilters?.auditEventLabel &&
                    !mapped.some((opt) => opt.value === String(auditEventId))
                  ) {
                    mapped.unshift({
                      value: String(auditEventId),
                      label: initialFilters.auditEventLabel,
                    });
                  }
                  return [
                    {
                      value: '',
                      label:
                        activeMeta?.type === 'ASSET_AUDIT_EVENT_REPORT'
                          ? 'All Events (Multi-Event Summary)'
                          : 'All Audit Events',
                    },
                    ...mapped,
                  ];
                })()}
                placeholder="All Audit Events"
              />
            </div>
          )}

          {/* Report-specific single controls */}
          {!isSingleAuditEventMode &&
            (activeFilters.has('groupBy') ||
              activeFilters.has('isPrinted') ||
              activeFilters.has('auditStatus') ||
              activeFilters.has('maintenanceStatus') ||
              activeFilters.has('discrepancyStatus') ||
              activeFilters.has('transferType')) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeFilters.has('groupBy') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Group By
                    </label>
                    <Select value={groupBy} onValueChange={setGroupBy}>
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="Group By" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {GROUP_BY_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeFilters.has('isPrinted') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      QR Print Status
                    </label>
                    <Select value={isPrinted || 'ALL'} onValueChange={(v) => setIsPrinted(v === 'ALL' ? '' : v)}>
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="All QR Codes" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {QR_PRINTED_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value || 'ALL'} value={opt.value || 'ALL'}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeFilters.has('auditStatus') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Audit Event Status
                    </label>
                    <Select value={auditStatus || 'ALL'} onValueChange={(v) => setAuditStatus(v === 'ALL' ? '' : v)}>
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="All Audit Status" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {AUDIT_STATUS_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value || 'ALL'} value={opt.value || 'ALL'}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeFilters.has('maintenanceStatus') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Maintenance Status
                    </label>
                    <Select
                      value={maintenanceStatus || 'ALL'}
                      onValueChange={(v) => setMaintenanceStatus(v === 'ALL' ? '' : v)}
                    >
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="All Maintenance Status" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {MAINTENANCE_STATUS_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value || 'ALL'} value={opt.value || 'ALL'}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeFilters.has('discrepancyStatus') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Discrepancy Type
                    </label>
                    <Select
                      value={discrepancyStatus || 'ALL'}
                      onValueChange={(v) => setDiscrepancyStatus(v === 'ALL' ? '' : v)}
                    >
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="All Discrepancy Types" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {DISCREPANCY_STATUS_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value || 'ALL'} value={opt.value || 'ALL'}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {activeFilters.has('transferType') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Transfer Type
                    </label>
                    <Select
                      value={transferType || 'ALL'}
                      onValueChange={(v) => setTransferType(v === 'ALL' ? '' : v)}
                    >
                      <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                        <SelectValue placeholder="All Transfer Types" />
                      </SelectTrigger>
                      <SelectContent className="z-[70]">
                        {TRANSFER_TYPE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value || 'ALL'} value={opt.value || 'ALL'}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

          {/* Organization / Location / Sub-Outlet */}
          {!isSingleAuditEventMode &&
            (activeFilters.has('organization') ||
              activeFilters.has('location') ||
              activeFilters.has('subOutlet')) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeFilters.has('organization') && showUnitDropdown && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Company / Unit
                    </label>
                    <SearchableSelect
                      name="assetReportOrgId"
                      value={organizationId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setOrganizationId(val ? String(val) : '');
                        setLocationId('');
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

                {activeFilters.has('location') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Asset Location
                    </label>
                    <SearchableSelect
                      name="assetReportLocationId"
                      value={locationId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setLocationId(val ? String(val) : '');
                      }}
                      options={[
                        {
                          value: '',
                          label: loadingLocations ? 'Loading...' : 'All Locations',
                        },
                        ...locations.map((loc) => ({
                          value: String(loc.id),
                          label: loc.locationName || loc.name || `Location #${loc.id}`,
                        })),
                      ]}
                      disabled={loadingLocations || (!resolvedOrgId && !companyId)}
                      placeholder="All Locations"
                    />
                  </div>
                )}

                {activeFilters.has('subOutlet') && subOutlets.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Site / Sub-Outlet
                    </label>
                    <SearchableSelect
                      name="assetReportSubOutletId"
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

          {/* Department (only when Custodian isn't present) & Custodian */}
          {!isSingleAuditEventMode &&
            ((activeFilters.has('department') && !activeFilters.has('custodian')) ||
              activeFilters.has('custodian')) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeFilters.has('department') && !activeFilters.has('custodian') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Department
                    </label>
                    <SearchableSelect
                      name="assetReportDepartmentId"
                      value={departmentId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setDepartmentId(val ? String(val) : '');
                      }}
                      options={[
                        { value: '', label: 'All Departments' },
                        ...departments.map((d) => ({
                          value: String(d.id),
                          label: d.name || d.departmentName || d.deptName || `Department #${d.id}`,
                        })),
                      ]}
                      placeholder="All Departments"
                    />
                  </div>
                )}

                {activeFilters.has('custodian') && (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-gray-500 mb-1">
                        Custodian Type
                      </label>
                      <Select
                        value={custodianType || 'ALL'}
                        onValueChange={(v) => {
                          setCustodianType(v === 'ALL' ? '' : v);
                          setCustodianValue('');
                        }}
                      >
                        <SelectTrigger className="w-full h-10 rounded-xl border-[#E7EAF0] text-xs">
                          <SelectValue placeholder="All Custodians" />
                        </SelectTrigger>
                        <SelectContent className="z-[70]">
                          <SelectItem value="ALL">All Custodians</SelectItem>
                          <SelectItem value="USER">Employee (User)</SelectItem>
                          <SelectItem value="DEPT">Department</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-gray-500 mb-1">
                        Custodian
                      </label>
                      <SearchableSelect
                        name="assetReportCustodianValue"
                        value={custodianValue}
                        onChange={(e) => {
                          const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                          setCustodianValue(val ? String(val) : '');
                        }}
                        options={custodianValueOptions}
                        disabled={!custodianType}
                        placeholder={custodianType ? 'Select Custodian' : 'Select Type First'}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

          {/* Asset Attributes */}
          {!isSingleAuditEventMode &&
            (activeFilters.has('category') ||
              activeFilters.has('subCategory') ||
              activeFilters.has('status') ||
              activeFilters.has('condition') ||
              activeFilters.has('brand') ||
              activeFilters.has('asset')) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeFilters.has('category') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Asset Category
                    </label>
                    <SearchableSelect
                      name="assetReportCategoryId"
                      value={categoryId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setCategoryId(val ? String(val) : '');
                        setSubCategoryId('');
                      }}
                      options={[
                        { value: '', label: 'All Categories' },
                        ...categories.map((c) => ({
                          value: String(c.id),
                          label: c.name || c.categoryName || c.nameEnglish || `Category #${c.id}`,
                        })),
                      ]}
                      placeholder="All Categories"
                    />
                  </div>
                )}

                {activeFilters.has('subCategory') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Sub-Category
                    </label>
                    <SearchableSelect
                      name="assetReportSubCategoryId"
                      value={subCategoryId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setSubCategoryId(val ? String(val) : '');
                      }}
                      options={[
                        {
                          value: '',
                          label: categoryId ? 'All Sub-Categories' : 'Select Category First',
                        },
                        ...subCategories.map((sc) => ({
                          value: String(sc.id),
                          label: sc.name || sc.subCategoryName || sc.nameEnglish || `Sub-Cat #${sc.id}`,
                        })),
                      ]}
                      disabled={!categoryId}
                      placeholder="All Sub-Categories"
                    />
                  </div>
                )}

                {activeFilters.has('status') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Asset Status
                    </label>
                    <SearchableSelect
                      name="assetReportStatusId"
                      value={statusId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setStatusId(val ? String(val) : '');
                      }}
                      options={[
                        { value: '', label: 'All Status' },
                        ...statuses.map((s) => ({
                          value: String(s.id),
                          label: s.name || s.statusName || `Status #${s.id}`,
                        })),
                      ]}
                      placeholder="All Status"
                    />
                  </div>
                )}

                {activeFilters.has('condition') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Asset Condition
                    </label>
                    <SearchableSelect
                      name="assetReportConditionId"
                      value={conditionId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setConditionId(val ? String(val) : '');
                      }}
                      options={[
                        { value: '', label: 'All Conditions' },
                        ...conditions.map((c) => ({
                          value: String(c.id),
                          label: c.name || c.conditionName || `Condition #${c.id}`,
                        })),
                      ]}
                      placeholder="All Conditions"
                    />
                  </div>
                )}

                {activeFilters.has('brand') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Brand
                    </label>
                    <SearchableSelect
                      name="assetReportBrandId"
                      value={brandId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        setBrandId(val ? String(val) : '');
                      }}
                      options={[
                        { value: '', label: 'All Brands' },
                        ...brands.map((b) => ({
                          value: String(b.id),
                          label: b.brandName || b.name || `Brand #${b.id}`,
                        })),
                      ]}
                      placeholder="All Brands"
                    />
                  </div>
                )}

                {activeFilters.has('asset') && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-500 mb-1">
                      Specific Asset
                    </label>
                    <SearchableSelect
                      name="assetReportAssetId"
                      value={assetId}
                      onChange={(e) => {
                        const val = e?.target ? e.target.value : e?.value ?? e ?? '';
                        const strVal = val ? String(val) : '';
                        setAssetId(strVal);
                        if (strVal) {
                          const found = assets.find((a) => String(a.id) === strVal);
                          if (found) {
                            setSelectedAssetOption({
                              value: strVal,
                              label: getAssetLabel(found),
                            });
                          }
                        } else {
                          setSelectedAssetOption(null);
                        }
                      }}
                      options={(() => {
                        const mapped = assets.map((a) => ({
                          value: String(a.id),
                          label: getAssetLabel(a),
                        }));
                        if (
                          selectedAssetOption &&
                          !mapped.some((opt) => opt.value === selectedAssetOption.value)
                        ) {
                          mapped.unshift(selectedAssetOption);
                        }
                        return [{ value: '', label: 'All Assets' }, ...mapped];
                      })()}
                      loading={loadingAssets}
                      loadingMore={loadingMoreAssets}
                      hasMore={assetHasMore}
                      onSearch={(term) => setAssetSearch(term || '')}
                      onLoadMore={() => {
                        if (!loadingAssets && !loadingMoreAssets && assetHasMore) {
                          fetchPaginatedAssets(assetPage + 1, debouncedAssetSearch, true);
                        }
                      }}
                      placeholder="All Assets"
                    />
                  </div>
                )}
              </div>
            )}

          {/* Date Range */}
          {!isSingleAuditEventMode && activeFilters.has('dateRange') && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#344054]">
                  {activeMeta?.dateLabel ? `${activeMeta.dateLabel} Range` : 'Date Range'}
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
              {activeMeta?.dateHint && (
                <p className="text-[11px] text-[#667085] mb-2">{activeMeta.dateHint}</p>
              )}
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
                Export {format}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AssetExportReportModal;
