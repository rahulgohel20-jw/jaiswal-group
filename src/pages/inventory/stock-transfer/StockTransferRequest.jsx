import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Trash2,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Pencil,
  Save,
} from 'lucide-react';
import { notify } from '@/utils/toast';
import { Card, CardTable, CardFooter } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload, readBrandId, readBrandName } from '@/components/common/BrandDropdown';
import RawMaterialSearchPicker from '@/components/common/RawMaterialSearchPicker';
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router';
import {
  getAllRawMaterialItems,
  saveTransfer,
  updateDraftTransfer,
  updateTransfer,
  getTransferById,
  receiveTransfer,
  rejectTransfer,
  approveTransfer,
  dispatchTransfer,
  getCurrentStockListGet,
  getCurrentStockBrandWise,
  getCompanyById,
  resolveTransferDiscrepancy,
  normalizeStockTransferItemType,
  normalizeStockTransferReferenceType,
} from '@/services/apiServices';
import { getUserIdFromToken, getOrgIdFromToken } from '@/utils/auth';
import { OrgTypes } from '@/constants/orgTypes';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import FifoBatchVisualizerModal from './FifoBatchVisualizerModal';
import { formatRemarks } from '@/utils/textUtils';
import { extractCurrentStockResponse, normalizeCurrentStockRow } from '@/utils/currentStockUtils';

const extractArray = (res) => {
  if (!res) return [];
  const raw = res?.data?.data ?? res?.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.content)) return raw.content;
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const formatStatusLabel = (status) => {
  if (!status) return 'Draft';
  const s = String(status).toUpperCase().replace(/[\s_-]/g, '');
  if (s === 'DRAFT') return 'Draft';
  if (s === 'APPROVED') return 'Approved';
  if (s === 'INTRANSIT') return 'In Transit';
  if (s === 'REJECTED') return 'Rejected';
  if (s === 'CLOSED' || s === 'RECEIVED' || s === 'RECIEVED') return 'Closed';
  if (s === 'PENDING') return 'Draft';
  if (s === 'PENDINGDISCREPANCYAPPROVAL') return 'Pending Discrepancy Approval';
  if (s === 'DISCREPANCYPENDING') return 'Discrepancy Pending';
  if (s === 'DISCREPANCYRESOLVED') return 'Discrepancy Resolved';
  return status;
};

const normalizeCompany = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || `Company #${item.id}`,
  code: item.companyCode || item.code || '',
  status: item.isActive !== false ? 'active' : 'inactive',
  originalData: item,
});

const normalizeUnit = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || '',
  code: item.companyCode || item.code || '',
  location: item.cityName || '',
  email: item.email || '',
  mobile: item.mobilenumber || '',
  parentId:
    item.parentId ??
    item.parentOrganizationId ??
    item.parentCompanyId ??
    item.companyId ??
    item.parent?.id ??
    item.organization?.id ??
    null,
  status: item.isActive !== false ? 'active' : 'inactive',
  originalData: item,
});

const extractStockInfo = (item) => {
  const stockObj = item?.currentStock;
  let currentStock = 0;
  let unitName =
    item?.currentStock?.unitName ||
    item?.currentStock?.unitSymbol ||
    item?.unit?.nameEnglish ||
    item?.unit?.unitName ||
    item?.unitName ||
    item?.unitSymbol ||
    item?.unitOfMeasurement?.nameEnglish ||
    item?.measureUnit?.nameEnglish ||
    (typeof item?.unit === 'string' && item.unit !== 'Units' ? item.unit : '') ||
    'Units';
  let unitId =
    item?.currentStock?.unitId ??
    item?.unitId ??
    item?.unit?.id ??
    item?.measureUnitId ??
    item?.unitOfMeasurementId ??
    0;

  if (typeof stockObj === 'object' && stockObj !== null) {
    currentStock = Number(stockObj.currentStock ?? 0);
  } else if (typeof stockObj === 'number') {
    currentStock = stockObj;
  } else if (item?.availableStock != null) {
    currentStock = Number(item.availableStock);
  } else if (item?.actualStock != null) {
    currentStock = Number(item.actualStock);
  } else {
    currentStock = 0;
  }

  return { currentStock, unitName, unitId };
};

const normalizeSubUnit = (item) => ({
  id: item.id,
  name: item.subOutletName || item.name || `Sub-Outlet #${item.id}`,
  code: item.subOutletCode || item.companyCode || item.code || '',
  organizationId: item.organizationId ?? item.outletId ?? item.outlet?.id ?? item.parentOrganizationId,
  status: item.status || (item.isActive !== false ? 'active' : 'inactive'),
  originalData: item,
});

let rowIdCounter = 1;

// Brand of a transfer line for dispatch: prefer the saved transfer item's brand, else the manifest row's.
const pickTransferItemBrandId = (serverItem, manifestItem) =>
  serverItem && (Object.prototype.hasOwnProperty.call(serverItem, 'brandId') || serverItem.brand)
    ? readBrandId(serverItem)
    : toBrandIdPayload(manifestItem?.brandId);

// ---- Per-line, brand-aware available stock ----
// Key identifying the stock a line shows: source scope + item + brand (null = Without Brand).
const lineStockKey = (orgId, subOutletId, itemId, brandId) =>
  `${Number(orgId) || 0}|${Number(subOutletId) || 0}|${Number(itemId) || 0}|${brandId === null ? 'none' : Number(brandId) || 0}`;

const stockListFromResponse = (res) => {
  const data = res?.data?.data ?? res?.data ?? [];
  if (Array.isArray(data)) return data;
  for (const key of ['content', 'list', 'items', 'Current Stock Details']) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return [];
};

const stockQtyOf = (s) => {
  if (typeof s?.currentStock === 'object' && s.currentStock !== null) return Number(s.currentStock.currentStock ?? 0);
  if (s?.currentStock != null) return Number(s.currentStock);
  if (s?.availableStock != null) return Number(s.availableStock);
  if (s?.stock != null) return Number(s.stock);
  if (s?.quantity != null) return Number(s.quantity);
  return 0;
};

const brandStockInFlight = new Map();

/**
 * Available stock of one item for one brand in the source scope.
 * brandId number → /current-stock/list?brandId=N; null (Without Brand) → /current-stock/brand-wise?brandId=0.
 * Concurrent requests for the same item+brand+scope are deduped.
 */
const fetchItemBrandStock = ({ itemId, brandId, organizationId, subOutletId, itemType = 'RAW_MATERIAL' }) => {
  const key = `${itemType}|${lineStockKey(organizationId, subOutletId, itemId, brandId)}`;
  if (brandStockInFlight.has(key)) return brandStockInFlight.get(key);
  const withoutBrand = brandId === null;
  const params = {
    itemIds: [Number(itemId)],
    itemType,
    organizationId: Number(organizationId),
    ...(subOutletId ? { subOutletId: Number(subOutletId) } : {}),
    brandId: withoutBrand ? 0 : Number(brandId),
  };
  const request = (withoutBrand ? getCurrentStockBrandWise({ ...params, itemId: Number(itemId) }) : getCurrentStockListGet(params))
    .then((res) => {
      let rows = stockListFromResponse(res).filter(
        (s) => Number(s.itemId || s.rawMaterialId || s.rawMaterial?.id || s.id) === Number(itemId)
      );
      // The server filters by brand; if it still returns rows for several brands, keep the requested one.
      if (new Set(rows.map(readBrandId)).size > 1) {
        const target = withoutBrand ? null : Number(brandId);
        rows = rows.filter((s) => readBrandId(s) === target);
      }
      return { stock: rows.reduce((sum, s) => sum + stockQtyOf(s), 0), row: rows[0] || null };
    })
    .finally(() => brandStockInFlight.delete(key));
  brandStockInFlight.set(key, request);
  return request;
};

const getCurrentDate = () => new Date().toISOString().split('T')[0];

const BufferedTextInput = ({
  value = '',
  onChange,
  onBlur,
  formatOnBlur,
  placeholder,
  className,
  autoFocus = false,
  disabled = false,
  title,
}) => {
  const [localVal, setLocalVal] = useState(value || '');
  const isFocusedRef = React.useRef(false);
  const inputRef = React.useRef(null);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalVal(value || '');
    }
  }, [value]);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  const commit = (raw) => {
    const rawString = String(raw != null ? raw : '');
    const formatted = typeof formatOnBlur === 'function' ? formatOnBlur(rawString) : rawString;
    setLocalVal(formatted);
    onChange?.(formatted);
    onBlur?.(formatted);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={localVal}
      disabled={disabled}
      title={title}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onBlur={(e) => {
        isFocusedRef.current = false;
        commit(e.target.value);
      }}
      onChange={(e) => {
        setLocalVal(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.target.blur();
        }
      }}
      placeholder={placeholder}
      className={className}
    />
  );
};

const BufferedNumberInput = ({
  value = '',
  onChange,
  min,
  max,
  step = 'any',
  placeholder,
  className,
  autoFocus = false,
}) => {
  const [localVal, setLocalVal] = useState(value !== undefined && value !== null ? value : '');
  const isFocusedRef = React.useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setLocalVal(value !== undefined && value !== null ? value : '');
    }
  }, [value]);

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={localVal}
      autoFocus={autoFocus}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onBlur={(e) => {
        isFocusedRef.current = false;
        onChange?.(e.target.value);
      }}
      onChange={(e) => {
        setLocalVal(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.target.blur();
        }
      }}
      placeholder={placeholder}
      className={className}
    />
  );
};

const StockTransferRequest = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Mode and transfer ID detection
  const transferIdParam = searchParams.get('id') || location.state?.id || location.state?.transferId;
  const modeParam = (searchParams.get('mode') || location.state?.mode || '').toLowerCase();
  const isReceiveMode =
    modeParam === 'receive' ||
    location.pathname.includes('receive');
  const isDispatchMode = modeParam === 'dispatch';
  const isDiscrepancyApprovalMode =
    modeParam === 'discrepancy_approval' ||
    modeParam === 'discrepency_approval' ||
    modeParam === 'discrepancy' ||
    modeParam === 'discrepency' ||
    location.pathname.includes('discrepancy') ||
    location.pathname.includes('discrepency');
  const isViewMode = modeParam === 'view' || modeParam === 'viewonly' || location.pathname.includes('detail');
  const isViewOnly = isViewMode;
  const isEditMode = modeParam === 'edit' || (Boolean(transferIdParam) && !isDispatchMode && !isReceiveMode && !isDiscrepancyApprovalMode && !isViewMode);
  const initialPrefillItemType = normalizeStockTransferItemType(location.state?.itemType);

  // Permissions hooks
  const transferPermissions = usePagePermissions([
    'Stock Transfer Request',
    'Stock Transfer',
    'STR',
  ]);
  const receivePermissions = usePagePermissions([
    'STR Received',
    'Stock Transfer Request Received',
    'Stock Transfer Receive',
    'STR Receive',
  ]);
  const approvalPermissions = usePagePermissions([
    'STR Approval',
    'Stock Transfer Approval',
    'Stock Transfer Request Approval',
    'STR Discrepancy Approval',
    'Discrepancy Approval',
  ]);

  const isAllowed = useMemo(() => {
    if (isDiscrepancyApprovalMode) {
      return (
        approvalPermissions.canView ||
        approvalPermissions.canEdit ||
        approvalPermissions.canAdd ||
        transferPermissions.canView ||
        transferPermissions.canEdit ||
        transferPermissions.canAdd
      );
    }
    if (isReceiveMode) {
      return (
        receivePermissions.canView ||
        receivePermissions.canEdit ||
        receivePermissions.canAdd ||
        transferPermissions.canView ||
        transferPermissions.canEdit ||
        transferPermissions.canAdd
      );
    }
    if (isDispatchMode) {
      return (
        approvalPermissions.canView ||
        approvalPermissions.canEdit ||
        approvalPermissions.canAdd ||
        transferPermissions.canView ||
        transferPermissions.canEdit ||
        transferPermissions.canAdd
      );
    }
    if (isEditMode) {
      return (
        approvalPermissions.canView ||
        approvalPermissions.canEdit ||
        approvalPermissions.canAdd ||
        transferPermissions.canEdit ||
        transferPermissions.canAdd ||
        transferPermissions.canView ||
        receivePermissions.canEdit
      );
    }
    // Create mode
    return (
      transferPermissions.canAdd ||
      transferPermissions.canEdit ||
      transferPermissions.canView ||
      approvalPermissions.canAdd ||
      approvalPermissions.canEdit
    );
  }, [isDiscrepancyApprovalMode, isReceiveMode, isEditMode, isDispatchMode, receivePermissions, transferPermissions, approvalPermissions]);

  const {
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    companies: scopeCompanies,
    units: scopeUnits,
    subOutlets: scopeSubOutlets,
    effectiveOutletId,
    loading: scopeLoading,
    getSubOutlets,
    getSubLocations,
    getChildren,
  } = useOrgScope();

  // Form State (Header common fields)
  const [transferId, setTransferId] = useState(transferIdParam ? Number(transferIdParam) : 0);
  const [fromOutlet, setFromOutlet] = useState('');
  const [fromSubOutlet, setFromSubOutlet] = useState('');
  const [fromSubLocation, setFromSubLocation] = useState('');
  const [fromSubLocations, setFromSubLocations] = useState([]);
  const [fromSubLocationsLoading, setFromSubLocationsLoading] = useState(false);
  const [fromSubLocationName, setFromSubLocationName] = useState('');

  const [toOutlet, setToOutlet] = useState('');
  const [toSubOutlet, setToSubOutlet] = useState('');
  const [toSubLocation, setToSubLocation] = useState('');
  const [toSubLocations, setToSubLocations] = useState([]);
  const [toSubLocationsLoading, setToSubLocationsLoading] = useState(false);
  const [toSubLocationName, setToSubLocationName] = useState('');

  const actualFromOutlet = fromOutlet || (isOutletUser ? String(effectiveOutletId) : '');
  const isSameUnit = Boolean(
    actualFromOutlet &&
    toOutlet &&
    String(actualFromOutlet) === String(toOutlet)
  );
  const hasIntraSubUnit = Boolean(fromSubOutlet || toSubOutlet || fromSubLocation || toSubLocation);
  const isFromSubUnitRequired = isSameUnit && !toSubOutlet && !(fromSubLocation && toSubLocation && String(fromSubLocation) !== String(toSubLocation));
  const isToSubUnitRequired = isSameUnit && !fromSubOutlet && !(fromSubLocation && toSubLocation && String(fromSubLocation) !== String(toSubLocation));
  const isDirectDispatch = isSameUnit && hasIntraSubUnit;

  const [status, setStatus] = useState('Draft');
  const [referenceType, setReferenceType] = useState('GENERAL');
  const [transferMeta, setTransferMeta] = useState({
    itemType: '',
    originatingMealTypeName: '',
    originatingShiftsSummary: '',
    sourceShiftClosingId: null,
  });
  const [transferDate, setTransferDate] = useState(getCurrentDate());
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverContact, setDriverContact] = useState('');
  const [remarks, setRemarks] = useState('');

  // Batch selection is allowed until dispatch (Draft, Edit, and STR Approval / Dispatch before In-Transit)
  const canSelectBatches = useMemo(() => {
    if (isViewOnly || isReceiveMode || isDiscrepancyApprovalMode) return false;
    const normalizedStatus = String(status || '').toUpperCase().replace(/[\s_-]/g, '');
    const isPastDispatch =
      normalizedStatus === 'INTRANSIT' ||
      normalizedStatus === 'RECEIVED' ||
      normalizedStatus === 'RECIEVED' ||
      normalizedStatus === 'CLOSED' ||
      normalizedStatus === 'PENDINGDISCREPANCYAPPROVAL' ||
      normalizedStatus === 'DISCREPANCYPENDING' ||
      normalizedStatus === 'DISCREPANCYRESOLVED' ||
      normalizedStatus === 'REJECTED';
    return !isPastDispatch;
  }, [isViewOnly, isReceiveMode, isDiscrepancyApprovalMode, status]);

  // Table Items State
  const [manifestItems, setManifestItems] = useState([]);
  const isFinishedFoodTransfer = useMemo(
    () =>
      initialPrefillItemType === 'FINISHED_FOOD' ||
      (manifestItems.length > 0 &&
        manifestItems.every((m) => normalizeStockTransferItemType(m.itemType) === 'FINISHED_FOOD')),
    [initialPrefillItemType, manifestItems]
  );
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [openRemarkRowIds, setOpenRemarkRowIds] = useState({});

  const toggleRemarkInput = useCallback((id) => {
    if (id === undefined || id === null) return;
    const key = String(id);
    setOpenRemarkRowIds((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }, []);

  // Auxiliary data
  const [companies, setCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState('');
  const [units, setUnits] = useState([]);
  const [subUnits, setSubUnits] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [subUnitsLoading, setSubUnitsLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemSelectValue, setItemSelectValue] = useState('');

  // Confirmation modal state for changing source organization / company when manifest has items
  const [pendingOrgChange, setPendingOrgChange] = useState(null);

  // Submission / Loading states
  const [loadingInitialData, setLoadingInitialData] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Track previous sub-outlet selections so prefilled sub-locations without a sub-unit aren't cleared on mount
  const prevFromSubOutletRef = useRef(fromSubOutlet);
  const prevToSubOutletRef = useRef(toSubOutlet);

  // Fetch From Sub Locations when fromSubOutlet changes
  useEffect(() => {
    const prev = prevFromSubOutletRef.current;
    prevFromSubOutletRef.current = fromSubOutlet;
    if (!fromSubOutlet) {
      setFromSubLocations([]);
      if (prev) setFromSubLocation('');
      return;
    }
    const list = getSubLocations(fromSubOutlet) || [];
    setFromSubLocations(list);
  }, [fromSubOutlet, getSubLocations]);

  // Fetch To Sub Locations when toSubOutlet changes
  useEffect(() => {
    const prev = prevToSubOutletRef.current;
    prevToSubOutletRef.current = toSubOutlet;
    if (!toSubOutlet) {
      setToSubLocations([]);
      if (prev) setToSubLocation('');
      return;
    }
    const list = getSubLocations(toSubOutlet) || [];
    setToSubLocations(list);
  }, [toSubOutlet, getSubLocations]);

  // FIFO Visualizer & Batch Selection Modal State
  const [visualizerModalOpen, setVisualizerModalOpen] = useState(false);
  const [selectedVisualizerItem, setSelectedVisualizerItem] = useState(null);

  // Reject Confirmation Modal State
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  // Sync Companies from scope
  useEffect(() => {
    if (scopeCompanies && scopeCompanies.length > 0) {
      setCompanies(scopeCompanies.map(normalizeCompany));
    }
  }, [scopeCompanies]);

  // Sync SubUnits from scope
  useEffect(() => {
    if (scopeSubOutlets && scopeSubOutlets.length > 0) {
      setSubUnits(scopeSubOutlets.map(normalizeSubUnit));
    }
  }, [scopeSubOutlets]);

  // For Group user: load outlets dynamically when selectedCompany changes; for others, sync scopeUnits
  useEffect(() => {
    if (isGroupUser) {
      if (!selectedCompany) {
        setUnits([]);
        return;
      }
      const children = getChildren(selectedCompany) || [];
      const outletList = [];
      for (const child of Array.isArray(children) ? children : []) {
        const type = (child?.orgType || child?.organizationType || '').toUpperCase().replace(/[\s_-]/g, '_');
        if (type === OrgTypes.OUTLET || type === 'OUTLET') {
          outletList.push(normalizeUnit(child));
        }
      }
      setUnits(outletList);
    } else if (scopeUnits && scopeUnits.length > 0) {
      setUnits(scopeUnits.map(normalizeUnit));
    }
  }, [isGroupUser, selectedCompany, scopeUnits, getChildren]);

  // 2. Fetch Transferable Items (RAW_MATERIAL or FINISHED_FOOD) with organization and sub-outlet scope
  const fetchAllItems = useCallback(async (orgId, subId, overrideItemType) => {
    const targetOrg = orgId !== undefined ? orgId : (fromOutlet || (isOutletUser ? effectiveOutletId : ''));
    const targetSub = subId !== undefined ? subId : (fromSubOutlet || '');
    const activeItemType =
      normalizeStockTransferItemType(overrideItemType) ||
      (isFinishedFoodTransfer ? 'FINISHED_FOOD' : 'RAW_MATERIAL');

    // If no outlet is selected or available, do not fetch items
    if (!targetOrg) {
      setItems([]);
      return [];
    }

    setItemsLoading(true);
    try {
      if (activeItemType === 'FINISHED_FOOD') {
        const params = {
          itemType: 'FINISHED_FOOD',
          organizationId: Number(targetOrg),
          pageNo: 1,
          pageSize: 200,
        };
        if (targetSub) params.subOutletId = Number(targetSub);

        const stockRes = await getCurrentStockListGet(params);
        const { list } = extractCurrentStockResponse(stockRes);
        const groupedMap = new Map();
        list.forEach((raw, idx) => {
          const row = normalizeCurrentStockRow(raw, idx, 'FINISHED_FOOD');
          if (row.itemId <= 0 || Number(row.currentStock || 0) <= 0) return;
          const existing = groupedMap.get(row.itemId);
          if (existing) {
            existing.currentStock += Number(row.currentStock || 0);
          } else {
            groupedMap.set(row.itemId, {
              id: row.itemId,
              itemType: 'FINISHED_FOOD',
              itemName: row.itemName,
              nameEnglish: row.itemName,
              itemCode: row.itemCode || '',
              code: row.itemCode || '',
              category: row.categoryName || '',
              unit: row.uomSymbol || 'kg',
              unitId: row.unitId || 0,
              currentStock: Number(row.currentStock || 0),
              price: row.unitRate || 0,
              originalData: raw,
            });
          }
        });

        const mappedFinished = Array.from(groupedMap.values());
        setItems(mappedFinished);
        return mappedFinished;
      }

      const res = await getAllRawMaterialItems(0, 0, true, '', '', '', targetOrg, targetSub);
      const responseData = res?.data?.data || res?.data || {};
      let rawItems = responseData['Raw Material Details'] || (Array.isArray(responseData) ? responseData : []);

      if (targetOrg && rawItems.length > 0) {
        try {
          const params = {
            itemIds: rawItems.map((r) => r.id),
            itemType: 'RAW_MATERIAL',
            organizationId: Number(targetOrg),
          };
          if (targetSub) {
            params.subOutletId = Number(targetSub);
          }
          const stockRes = await getCurrentStockListGet(params);
          const stockData = stockRes?.data?.data ?? stockRes?.data ?? [];
          const stockList = Array.isArray(stockData)
            ? stockData
            : Array.isArray(stockData?.content)
              ? stockData.content
              : Array.isArray(stockData?.list)
                ? stockData.list
                : [];
          if (stockList.length > 0) {
            rawItems = rawItems.map((item) => {
              const matched = stockList.find((s) => Number(s.itemId || s.id) === Number(item.id));
              if (matched) {
                return {
                  ...item,
                  currentStock: matched,
                };
              }
              return item;
            });
          }
        } catch (stockErr) {
          console.error('Failed to fetch stock list in fetchAllItems:', stockErr);
        }
      }

      const mappedItems = rawItems.map((item) => {
        const { currentStock, unitName, unitId } = extractStockInfo(item);
        return {
          id: item.id,
          itemType: 'RAW_MATERIAL',
          itemName: item.nameEnglish || item.name || '',
          nameEnglish: item.nameEnglish || item.name || '',
          itemCode: item.itemCode || item.code || item.sku || '',
          code: item.itemCode || item.code || item.sku || '',
          category: item.rawMaterialCat?.nameEnglish || item.rawMaterialCategoryName || '',
          unit: unitName,
          unitId: unitId,
          currentStock: currentStock,
          price: item.supplierRate ?? item.unitRate ?? item.price ?? 0,
          originalData: item,
        };
      });

      setItems(mappedItems);
      return mappedItems;
    } catch (err) {
      console.error('Failed to load transferable items:', err);
      setItems([]);
      return [];
    } finally {
      setItemsLoading(false);
    }
  }, [fromOutlet, fromSubOutlet, isOutletUser, effectiveOutletId, isFinishedFoodTransfer]);

  // Helper to handle change of Source Outlet / Sub-Outlet and sync stock
  const handleSourceOrgChange = async (targetOrgId, targetSubOutletId) => {
    if (!targetOrgId) {
      setItems([]);
      return;
    }
    // 1. Fetch all items with the new organizationId & subOutletId
    const updatedItems = await fetchAllItems(targetOrgId, targetSubOutletId);

    // 2. If manifest has selected items, fetch current stock list grouped by itemType
    if (manifestItems.length > 0 && targetOrgId) {
      const groupedByType = manifestItems.reduce((acc, item) => {
        if (!item.itemId) return acc;
        const typeKey = normalizeStockTransferItemType(item.itemType) || 'RAW_MATERIAL';
        if (!acc[typeKey]) acc[typeKey] = [];
        acc[typeKey].push(item.itemId);
        return acc;
      }, {});

      if (Object.keys(groupedByType).length > 0) {
        try {
          const stockMapByType = new Map();
          await Promise.all(
            Object.entries(groupedByType).map(async ([typeKey, itemIds]) => {
              const params = {
                itemIds,
                itemType: typeKey,
                organizationId: Number(targetOrgId),
              };
              if (targetSubOutletId) {
                params.subOutletId = Number(targetSubOutletId);
              }
              const stockRes = await getCurrentStockListGet(params);
              const { list: stockList } = extractCurrentStockResponse(stockRes);
              stockList.forEach((s) => {
                const sId = Number(
                  typeKey === 'FINISHED_FOOD'
                    ? (s.kitchenMenuItemId ?? s.itemId ?? s.menuItemId ?? s.id)
                    : (s.itemId ?? s.rawMaterialId ?? s.id)
                );
                if (!sId) return;
                const mapKey = `${typeKey}|${sId}`;
                const prevEntry = stockMapByType.get(mapKey);
                const qty = stockQtyOf(s);
                if (prevEntry) {
                  prevEntry.totalStock += qty;
                } else {
                  stockMapByType.set(mapKey, { row: s, totalStock: qty });
                }
              });
            })
          );

          // Update manifestItems with new stock values and clear outdated batch selections
          setManifestItems((prev) =>
            prev.map((row) => {
              const rowType = normalizeStockTransferItemType(row.itemType) || 'RAW_MATERIAL';
              const stockEntry = stockMapByType.get(`${rowType}|${Number(row.itemId)}`);
              if (stockEntry) {
                const matchedStock = stockEntry.row;
                return {
                  ...row,
                  // Lines with a brand get their stock from the brand-aware per-line fetch.
                  currentStock: row.brandId !== undefined && rowType !== 'FINISHED_FOOD' ? row.currentStock : Number(stockEntry.totalStock ?? 0),
                  unit: row.unit && row.unit !== 'Units' ? row.unit : (matchedStock.unitName || matchedStock.unitSymbol || row.unit),
                  unitId: row.unitId || matchedStock.unitId,
                  selectedBatches: [],
                  batchNumber: '',
                  expiryDate: '',
                };
              }
              const matchedRaw = updatedItems.find(
                (rm) => Number(rm.id) === Number(row.itemId) && (rm.itemType || 'RAW_MATERIAL') === rowType
              );
              if (matchedRaw) {
                return {
                  ...row,
                  currentStock: row.brandId !== undefined && rowType !== 'FINISHED_FOOD' ? row.currentStock : matchedRaw.currentStock ?? 0,
                  unit: row.unit && row.unit !== 'Units' ? row.unit : matchedRaw.unit,
                  unitId: row.unitId || matchedRaw.unitId,
                  selectedBatches: [],
                  batchNumber: '',
                  expiryDate: '',
                };
              }
              return {
                ...row,
                selectedBatches: [],
                batchNumber: '',
                expiryDate: '',
              };
            })
          );
        } catch (stockErr) {
          console.error('Failed to fetch current stock list:', stockErr);
          if (updatedItems.length > 0) {
            setManifestItems((prev) =>
              prev.map((row) => {
                const rowType = normalizeStockTransferItemType(row.itemType) || 'RAW_MATERIAL';
                const matchedRaw = updatedItems.find(
                  (rm) => Number(rm.id) === Number(row.itemId) && (rm.itemType || 'RAW_MATERIAL') === rowType
                );
                return matchedRaw
                  ? {
                    ...row,
                    currentStock: row.brandId !== undefined && rowType !== 'FINISHED_FOOD' ? row.currentStock : matchedRaw.currentStock ?? 0,
                    selectedBatches: [],
                    batchNumber: '',
                    expiryDate: '',
                  }
                  : {
                    ...row,
                    selectedBatches: [],
                    batchNumber: '',
                    expiryDate: '',
                  };
              })
            );
          }
        }
      }
    }
  };

  const handleCompanyChange = (newCompany) => {
    if (String(newCompany) === String(selectedCompany)) return;
    const compObj = companies.find((c) => String(c.id) === String(newCompany));
    const targetName = compObj?.name || (newCompany ? 'selected company' : 'all companies');

    if (manifestItems.length > 0) {
      setPendingOrgChange({
        type: 'company',
        targetCompanyId: newCompany,
        targetName,
      });
    } else {
      setSelectedCompany(newCompany);
      setFromOutlet('');
      setFromSubOutlet('');
      setToOutlet('');
      setToSubOutlet('');
      setItems([]);
    }
  };

  const handleFromOutletChange = (newFrom) => {
    if (String(newFrom) === String(fromOutlet)) return;
    const unitObj = effectiveUnits.find((u) => String(u.id) === String(newFrom));
    const targetName = unitObj?.name || 'selected outlet';

    if (manifestItems.length > 0) {
      setPendingOrgChange({
        type: 'outlet',
        targetOrgId: newFrom,
        targetSubOutletId: '',
        targetName,
      });
    } else {
      setFromOutlet(newFrom);
      setFromSubOutlet('');
      setFromSubLocation('');
      setFromSubLocationName('');
      if (newFrom) {
        handleSourceOrgChange(newFrom, '');
      } else {
        setItems([]);
      }
    }
  };

  const handleFromSubOutletChange = (newSub) => {
    if (String(newSub) === String(fromSubOutlet)) return;
    const subObj = subUnits.find((s) => String(s.id) === String(newSub));
    const parentOrg = fromOutlet || (isOutletUser ? effectiveOutletId : '');
    const targetName = subObj?.name || (newSub ? 'selected sub-outlet' : 'main store');

    if (manifestItems.length > 0) {
      setPendingOrgChange({
        type: 'subOutlet',
        targetOrgId: parentOrg,
        targetSubOutletId: newSub,
        targetName,
      });
    } else {
      setFromSubOutlet(newSub);
      setFromSubLocation('');
      setFromSubLocationName('');
      if (parentOrg) {
        handleSourceOrgChange(parentOrg, newSub);
      }
    }
  };

  const handleConfirmOrgChange = async () => {
    if (!pendingOrgChange) return;
    const { type, targetOrgId, targetSubOutletId, targetCompanyId } = pendingOrgChange;
    if (type === 'company') {
      setSelectedCompany(targetCompanyId);
      setFromOutlet('');
      setFromSubOutlet('');
      setFromSubLocation('');
      setFromSubLocationName('');
      setToOutlet('');
      setToSubOutlet('');
      setToSubLocation('');
      setToSubLocationName('');
      setManifestItems([]);
      setItems([]);
    } else if (type === 'outlet') {
      setFromOutlet(targetOrgId);
      setFromSubOutlet('');
      setFromSubLocation('');
      setFromSubLocationName('');
    } else if (type === 'subOutlet') {
      setFromSubOutlet(targetSubOutletId);
      setFromSubLocation('');
      setFromSubLocationName('');
    }
    setPendingOrgChange(null);
    if (type !== 'company') {
      if (targetOrgId) {
        await handleSourceOrgChange(targetOrgId, targetSubOutletId);
      } else {
        setItems([]);
      }
    }
  };

  const handleCancelOrgChange = () => {
    setPendingOrgChange(null);
  };

  // Prefill Create Mode from navigation state (e.g., redirected from Leftover Food Transfer)
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (transferIdParam || scopeLoading || prefillAppliedRef.current) return;
    const state = location.state;
    const hasPrefillItems = Array.isArray(state?.items) && state.items.length > 0;
    if (!state?.prefill && !hasPrefillItems) return;

    prefillAppliedRef.current = true;
    const fromOrg = String(
      state.fromOrganizationId ||
      state.fromOutletId ||
      (isOutletUser && effectiveOutletId ? effectiveOutletId : '') ||
      ''
    );
    const fromSub = String(state.fromSubOutletId || '');
    const fromSubLoc = String(state.fromSubLocationId || '');
    const prefillType = normalizeStockTransferItemType(state.itemType) || 'RAW_MATERIAL';

    if (isGroupUser) {
      if (state.companyId) {
        setSelectedCompany(String(state.companyId));
      } else if (fromOrg) {
        const matched = units.find((u) => String(u.id) === String(fromOrg));
        if (matched?.parentId) {
          setSelectedCompany(String(matched.parentId));
        } else {
          getCompanyById(fromOrg)
            .then((orgRes) => {
              const orgData = orgRes?.data?.data ?? orgRes?.data ?? orgRes;
              const parentId =
                orgData?.parentId ??
                orgData?.parentOrganizationId ??
                orgData?.parentCompanyId ??
                orgData?.companyId;
              if (parentId) setSelectedCompany(String(parentId));
            })
            .catch(() => {});
        }
      }
    }

    if (fromOrg) {
      setFromOutlet(fromOrg);
      fetchAllItems(fromOrg, fromSub, prefillType);
    }
    if (fromSub) setFromSubOutlet(fromSub);
    if (fromSubLoc) setFromSubLocation(fromSubLoc);
    if (state.fromSubLocationName) setFromSubLocationName(state.fromSubLocationName);

    if (hasPrefillItems) {
      setManifestItems(
        state.items.map((item, idx) => {
          const itemTypeVal = normalizeStockTransferItemType(item.itemType || prefillType) || 'RAW_MATERIAL';
          const reqQty = Number(item.requestedQuantity ?? item.transferQty ?? item.orderQty ?? 0);
          return {
            rowId: rowIdCounter++,
            id: 0,
            itemId: Number(item.itemId || item.id),
            itemType: itemTypeVal,
            itemName: item.itemName || `Item #${idx + 1}`,
            unit: item.unit || 'kg',
            unitId: Number(item.unitId || 0),
            orderQty: reqQty > 0 ? reqQty : '',
            transferQty: reqQty > 0 ? reqQty : '',
            acceptedQty: '',
            rejectedQty: 0,
            currentStock: Number(item.currentStock ?? 0),
            batchNumber: item.batchNumber || '',
            expiryDate: item.expiryDate || '',
            remarks: item.remarks || '',
            selectedBatches: Array.isArray(item.selectedBatches) ? item.selectedBatches : [],
            brandId: itemTypeVal === 'FINISHED_FOOD' ? null : (item.brandId != null ? Number(item.brandId) : undefined),
            brandName: item.brandName || '',
          };
        })
      );
    }
  }, [transferIdParam, scopeLoading, location.state, isOutletUser, isGroupUser, effectiveOutletId, units, fetchAllItems]);

  // For Outlet Users: Auto-set From Outlet and load items once scope is resolved
  useEffect(() => {
    if (transferIdParam || scopeLoading || location.state?.prefill) return;

    if (isOutletUser && effectiveOutletId) {
      setFromOutlet(String(effectiveOutletId));
      fetchAllItems(effectiveOutletId, '');
    }
  }, [isOutletUser, effectiveOutletId, transferIdParam, scopeLoading, location.state?.prefill, fetchAllItems]);

  // 3. Load existing transfer details if in Edit, Dispatch, or Receive mode
  useEffect(() => {
    if (!transferIdParam) return;

    const loadTransferDetails = async () => {
      setLoadingInitialData(true);
      try {
        const res = await getTransferById(transferIdParam);
        const data = res?.data?.data ?? res?.data ?? res;
        if (data) {
          setTransferId(Number(data.id || transferIdParam));
          const fromOrg = String(
            data.fromOrganizationId ||
            data.fromOutletId ||
            data.fromOrganization?.id ||
            data.fromOutlet?.id ||
            data.fromOrgId ||
            location.state?.fromOrganizationId ||
            location.state?.fromOutletId ||
            (isOutletUser && effectiveOutletId ? effectiveOutletId : '') ||
            ''
          );
          const fromSub = String(
            data.fromSubOutletId ||
            data.fromSubOutlet?.id ||
            data.fromSubOrgId ||
            location.state?.fromSubOutletId ||
            ''
          );
          const fromSubLoc = String(
            data.fromSubLocationId ||
            data.fromSubLocation?.id ||
            location.state?.fromSubLocationId ||
            ''
          );

          if (fromOrg) {
            setFromOutlet(fromOrg);
            if (isGroupUser) {
              const matched = units.find((u) => String(u.id) === String(fromOrg));
              const compId = matched?.parentId;
              if (compId) {
                setSelectedCompany(String(compId));
              } else {
                getCompanyById(fromOrg)
                  .then((orgRes) => {
                    const orgData = orgRes?.data?.data ?? orgRes?.data ?? orgRes;
                    const parentId =
                      orgData?.parentId ??
                      orgData?.parentOrganizationId ??
                      orgData?.parentCompanyId ??
                      orgData?.companyId;
                    if (parentId) {
                      setSelectedCompany(String(parentId));
                    }
                  })
                  .catch((e) => console.warn('Failed to resolve company for fromOrg:', e));
              }
            }
          }
          if (fromSub) setFromSubOutlet(fromSub);
          if (fromSubLoc) setFromSubLocation(fromSubLoc);

          setFromSubLocationName(
            data.fromSubLocationName ||
            data.fromSubLocation?.name ||
            data.fromSubLocation?.locationName ||
            ''
          );

          if (data.toOrganizationId || data.toOutletId) {
            setToOutlet(String(data.toOrganizationId || data.toOutletId));
          }
          if (data.toSubOutletId) setToSubOutlet(String(data.toSubOutletId));
          const toSubLoc = String(
            data.toSubLocationId ||
            data.toSubLocation?.id ||
            location.state?.toSubLocationId ||
            ''
          );
          if (toSubLoc) setToSubLocation(toSubLoc);

          setToSubLocationName(
            data.toSubLocationName ||
            data.toSubLocation?.name ||
            data.toSubLocation?.locationName ||
            ''
          );

          if (data.vehicleNumber) setVehicleNumber(data.vehicleNumber);
          if (data.driverName) setDriverName(data.driverName);
          if (data.driverContact) setDriverContact(data.driverContact);
          if (data.remarks) setRemarks(data.remarks);
          if (data.transferDate) {
            setTransferDate(
              data.transferDate.includes('/')
                ? data.transferDate.split('/').reverse().join('-')
                : data.transferDate
            );
          }
          if (data.status) setStatus(formatStatusLabel(data.status));
          setReferenceType(normalizeStockTransferReferenceType(data.referenceType) || 'GENERAL');
          setTransferMeta({
            itemType: normalizeStockTransferItemType(data.itemType) || '',
            originatingMealTypeName: data.originatingMealTypeName || '',
            originatingShiftsSummary: data.originatingShiftsSummary || '',
            sourceShiftClosingId: data.sourceShiftClosingId ?? null,
          });

          // Do not fetch entire raw material catalogue when opening an existing transfer
          const loadedRawItems = [];

          const rawItems = Array.isArray(data.items)
            ? data.items
            : Array.isArray(data.transferItems)
              ? data.transferItems
              : Array.isArray(data.details)
                ? data.details
                : Array.isArray(location.state?.items)
                  ? location.state.items
                  : Array.isArray(location.state?.transferItems)
                    ? location.state.transferItems
                    : [];

          if (rawItems.length > 0) {
            const itemIds = rawItems
              .map(
                (item) =>
                  item.itemId ||
                  item.rawMaterialId ||
                  item.rawMaterial?.id ||
                  item.rawMaterialItem?.id ||
                  item.id
              )
              .filter(Boolean);

            let stockMap = {};
            if (itemIds.length > 0 && fromOrg) {
              try {
                const groupedByType = rawItems.reduce((acc, item) => {
                  const idVal =
                    item.itemId ||
                    item.rawMaterialId ||
                    item.rawMaterial?.id ||
                    item.rawMaterialItem?.id ||
                    item.id;
                  if (!idVal) return acc;
                  const typeKey =
                    normalizeStockTransferItemType(item.itemType || data.itemType) || 'RAW_MATERIAL';
                  if (!acc[typeKey]) acc[typeKey] = [];
                  acc[typeKey].push(idVal);
                  return acc;
                }, {});

                await Promise.all(
                  Object.entries(groupedByType).map(async ([typeKey, typeItemIds]) => {
                    const params = {
                      itemIds: typeItemIds,
                      itemType: typeKey,
                      organizationId: Number(fromOrg),
                    };
                    if (fromSub) {
                      params.subOutletId = Number(fromSub);
                    }
                    const stockRes = await getCurrentStockListGet(params);
                    const stockData = stockRes?.data?.data ?? stockRes?.data ?? [];
                    const stockList = Array.isArray(stockData)
                      ? stockData
                      : Array.isArray(stockData?.content)
                        ? stockData.content
                        : Array.isArray(stockData?.list)
                          ? stockData.list
                          : Array.isArray(stockData?.['Current Stock Details'])
                            ? stockData['Current Stock Details']
                            : [];

                    stockList.forEach((s) => {
                      const sId = Number(s.itemId || s.rawMaterialId || s.rawMaterial?.id || s.id);
                      if (sId) {
                        stockMap[sId] = s;
                      }
                    });
                  })
                );
              } catch (stockErr) {
                console.error('Failed to load current stock list for transfer items:', stockErr);
              }
            }

            setManifestItems(
              rawItems.map((item, idx) => {
                const targetItemId = Number(
                  item.itemId ||
                  item.rawMaterialId ||
                  item.rawMaterial?.id ||
                  item.rawMaterialItem?.id ||
                  (item.itemId !== undefined ? item.itemId : item.id)
                );
                const lineItemId = Number(item.id || item.transferItemId || 0);
                const matchedStock = stockMap[targetItemId];
                const matchedRawItem = loadedRawItems.find((rm) => Number(rm.id) === targetItemId);

                const originalOrderQty = Number(
                  item.requestedQuantity ??
                  item.orderQuantity ??
                  item.orderQty ??
                  item.transferQty ??
                  item.transferQuantity ??
                  item.quantity ??
                  item.qty ??
                  0
                );
                const originalTransferQty = Number(
                  item.transferQty ??
                  item.transferQuantity ??
                  item.requestedQuantity ??
                  item.orderQuantity ??
                  item.orderQty ??
                  item.quantity ??
                  item.qty ??
                  0
                );
                const accQty =
                  item.acceptedQuantity !== null && item.acceptedQuantity !== undefined
                    ? Number(item.acceptedQuantity)
                    : item.receivedQuantity !== null && item.receivedQuantity !== undefined
                      ? Number(item.receivedQuantity)
                      : isReceiveMode
                        ? originalTransferQty
                        : 0;
                const rejQty =
                  item.rejectedQuantity !== null && item.rejectedQuantity !== undefined
                    ? Number(item.rejectedQuantity)
                    : item.damagedQuantity !== null && item.damagedQuantity !== undefined
                      ? Number(item.damagedQuantity)
                      : 0;

                let currentStockVal = 0;
                if (matchedStock != null) {
                  if (typeof matchedStock.currentStock === 'object' && matchedStock.currentStock !== null) {
                    currentStockVal = Number(matchedStock.currentStock.currentStock ?? 0);
                  } else if (matchedStock.currentStock != null) {
                    currentStockVal = Number(matchedStock.currentStock);
                  } else if (matchedStock.availableStock != null) {
                    currentStockVal = Number(matchedStock.availableStock);
                  } else if (matchedStock.stock != null) {
                    currentStockVal = Number(matchedStock.stock);
                  }
                } else if (matchedRawItem != null) {
                  currentStockVal = Number(matchedRawItem.currentStock ?? 0);
                } else if (typeof item.currentStock === 'object' && item.currentStock !== null) {
                  currentStockVal = Number(item.currentStock.currentStock ?? 0);
                } else if (item.currentStock != null) {
                  currentStockVal = Number(item.currentStock);
                } else if (item.availableStock != null) {
                  currentStockVal = Number(item.availableStock);
                }

                const unitVal =
                  item.unitName ||
                  item.unitSymbol ||
                  (typeof item.unit === 'string' && item.unit && item.unit !== 'Units' ? item.unit : '') ||
                  matchedRawItem?.unit ||
                  matchedStock?.unitName ||
                  matchedStock?.unitSymbol ||
                  'Units';

                const unitIdVal =
                  item.unitId ||
                  item.unit?.id ||
                  matchedRawItem?.unitId ||
                  matchedStock?.unitId ||
                  0;

                const existingBatches = Array.isArray(item.selectedBatches) && item.selectedBatches.length > 0
                  ? item.selectedBatches.map((b) => ({
                    sourceStockBatchId: Number(b.sourceStockBatchId || b.batchId || b.id || 0),
                    batchNumber: b.batchNumber || b.batchCode || '',
                    expiryDate: b.expiryDate || '',
                    quantity: Number(b.quantity || b.dispatchedQuantity || b.receivedQuantity || 0),
                    unitRate: Number(b.unitRate || 0),
                  }))
                  : Array.isArray(item.batchBreakdown) && item.batchBreakdown.length > 0
                    ? item.batchBreakdown.map((b) => ({
                      sourceStockBatchId: Number(b.sourceStockBatchId || b.batchId || b.id || 0),
                      batchNumber: b.batchNumber || b.batchCode || '',
                      expiryDate: b.expiryDate || '',
                      quantity: Number(b.quantity || 0),
                      unitRate: Number(b.unitRate || 0),
                    }))
                    : [];

                const shortQty = Number(
                  item.shortageQuantity ??
                  item.shortageQty ??
                  item.shortQuantity ??
                  item.shortQty ??
                  item.resolutionQuantity ??
                  Math.max(0, originalTransferQty - accQty - rejQty)
                );

                return {
                  rowId: rowIdCounter++,
                  id: lineItemId,
                  transferItemId: lineItemId,
                  itemId: targetItemId,
                  itemType: normalizeStockTransferItemType(item.itemType || data.itemType) || 'RAW_MATERIAL',
                  itemName:
                    item.itemName ||
                    item.rawMaterialName ||
                    matchedRawItem?.itemName ||
                    `Item #${targetItemId || idx + 1}`,
                  unit: unitVal,
                  unitId: unitIdVal,
                  orderQty: originalOrderQty,
                  transferQty: originalTransferQty,
                  acceptedQty: accQty,
                  rejectedQty: rejQty,
                  shortageQuantity: shortQty,
                  discrepancyResolution: item.discrepancyResolution || 'SENDER_STOCK',
                  reasonCategory: item.reasonCategory || item.reason || '',
                  discrepancyRemarks: item.discrepancyRemarks || item.remarks || '',
                  currentStock: Number(currentStockVal || 0),
                  batchNumber: item.batchNumber || '',
                  expiryDate: item.expiryDate || '',
                  remarks: item.remarks || '',
                  selectedBatches: existingBatches,
                  brandId: readBrandId(item),
                  brandName: readBrandName(item),
                  originatingMealTypeId: item.originatingMealTypeId ?? item.sourceMealTypeId ?? null,
                  originatingMealTypeName: item.originatingMealTypeName || item.sourceMealTypeName || '',
                  sourceProductionPlanId: item.sourceProductionPlanId ?? null,
                  sourceProductionPlanCode: item.sourceProductionPlanCode || '',
                  sourceLeftoverId: item.sourceLeftoverId ?? null,
                };
              })
            );
          }
        }
      } catch (err) {
        console.error('Failed to load transfer by id:', err);
        notify.error(err, 'Failed to load transfer request details');
      } finally {
        setLoadingInitialData(false);
      }
    };

    loadTransferDetails();
  }, [transferIdParam, isReceiveMode, isDiscrepancyApprovalMode, isOutletUser, isGroupUser, effectiveOutletId, location.state, units]);

  // Synchronize company for Group user if fromOutlet exists but selectedCompany is not set
  useEffect(() => {
    if (isGroupUser && fromOutlet && !selectedCompany && units.length > 0) {
      const matched = units.find((u) => String(u.id) === String(fromOutlet));
      if (matched?.parentId) {
        setSelectedCompany(String(matched.parentId));
      }
    }
  }, [isGroupUser, fromOutlet, selectedCompany, units]);

  // Synchronize manifest item details & available currentStock when items finish fetching
  useEffect(() => {
    if (items.length > 0) {
      setManifestItems((prev) =>
        prev.map((row) => {
          const rowType = normalizeStockTransferItemType(row.itemType) || 'RAW_MATERIAL';
          const matchedItem = items.find(
            (rm) => Number(rm.id) === Number(row.itemId) && (rm.itemType || 'RAW_MATERIAL') === rowType
          );
          if (matchedItem) {
            return {
              ...row,
              currentStock:
                (row.brandId === undefined || rowType === 'FINISHED_FOOD') &&
                matchedItem.currentStock !== undefined &&
                matchedItem.currentStock !== null
                  ? matchedItem.currentStock
                  : row.currentStock,
              itemName: row.itemName && !row.itemName.startsWith('Item #') ? row.itemName : matchedItem.itemName,
              unit: row.unit && row.unit !== 'Units' ? row.unit : matchedItem.unit,
              unitId: row.unitId || matchedItem.unitId,
            };
          }
          return row;
        })
      );
    }
  }, [items]);

  // Brand-aware available stock per line: whenever a line's item / brand (or the source scope)
  // changes, fetch that item's stock for the line's brand. Lines whose brand is still loading
  // (undefined) keep the item-level stock from the bulk fetches.
  const lineStockRequestRef = useRef({}); // rowId -> stock key requested last
  const stockSourceOrgId = fromOutlet || (isOutletUser ? effectiveOutletId : '');
  useEffect(() => {
    // Receive / discrepancy screens don't show or validate against source stock.
    if (!stockSourceOrgId || isReceiveMode || isDiscrepancyApprovalMode) return;
    manifestItems.forEach((line) => {
      const lineType = normalizeStockTransferItemType(line.itemType) || 'RAW_MATERIAL';
      if (lineType === 'FINISHED_FOOD' || line.brandId === undefined || !line.itemId) return;
      const key = lineStockKey(stockSourceOrgId, fromSubOutlet, line.itemId, line.brandId);
      if (line.brandStockKey === key || lineStockRequestRef.current[line.rowId] === key) return;
      lineStockRequestRef.current[line.rowId] = key;
      fetchItemBrandStock({
        itemId: line.itemId,
        brandId: line.brandId,
        organizationId: stockSourceOrgId,
        subOutletId: fromSubOutlet,
        itemType: lineType,
      })
        .then(({ stock, row: stockRow }) => {
          if (lineStockRequestRef.current[line.rowId] !== key) return; // superseded by a newer brand / scope
          setManifestItems((prev) =>
            prev.map((r) =>
              r.rowId === line.rowId && r.itemId === line.itemId && r.brandId === line.brandId
                ? {
                  ...r,
                  currentStock: stock,
                  brandStockKey: key,
                  unit: r.unit && r.unit !== 'Units' ? r.unit : stockRow?.unitName || stockRow?.unitSymbol || r.unit,
                  unitId: r.unitId || stockRow?.unitId || r.unitId,
                }
                : r
            )
          );
        })
        .catch((err) => {
          console.warn('Failed to fetch brand-wise stock for item:', line.itemId, err);
        });
    });
  }, [manifestItems, stockSourceOrgId, fromSubOutlet, isReceiveMode, isDiscrepancyApprovalMode]);

  // Options - Scope based outlets (strictly company outlets for company user, company-filtered for group user, same parent company for outlet user)
  const companyOptions = useMemo(() => {
    return companies.map((c) => ({
      value: String(c.id),
      label: `${c.name}${c.code ? ` (${c.code})` : ''}`,
    }));
  }, [companies]);

  const effectiveUnits = useMemo(() => {
    if (isGroupUser) {
      return units;
    }
    return (scopeUnits || []).map((u) => ({
      id: u.id,
      name: u.name,
      code: u.code || '',
    }));
  }, [isGroupUser, units, scopeUnits]);

  const outletOptions = useMemo(() => {
    return effectiveUnits.map((unit) => ({
      value: String(unit.id),
      label: `${unit.name}${unit.code ? ` (${unit.code})` : ''}`,
    }));
  }, [effectiveUnits]);

  const toOutletOptions = useMemo(() => {
    return outletOptions;
  }, [outletOptions]);
  const fromSubOutletOptions = useMemo(() => {
    const targetFromId = fromOutlet || (isOutletUser ? effectiveOutletId : null);
    if (!targetFromId) return [];
    return subUnits
      .filter((sub) => {
        if (String(sub.organizationId) !== String(targetFromId)) return false;
        if (isSameUnit && toSubOutlet && String(sub.id) === String(toSubOutlet)) {
          const locs = getSubLocations(sub.id) || [];
          return locs.length > 1;
        }
        return true;
      })
      .map((sub) => ({
        value: String(sub.id),
        label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
      }));
  }, [subUnits, fromOutlet, isOutletUser, effectiveOutletId, isSameUnit, toSubOutlet, getSubLocations]);

  const toSubOutletOptions = useMemo(() => {
    if (!toOutlet) return [];
    return subUnits
      .filter((sub) => {
        if (String(sub.organizationId) !== String(toOutlet)) return false;
        if (isSameUnit && fromSubOutlet && String(sub.id) === String(fromSubOutlet)) {
          const locs = getSubLocations(sub.id) || [];
          return locs.length > 1;
        }
        return true;
      })
      .map((sub) => ({
        value: String(sub.id),
        label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
      }));
  }, [subUnits, toOutlet, isSameUnit, fromSubOutlet, getSubLocations]);

  const fromSubLocationOptions = useMemo(() => {
    const opts = fromSubLocations.map((loc) => ({
      value: String(loc.id),
      label: `${loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`}${loc.locationType || loc.type ? ` (${loc.locationType || loc.type})` : ''
        }`,
    }));
    if (fromSubLocation && !opts.some((o) => String(o.value) === String(fromSubLocation))) {
      opts.unshift({
        value: String(fromSubLocation),
        label: fromSubLocationName || `Sub Location #${fromSubLocation}`,
      });
    }
    return opts;
  }, [fromSubLocations, fromSubLocation, fromSubLocationName]);

  const toSubLocationOptions = useMemo(() => {
    const opts = toSubLocations.map((loc) => ({
      value: String(loc.id),
      label: `${loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`}${loc.locationType || loc.type ? ` (${loc.locationType || loc.type})` : ''
        }`,
    }));
    if (toSubLocation && !opts.some((o) => String(o.value) === String(toSubLocation))) {
      opts.unshift({
        value: String(toSubLocation),
        label: toSubLocationName || `Sub Location #${toSubLocation}`,
      });
    }
    return opts;
  }, [toSubLocations, toSubLocation, toSubLocationName]);

  const itemOptions = useMemo(
    () =>
      items
        .filter((item) => !manifestItems.some((row) => row.itemId === item.id))
        .map((item) => ({
          value: String(item.id),
          label: `${item.itemName} — ${item.category ? `${item.category} · ` : ''}${item.currentStock} ${item.unit}`,
        })),
    [items, manifestItems]
  );

  // Add Item to Manifest
  const handleAddItem = (item) => {
    if (!item) return;
    const newRowId = rowIdCounter++;
    const activeOrgId = fromOutlet || (isOutletUser ? effectiveOutletId : '');

    const itemTypeVal =
      normalizeStockTransferItemType(item.itemType) ||
      (isFinishedFoodTransfer ? 'FINISHED_FOOD' : 'RAW_MATERIAL');

    setManifestItems((prev) => {
      if (prev.some((row) => Number(row.itemId) === Number(item.id) && (row.itemType || 'RAW_MATERIAL') === itemTypeVal)) {
        return prev;
      }
      return [
        ...prev,
        {
          rowId: newRowId,
          id: 0,
          itemId: item.id,
          itemType: itemTypeVal,
          itemName: item.itemName,
          unit: item.unit,
          unitId: item.unitId || 0,
          orderQty: '',
          transferQty: '',
          acceptedQty: '',
          rejectedQty: 0,
          currentStock: Number(item.currentStock ?? 0),
          batchNumber: '',
          expiryDate: '',
          remarks: '',
          selectedBatches: [],
          brandId: itemTypeVal === 'FINISHED_FOOD' ? null : undefined,
          brandName: '',
        },
      ];
    });
    setItemSelectValue('');

    // If an outlet is selected, query exact current stock from current-stock endpoint
    if (activeOrgId) {
      getCurrentStockListGet({
        itemIds: [item.id],
        itemType: itemTypeVal,
        organizationId: Number(activeOrgId),
        ...(fromSubOutlet ? { subOutletId: Number(fromSubOutlet) } : {}),
      })
        .then((stockRes) => {
          const { list: stockList } = extractCurrentStockResponse(stockRes);
          const matchingRows = stockList.filter(
            (s) =>
              Number(
                itemTypeVal === 'FINISHED_FOOD'
                  ? (s.kitchenMenuItemId ?? s.itemId ?? s.menuItemId ?? s.id)
                  : (s.itemId ?? s.id)
              ) === Number(item.id)
          );
          if (matchingRows.length > 0) {
            const matchedStock = matchingRows[0];
            const totalStock = matchingRows.reduce((sum, s) => sum + stockQtyOf(s), 0);
            setManifestItems((prev) =>
              prev.map((row) =>
                row.rowId === newRowId
                  ? {
                    ...row,
                    // Once the line has a brand, the brand-aware per-line fetch owns its stock.
                    currentStock: row.brandId !== undefined && itemTypeVal !== 'FINISHED_FOOD' ? row.currentStock : totalStock,
                    unit: row.unit && row.unit !== 'Units' ? row.unit : (matchedStock.unitName || matchedStock.unitSymbol || row.unit),
                    unitId: row.unitId || matchedStock.unitId,
                  }
                  : row
              )
            );
          }
        })
        .catch((err) => {
          console.warn('Failed to fetch exact current stock for item:', item.id, err);
        });
    }
  };

  const handleItemSelectChange = (e) => {
    const selectedId = e.target.value;
    setItemSelectValue(selectedId);
    const item = items.find((i) => String(i.id) === String(selectedId));
    if (item) {
      handleAddItem(item);
    }
  };

  const handleRemoveItem = useCallback((rowId) => {
    setManifestItems((prev) =>
      prev.filter((row) => {
        const rowIdent = row.rowId ?? row.id ?? row.itemId;
        return (
          String(rowIdent) !== String(rowId) &&
          String(row.rowId) !== String(rowId) &&
          String(row.id) !== String(rowId)
        );
      })
    );
  }, []);

  const updateItemField = useCallback((rowId, field, value) => {
    setManifestItems((prev) =>
      prev.map((row) => {
        const rowIdent = row.rowId ?? row.id ?? row.itemId;
        if (
          String(rowIdent) !== String(rowId) &&
          String(row.rowId) !== String(rowId) &&
          String(row.id) !== String(rowId)
        ) {
          return row;
        }
        const transferMax = Number(row.transferQty || row.orderQty || 0);

        if (field === 'acceptedQty') {
          let valNum = value === '' ? '' : Number(value);
          if (valNum !== '' && !isNaN(valNum)) {
            if (valNum < 0) {
              valNum = 0;
            }
          }
          return {
            ...row,
            acceptedQty: valNum,
          };
        }

        if (field === 'rejectedQty') {
          let valNum = value === '' ? '' : Number(value);
          if (valNum !== '' && !isNaN(valNum)) {
            if (valNum < 0) {
              valNum = 0;
            }
          }
          return {
            ...row,
            rejectedQty: valNum,
          };
        }

        if (field === 'orderQty' || field === 'transferQty') {
          let valNum = value === '' ? '' : Number(value);
          const stockMax = row.currentStock !== undefined && row.currentStock !== null ? Number(row.currentStock) : Infinity;

          if (valNum !== '' && !isNaN(valNum)) {
            if (valNum < 0) {
              valNum = 0;
            } else if (stockMax >= 0 && valNum > stockMax) {
              valNum = stockMax;
              notify.warning(`Transfer quantity cannot exceed available stock (${stockMax} ${row.unit || 'units'})`);
            }
          }

          const updated = { ...row, [field]: valNum };
          if (field === 'orderQty' && (!row.transferQty || row.transferQty === row.orderQty)) {
            updated.transferQty = valNum;
          }
          return updated;
        }

        const updated = { ...row, [field]: value };
        if (field === 'orderQty' && (!row.transferQty || row.transferQty === row.orderQty)) {
          updated.transferQty = value;
        }
        return updated;
      })
    );
  }, []);

  const stockBadgeClass = useCallback((row) => {
    const qty = Number(row.transferQty || row.orderQty);
    if (!qty || Number.isNaN(qty)) {
      return 'border-[#E2E8F0] text-gray-600 bg-gray-50';
    }
    if (qty > Number(row.currentStock)) {
      return 'border-amber-300 bg-amber-50 text-amber-700';
    }
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }, []);

  // Validation (Batch selection is optional for Draft Save/Update, but mandatory for Dispatch / In Transit)
  const validateForm = (isDispatch = false) => {
    if (isGroupUser && !selectedCompany) {
      notify.warning('Please select Company');
      return false;
    }
    const actualFromOutlet = fromOutlet || (isOutletUser ? String(effectiveOutletId) : '');
    if (!actualFromOutlet) {
      notify.warning('Please select From Unit');
      return false;
    }
    if (!toOutlet) {
      notify.warning('Please select To Unit');
      return false;
    }
    if (String(actualFromOutlet) === String(toOutlet)) {
      const hasDiffSubUnit =
        (fromSubOutlet || toSubOutlet) && String(fromSubOutlet || '') !== String(toSubOutlet || '');
      const hasDiffSubLocation =
        Boolean(fromSubLocation && toSubLocation) && String(fromSubLocation) !== String(toSubLocation);

      if (!hasDiffSubUnit && !hasDiffSubLocation) {
        if (!fromSubOutlet && !toSubOutlet) {
          notify.warning('Either From Sub-Unit or To Sub-Unit (or different From & To Sub-Locations) is mandatory when From Unit and To Unit are the same');
          return false;
        }
        notify.warning('From Sub-Unit and To Sub-Unit cannot be the same unless transferring between different Sub-Locations');
        return false;
      }
    }

    if (vehicleNumber && vehicleNumber.trim()) {
      const cleanVehicle = vehicleNumber.trim().replace(/[\s-]/g, '').toUpperCase();
      const vehicleRegex = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/i;
      if (!vehicleRegex.test(cleanVehicle)) {
        notify.warning('Please enter a valid vehicle registration number (e.g., GJ-01-AB-1234)');
        return false;
      }
    }

    if (driverContact && driverContact.trim()) {
      const cleanMobile = driverContact.trim().replace(/[\s-]/g, '');
      const mobileRegex = /^[6-9]\d{9}$/;
      if (!mobileRegex.test(cleanMobile)) {
        notify.warning('Please enter a valid 10-digit mobile number (starting with 6-9)');
        return false;
      }
    }

    if (manifestItems.length === 0) {
      notify.warning(
        isFinishedFoodTransfer
          ? 'Add at least one finished food item to the transfer manifest'
          : 'Add at least one raw material item to the transfer manifest'
      );
      return false;
    }
    for (const item of manifestItems) {
      const qty = Number(
        item.transferQty !== undefined && item.transferQty !== ''
          ? item.transferQty
          : item.orderQty || 0
      );
      if (!qty || qty <= 0) {
        notify.warning(`Please enter a valid transfer quantity for ${item.itemName}`);
        return false;
      }

      if (item.currentStock !== undefined && item.currentStock !== null && Number(item.currentStock) >= 0) {
        const maxStock = Number(item.currentStock);
        if (qty > maxStock) {
          notify.warning(`Transfer quantity (${qty} ${item.unit}) cannot exceed available stock (${maxStock} ${item.unit}) for ${item.itemName}`);
          return false;
        }
      }

      // Batch selection is strictly mandatory for manual Dispatch mode
      if (isDispatchMode) {
        const batches = Array.isArray(item.selectedBatches) ? item.selectedBatches : [];
        if (batches.length === 0) {
          notify.warning(`Please select batch(es) for ${item.itemName}. Batch selection is mandatory before dispatch.`);
          return false;
        }
        const totalBatchQty = batches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
        if (Math.abs(totalBatchQty - qty) > 0.0001) {
          notify.error(
            `Total allocated batch quantity (${totalBatchQty} ${item.unit}) does not match requested transfer quantity (${qty} ${item.unit}) for ${item.itemName} before dispatch.`
          );
          return false;
        }
      } else {
        // If batches were partially selected, ensure they match requested qty
        const batches = Array.isArray(item.selectedBatches) ? item.selectedBatches : [];
        if (batches.length > 0) {
          const totalBatchQty = batches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
          if (Math.abs(totalBatchQty - qty) > 0.0001) {
            notify.error(
              `Total allocated batch quantity (${totalBatchQty} ${item.unit}) does not match requested transfer quantity (${qty} ${item.unit}) for ${item.itemName}.`
            );
            return false;
          }
        }
      }
    }
    return true;
  };

  // Build Payload
  const buildPayload = (isDraft) => {
    const formattedDate = transferDate
      ? transferDate.includes('-')
        ? transferDate.split('-').reverse().join('/')
        : transferDate
      : '';

    const actualFromOutlet = fromOutlet || (isOutletUser ? String(effectiveOutletId) : '');

    const payload = {
      fromOrganizationId: Number(actualFromOutlet),
      fromSubOutletId: fromSubOutlet ? Number(fromSubOutlet) : null,
      fromSubLocationId: fromSubLocation ? Number(fromSubLocation) : null,
      toOrganizationId: Number(toOutlet),
      toSubOutletId: toSubOutlet ? Number(toSubOutlet) : null,
      toSubLocationId: toSubLocation ? Number(toSubLocation) : null,
      vehicleNumber: vehicleNumber.trim(),
      driverName: driverName.trim(),
      driverContact: driverContact.trim(),
      remarks: formatRemarks(remarks.trim()),
      transferDate: formattedDate,
      isDraft: Boolean(isDraft),
      referenceType: referenceType || 'GENERAL',
      items: manifestItems.map((item) => {
        const rawItemId = Number(item.itemId || item.rawMaterialId || item.id || 0);
        const transferItemId = Number(
          item.transferItemId ||
          (item.id && item.id !== rawItemId ? item.id : 0) ||
          0
        );
        const reqQty = Number(
          item.transferQty !== undefined && item.transferQty !== ''
            ? item.transferQty
            : item.orderQty || 0
        );

        const formattedBatches = Array.isArray(item.selectedBatches)
          ? item.selectedBatches.map((b) => ({
            batchNumber: b.batchNumber || b.batchCode || '',
            expiryDate: b.expiryDate || '',
            quantity: Number(b.quantity || 0),
            sourceStockBatchId: Number(b.sourceStockBatchId || b.batchId || b.id || 0),
          }))
          : [];

        const primaryBatch = formattedBatches[0];

        return {
          id: transferItemId,
          itemId: rawItemId,
          itemType: normalizeStockTransferItemType(item.itemType) || 'RAW_MATERIAL',
          brandId: toBrandIdPayload(item.brandId),
          unitId: Number(item.unitId || 0),
          requestedQuantity: reqQty,
          batchNumber: primaryBatch?.batchNumber || item.batchNumber || '',
          expiryDate: primaryBatch?.expiryDate || item.expiryDate || '',
          remarks: formatRemarks(item.remarks || ''),
          selectedBatches: formattedBatches,
        };
      }),
    };

    if (transferId && Number(transferId) > 0) {
      payload.id = Number(transferId);
    }

    return payload;
  };

  // Save Transfer Request (saved/drafted requests automatically go for approval, unless direct intra-unit dispatch)
  const handleSaveTransferRequest = async () => {
    if (!validateForm(false)) return;
    setSubmitting(true);
    try {
      const payload = buildPayload(false);
      let targetId = transferId && Number(transferId) > 0 ? Number(transferId) : null;

      if (targetId) {
        try {
          await updateDraftTransfer(targetId, payload);
        } catch (saveErr) {
          console.warn('Failed to update stock transfer', saveErr);
          await saveTransfer(payload);
        }
      } else {
        const saveRes = await saveTransfer(payload);
        const savedData = saveRes?.data?.data ?? saveRes?.data;
        const resId =
          savedData?.id ||
          savedData?.transferId ||
          saveRes?.data?.id ||
          saveRes?.data?.transferId ||
          (typeof savedData === 'number' ? savedData : null);
        if (resId) targetId = Number(resId);
      }

      // If transferring stock from unit to subunit of the same unit,
      // approval is not needed so directly dispatch so destination unit sees it in transit/receive
      if (isDirectDispatch && targetId) {
        try {
          // If transfer requires approval prior to dispatch, auto-approve it
          const currentUserId = getUserIdFromToken() || (typeof localStorage !== 'undefined' ? localStorage.getItem('userId') : null);
          try {
            await approveTransfer(targetId, currentUserId);
          } catch (approveErr) {
            console.warn('Auto-approve prior to direct dispatch skipped/failed:', approveErr);
          }

          // Fetch fresh transfer data to obtain server-assigned transferItemId for each item
          let serverItems = [];
          try {
            const freshRes = await getTransferById(targetId);
            const freshData = freshRes?.data?.data ?? freshRes?.data ?? freshRes;
            serverItems = Array.isArray(freshData?.items)
              ? freshData.items
              : Array.isArray(freshData?.transferItems)
                ? freshData.transferItems
                : [];
          } catch (fetchErr) {
            console.warn('Failed to fetch fresh items for dispatch, using fallback', fetchErr);
          }

          const dispatchItems = manifestItems.map((manifestItem, idx) => {
            const rawItemId = Number(manifestItem.itemId || manifestItem.rawMaterialId || manifestItem.id || 0);
            const matchedServerItem = serverItems.find(
              (si) => Number(si.itemId || si.rawMaterialId || si.id) === rawItemId
            ) || serverItems[idx];

            const transferItemId = Number(
              matchedServerItem?.id ||
              matchedServerItem?.transferItemId ||
              manifestItem.transferItemId ||
              (manifestItem.id && Number(manifestItem.id) !== rawItemId ? manifestItem.id : 0) ||
              manifestItem.id ||
              0
            );

            const dispatchedQuantity = Number(
              manifestItem.transferQty !== undefined && manifestItem.transferQty !== ''
                ? manifestItem.transferQty
                : manifestItem.orderQty || 0
            );

            const formattedBatches = Array.isArray(manifestItem.selectedBatches)
              ? manifestItem.selectedBatches.map((b) => ({
                batchNumber: b.batchNumber || b.batchCode || '',
                expiryDate: b.expiryDate || '',
                quantity: Number(b.quantity || 0),
                sourceStockBatchId: Number(b.sourceStockBatchId || b.batchId || b.id || 0),
              }))
              : [];

            const primaryBatch = formattedBatches[0];

            return {
              transferItemId,
              brandId: pickTransferItemBrandId(matchedServerItem, manifestItem),
              dispatchedQuantity,
              batchNumber: primaryBatch?.batchNumber || manifestItem.batchNumber || '',
              expiryDate: primaryBatch?.expiryDate || manifestItem.expiryDate || '',
              remarks: formatRemarks(manifestItem.remarks || ''),
              selectedBatches: formattedBatches,
            };
          });

          const dispatchPayload = {
            driverContact: driverContact.trim(),
            driverName: driverName.trim(),
            vehicleNumber: vehicleNumber.trim(),
            remarks: formatRemarks(remarks.trim()),
            items: dispatchItems,
          };

          await dispatchTransfer(targetId, dispatchPayload);

          notify.success(
            toSubOutlet
              ? 'Stock transfer dispatched directly to sub-unit successfully'
              : 'Intra-unit stock transfer dispatched directly successfully'
          );
          navigate(location.state?.from || '/inventory/stock-transfer');
          return;
        } catch (dispatchErr) {
          console.error('Direct dispatch failed after saving transfer:', dispatchErr);
          const errMsg =
            dispatchErr?.response?.data?.message ||
            dispatchErr?.response?.data?.msg ||
            dispatchErr?.message ||
            'Transfer saved, but automatic dispatch failed';
          notify.error(errMsg);
          navigate(location.state?.from || '/inventory/stock-transfer');
          return;
        }
      }

      notify.success(
        isEditMode
          ? 'Stock transfer request updated successfully'
          : isDispatchMode
            ? 'Stock transfer details saved successfully'
            : 'Stock transfer request saved successfully'
      );
      navigate(
        location.state?.from ||
          (location.state?.fromApproval || isDispatchMode || location.pathname.includes('str-approval')
            ? '/inventory/str-approval'
            : '/inventory/stock-transfer')
      );
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.msg || 'Failed to save transfer request';
      notify.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTransfer = async () => {
    if (!validateForm(true)) return;
    setSubmitting(true);
    try {
      let targetId = transferId && Number(transferId) > 0 ? Number(transferId) : null;

      if (!targetId) {
        // Save new transfer first to obtain target ID if not already saved
        const payload = buildPayload(false);
        const saveRes = await saveTransfer(payload);
        const savedData = saveRes?.data?.data ?? saveRes?.data;
        const resId =
          savedData?.id ||
          savedData?.transferId ||
          saveRes?.data?.id ||
          saveRes?.data?.transferId ||
          (typeof savedData === 'number' ? savedData : null);
        if (resId) targetId = Number(resId);
      }

      if (!targetId) {
        throw new Error('Failed to retrieve stock transfer ID for dispatch');
      }

      // First update any changes made to the transfer details or manifest
      try {
        const updatePayload = buildPayload(false);
        await updateDraftTransfer(targetId, updatePayload);
      } catch (updateErr) {
        console.warn('Draft update prior to dispatch note:', updateErr);
      }

      // If the transfer is pending approval, approve it first
      const rawStatus = (status || '').toString().trim().toUpperCase().replace(/[\s_]/g, '');
      if (rawStatus !== 'APPROVED') {
        try {
          const currentUserId = getUserIdFromToken() || (typeof localStorage !== 'undefined' ? localStorage.getItem('userId') : null);
          await approveTransfer(targetId, currentUserId);
        } catch (approveErr) {
          console.warn('Approve prior to dispatch note/skip:', approveErr);
        }
      }

      // Fetch fresh transfer data to obtain server-assigned transferItemId for each item
      let serverItems = [];
      try {
        const freshRes = await getTransferById(targetId);
        const freshData = freshRes?.data?.data ?? freshRes?.data ?? freshRes;
        serverItems = Array.isArray(freshData?.items)
          ? freshData.items
          : Array.isArray(freshData?.transferItems)
            ? freshData.transferItems
            : [];
      } catch (fetchErr) {
        console.warn('Failed to fetch fresh items for dispatch, using fallback', fetchErr);
      }

      // Build dispatch payload according to API specs:
      // In transferItemId key, pass the transfer item id (item.id in transfer.items)
      const dispatchItems = manifestItems.map((manifestItem, idx) => {
        const rawItemId = Number(manifestItem.itemId || manifestItem.rawMaterialId || manifestItem.id || 0);
        const matchedServerItem = serverItems.find(
          (si) => Number(si.itemId || si.rawMaterialId || si.id) === rawItemId
        ) || serverItems[idx];

        const transferItemId = Number(
          matchedServerItem?.id ||
          matchedServerItem?.transferItemId ||
          manifestItem.transferItemId ||
          (manifestItem.id && Number(manifestItem.id) !== rawItemId ? manifestItem.id : 0) ||
          manifestItem.id ||
          0
        );

        const dispatchedQuantity = Number(
          manifestItem.transferQty !== undefined && manifestItem.transferQty !== ''
            ? manifestItem.transferQty
            : manifestItem.orderQty || 0
        );

        const formattedBatches = Array.isArray(manifestItem.selectedBatches)
          ? manifestItem.selectedBatches.map((b) => ({
            batchNumber: b.batchNumber || b.batchCode || '',
            expiryDate: b.expiryDate || '',
            quantity: Number(b.quantity || 0),
            sourceStockBatchId: Number(b.sourceStockBatchId || b.batchId || b.id || 0),
          }))
          : [];

        const primaryBatch = formattedBatches[0];

        return {
          transferItemId,
          brandId: pickTransferItemBrandId(matchedServerItem, manifestItem),
          dispatchedQuantity,
          batchNumber: primaryBatch?.batchNumber || manifestItem.batchNumber || '',
          expiryDate: primaryBatch?.expiryDate || manifestItem.expiryDate || '',
          remarks: formatRemarks(manifestItem.remarks || ''),
          selectedBatches: formattedBatches,
        };
      });

      const dispatchPayload = {
        driverContact: driverContact.trim(),
        driverName: driverName.trim(),
        vehicleNumber: vehicleNumber.trim(),
        remarks: formatRemarks(remarks.trim()),
        items: dispatchItems,
      };

      await dispatchTransfer(targetId, dispatchPayload);

      notify.success('Stock transfer confirmed and dispatched successfully');
      navigate(
        location.state?.from ||
          (location.state?.fromApproval || isDispatchMode || location.pathname.includes('str-approval')
            ? '/inventory/str-approval'
            : '/inventory/stock-transfer')
      );
    } catch (err) {
      console.error('Error dispatching stock transfer:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Failed to dispatch transfer request';
      notify.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Receive / Reject Actions in Receive Mode
  const totalRejectedQty = useMemo(() => {
    return manifestItems.reduce((acc, item) => acc + Number(item.rejectedQty || 0), 0);
  }, [manifestItems]);

  const handleAcceptTransfer = async () => {
    if (!transferId) {
      notify.warning('Invalid transfer ID');
      return;
    }
    for (const item of manifestItems) {
      const transferQty = Number(item.transferQty || item.orderQty || 0);
      const accQty = Number(item.acceptedQty);
      const rejQty = Number(item.rejectedQty || 0);

      if (item.acceptedQty === '' || isNaN(accQty) || accQty < 0) {
        notify.warning(`Please enter a valid accepted quantity for ${item.itemName}`);
        return;
      }
      if (rejQty < 0 || isNaN(rejQty)) {
        notify.warning(`Please enter a valid rejected quantity for ${item.itemName}`);
        return;
      }
      if (accQty + rejQty > transferQty) {
        notify.error(
          `Sum of accepted (${accQty}) and rejected (${rejQty}) quantities cannot exceed transfer quantity (${transferQty} ${item.unit}) for ${item.itemName}`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        remarks: formatRemarks(remarks.trim()),
        items: manifestItems.map((item) => ({
          transferItemId: Number(
            item.transferItemId ||
            (item.id && Number(item.id) !== Number(item.itemId) ? item.id : 0) ||
            item.id ||
            0
          ),
          receivedQuantity: Number(item.acceptedQty || 0),
          damagedQuantity: Number(item.rejectedQty || 0),
          remarks: formatRemarks((item.remarks || '').trim()),
          discrepancyRemarks: formatRemarks((item.discrepancyRemarks || item.remarks || '').trim()),
        })),
      };
      await receiveTransfer(transferId, payload);
      notify.success('Stock transfer accepted and stock updated successfully');
      navigate('/inventory/transfer-receive-requests');
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.msg || 'Failed to accept stock transfer';
      notify.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRejectModal = () => {
    if (!transferId) {
      notify.warning('Invalid transfer ID');
      return;
    }
    setRejectionReason(remarks || '');
    setRejectModalOpen(true);
  };

  const handleConfirmReject = async () => {
    if (!transferId) {
      notify.warning('Invalid transfer ID');
      return;
    }
    if (!rejectionReason.trim()) {
      notify.warning('Please enter a mandatory reason for rejecting the stock transfer');
      return;
    }

    setSubmitting(true);
    try {
      const currentUserId = getUserIdFromToken() || localStorage.getItem('userId') || undefined;
      const payload = {
        id: Number(transferId),
        reason: formatRemarks(rejectionReason.trim()),
        userId: currentUserId ? Number(currentUserId) : undefined,
      };
      await rejectTransfer(transferId, payload);
      notify.success('Stock transfer rejected successfully');
      setRejectModalOpen(false);
      navigate('/inventory/transfer-receive-requests');
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.msg || 'Failed to reject stock transfer';
      notify.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Discrepancy Resolution Action
  const handleResolveDiscrepancy = async () => {
    if (!transferId) {
      notify.warning('Invalid transfer ID');
      return;
    }

    if (manifestItems.length === 0) {
      notify.warning('No items to resolve discrepancy for');
      return;
    }

    for (const item of manifestItems) {
      const reason = (item.reasonCategory || item.reason || '').trim();
      if (!reason) {
        notify.warning(`Please provide a mandatory reason for ${item.itemName}`);
        return;
      }
      if (!item.discrepancyResolution) {
        notify.warning(`Please select a resolution decision for ${item.itemName}`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const currentUserId = Number(getUserIdFromToken() || (typeof localStorage !== 'undefined' ? localStorage.getItem('userId') : 0) || 0);
      const payload = {
        areaManagerUserId: currentUserId,
        remarks: formatRemarks(remarks.trim()),
        items: manifestItems.map((item) => ({
          transferItemId: Number(
            item.transferItemId ||
            (item.id && Number(item.id) !== Number(item.itemId) ? item.id : 0) ||
            item.id ||
            0
          ),
          resolutionQuantity: Number(item.shortageQuantity || 0),
          discrepancyResolution: item.discrepancyResolution || 'SENDER_STOCK',
          reasonCategory: formatRemarks((item.reasonCategory || item.reason || '').trim()),
          remarks: formatRemarks((item.discrepancyRemarks || item.remarks || '').trim()),
        })),
      };

      await resolveTransferDiscrepancy(transferId, payload);
      notify.success('Stock transfer discrepancy resolved and approved successfully');
      navigate('/inventory/str-discrepancy-approval');
    } catch (err) {
      console.error('Failed to resolve stock transfer discrepancy:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to resolve stock transfer discrepancy';
      notify.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const openBatchVisualizerForItem = useCallback((row) => {
    const actualFrom = fromOutlet || (isOutletUser ? String(effectiveOutletId) : '');
    if (!actualFrom || !toOutlet) {
      notify.info('Please select From Unit and To Unit to preview FIFO batch flow & select batches');
      return;
    }
    const qty = Number(
      row.transferQty !== '' && row.transferQty !== undefined && row.transferQty !== null
        ? row.transferQty
        : row.orderQty || 0
    );
    if (!qty || qty <= 0) {
      notify.info('Please enter a transfer/requested quantity first');
      return;
    }
    const fromName = units.find((u) => String(u.id) === String(actualFrom))?.name || (isOutletUser ? 'Source Outlet' : 'Source Outlet');
    const toName = units.find((u) => String(u.id) === String(toOutlet))?.name || 'Destination Outlet';

    setSelectedVisualizerItem({
      ...row,
      fromOrganizationId: Number(actualFrom),
      fromSubOutletId: fromSubOutlet ? Number(fromSubOutlet) : undefined,
      toOrganizationId: Number(toOutlet),
      toSubOutletId: toSubOutlet ? Number(toSubOutlet) : undefined,
      fromOutletName: fromName,
      toOutletName: toName,
    });
    setVisualizerModalOpen(true);
  }, [fromOutlet, isOutletUser, effectiveOutletId, toOutlet, fromSubOutlet, toSubOutlet, units]);

  const handleSaveItemBatches = (selectedBatches, syncedQty) => {
    if (!selectedVisualizerItem) return;
    const primaryBatch = selectedBatches && selectedBatches.length > 0 ? selectedBatches[0] : null;
    setManifestItems((prev) =>
      prev.map((row) => {
        if (row.rowId === selectedVisualizerItem.rowId) {
          const updated = {
            ...row,
            selectedBatches: selectedBatches || [],
            batchNumber: primaryBatch?.batchNumber || row.batchNumber || '',
            expiryDate: primaryBatch?.expiryDate || row.expiryDate || '',
          };
          if (syncedQty !== undefined && syncedQty > 0) {
            if (row.orderQty === '' || row.orderQty === row.transferQty) {
              updated.orderQty = syncedQty;
            }
            updated.transferQty = syncedQty;
          }
          return updated;
        }
        return row;
      })
    );
  };

  // Table Columns
  const columns = useMemo(() => {
    const cols = [
      {
        id: 'srNo',
        header: ({ column }) => (
          <DataGridColumnHeader title="SR." column={column} className="text-[#43474F] font-bold uppercase text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 text-xs font-semibold">{String(row.index + 1).padStart(2, '0')}</span>
        ),
        enableSorting: false,
        size: 32,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader title="ITEM NAME" column={column} className="text-[#43474F] font-bold uppercase text-xs" />
        ),
        cell: ({ row }) => {
          const rowIdentifier = row.original.rowId ?? row.original.id ?? row.original.itemId ?? row.id;
          const isRemarkOpen = Boolean(openRemarkRowIds[String(rowIdentifier)]);
          const hasRemark = Boolean(row.original.remarks && row.original.remarks.trim());

          const batches = Array.isArray(row.original.selectedBatches) ? row.original.selectedBatches : [];
          const totalBatchQty = batches.reduce((sum, b) => sum + (Number(b.quantity) || 0), 0);
          const reqQty = Number(
            row.original.transferQty !== undefined && row.original.transferQty !== ''
              ? row.original.transferQty
              : row.original.orderQty || 0
          );
          const isFulfilled = batches.length > 0 && Math.abs(totalBatchQty - reqQty) < 0.0001;
          const isPartial = batches.length > 0 && !isFulfilled;

          return (
            <div className="flex flex-col gap-1 py-1 max-w-full">
              <div className="inline-flex items-center gap-1.5 max-w-full">
                <button
                  type="button"
                  onClick={() => openBatchVisualizerForItem(row.original)}
                  className="group text-left transition cursor-pointer truncate max-w-full"
                  title="Click to view FIFO Rate Layers & Batches"
                >
                  <span className={`text-xs font-semibold truncate ${isDiscrepancyApprovalMode
                      ? 'text-[#084E92] hover:text-[#063d73] hover:underline'
                      : 'text-[#0F172A] group-hover:text-[#084E92] group-hover:underline'
                    }`}>
                    {row.original.itemName}
                  </span>
                </button>
                {!isDiscrepancyApprovalMode && !isViewOnly && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleRemarkInput(rowIdentifier);
                    }}
                    className={`p-1 rounded-md transition cursor-pointer flex-shrink-0 ${isRemarkOpen
                        ? 'text-[#084E92] bg-blue-50 hover:bg-blue-100 ring-1 ring-blue-200'
                        : hasRemark
                          ? 'text-blue-600 hover:text-blue-700 hover:bg-blue-50'
                          : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                      }`}
                    title={isRemarkOpen ? 'Hide remarks' : hasRemark ? 'Edit remarks' : 'Add remarks'}
                  >
                    <Pencil size={12} className="pointer-events-none" />
                  </button>
                )}
              </div>

              {isRemarkOpen && (
                <div className="mt-0.5">
                  <BufferedTextInput
                    value={row.original.remarks || ''}
                    onChange={(val) => updateItemField(rowIdentifier, 'remarks', val)}
                    formatOnBlur={formatRemarks}
                    placeholder="Item remarks..."
                    className="h-7 w-full max-w-[220px] border border-[#CBD5E1] rounded-md px-2 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 font-normal"
                    autoFocus
                  />
                </div>
              )}

              {!isRemarkOpen && hasRemark && (
                <p
                  onClick={() => !isViewOnly && toggleRemarkInput(rowIdentifier)}
                  title={!isViewOnly ? 'Click to edit remarks' : row.original.remarks}
                  className={`text-[11px] text-gray-500 italic truncate max-w-[240px] mt-0.5 ${!isViewOnly ? 'cursor-pointer hover:text-gray-700' : ''
                    }`}
                >
                  {row.original.remarks}
                </p>
              )}

              {/* Show selected batch information badge if batches are selected, or quick allocation button when batch selection is allowed */}
              {!isReceiveMode && !isDiscrepancyApprovalMode && (
                <div className="flex items-center gap-1 flex-wrap">
                  {batches.length > 0 ? (
                    isFulfilled ? (
                      <button
                        type="button"
                        onClick={() => openBatchVisualizerForItem(row.original)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer shadow-2xs"
                        title={`Selected Batches:\n${batches
                          .map((b) => `${b.batchNumber || `#${b.sourceStockBatchId}`}: ${b.quantity} ${row.original.unit}${b.expiryDate ? ` (Exp: ${b.expiryDate})` : ''}`)
                          .join('\n')}\nClick to edit batch allocation`}
                      >
                        <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
                        <span>{batches.length} {batches.length === 1 ? 'Batch' : 'Batches'} ({totalBatchQty} {row.original.unit})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openBatchVisualizerForItem(row.original)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition cursor-pointer shadow-2xs"
                        title={`Partially allocated: ${totalBatchQty} / ${reqQty} ${row.original.unit}\nClick to complete allocation`}
                      >
                        <AlertTriangle size={11} className="text-amber-600 shrink-0" />
                        <span>{batches.length} {batches.length === 1 ? 'Batch' : 'Batches'} ({totalBatchQty}/{reqQty} {row.original.unit})</span>
                      </button>
                    )
                  ) : canSelectBatches ? (
                    <button
                      type="button"
                      onClick={() => openBatchVisualizerForItem(row.original)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-blue-50/80 text-[#084E92] border border-blue-200 hover:bg-blue-100 transition cursor-pointer shadow-2xs"
                      title="Click to allocate / select batches from FIFO stock"
                    >
                      <Boxes size={11} className="text-[#084E92] shrink-0" />
                      <span>Select Batches</span>
                    </button>
                  ) : null}
                </div>
              )}

              {/* Compact batch cards for read / receive modes */}
              {isReceiveMode && batches.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5 max-w-full">
                  {batches.map((b, bIdx) => {
                    const bNum =
                      b.batchNumber ||
                      b.batchCode ||
                      (b.sourceStockBatchId ? `Batch #${b.sourceStockBatchId}` : `Batch #${bIdx + 1}`);
                    const bQty = b.quantity != null && b.quantity !== '' ? b.quantity : null;
                    const bExp = b.expiryDate ? b.expiryDate : '';
                    return (
                      <div
                        key={b.id || b.sourceStockBatchId || bIdx}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50/80 border border-blue-200/70 text-[10.5px] text-[#084E92] max-w-full flex-wrap leading-tight"
                      >
                        <span className="font-semibold font-mono truncate max-w-[100px]" title={bNum}>
                          {bNum}
                        </span>
                        {bQty != null && (
                          <span className="font-medium text-blue-900 whitespace-nowrap">
                            ({bQty} {row.original.unit})
                          </span>
                        )}
                        {bExp && (
                          <span className="text-[10px] text-gray-500 whitespace-nowrap">
                            · Exp: {bExp}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: isDiscrepancyApprovalMode ? 100 : 220,
      },
      {
        id: 'brand',
        accessorFn: (row) => row.brandName || '',
        header: ({ column }) => (
          <DataGridColumnHeader title="BRAND" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
        ),
        cell: ({ row }) => {
          if (normalizeStockTransferItemType(row.original.itemType) === 'FINISHED_FOOD') {
            return <span className="text-xs text-gray-400">—</span>;
          }
          const brandReadOnly = isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || isViewOnly;
          const sourceOutletId = fromOutlet || (isOutletUser ? effectiveOutletId : '');
          return (
            <div className={brandReadOnly ? '' : 'min-w-[150px]'}>
              <BrandDropdown
                rawMaterialId={row.original.itemId}
                outletId={Number(sourceOutletId) || undefined}
                subOutletId={Number(fromSubOutlet) || undefined}
                value={row.original.brandId}
                savedBrandName={row.original.brandName}
                readOnly={brandReadOnly}
                autoSelectDefault={!brandReadOnly}
                onChange={(brandId, brand) =>
                  setManifestItems((prev) =>
                    prev.map((r) =>
                      r.rowId !== row.original.rowId
                        ? r
                        : r.brandId === brandId
                          ? { ...r, brandName: brand?.name || r.brandName || '' }
                          : {
                            // Brand changed: batches picked earlier belong to the old brand's stock.
                            // Available stock is refetched for the new brand by the per-line stock effect.
                            ...r,
                            brandId,
                            brandName: brand?.name || '',
                            selectedBatches: [],
                            batchNumber: '',
                            expiryDate: '',
                          }
                    )
                  )
                }
              />
            </div>
          );
        },
        enableSorting: false,
        size: isDiscrepancyApprovalMode ? 90 : 150,
      },
      {
        id: 'orderQty',
        accessorFn: (row) => Number(row.orderQty || 0),
        header: ({ column }) => (
          <DataGridColumnHeader
            title={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode ? 'REQ QTY' : 'REQUESTED QTY'}
            column={column}
            className="text-[#43474F] font-bold uppercase text-[11px] truncate"
          />
        ),
        cell: ({ row }) => {
          if (isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode) {
            return (
              <span className="text-xs font-semibold text-gray-800 whitespace-nowrap">
                {row.original.orderQty || row.original.transferQty || '0'} <span className="text-[10.5px] text-gray-500 font-normal">{row.original.unit}</span>
              </span>
            );
          }
          return (
            <div className="flex items-center gap-1.5">
              <BufferedNumberInput
                min="0"
                value={row.original.orderQty}
                onChange={(val) => updateItemField(row.original.rowId, 'orderQty', val)}
                placeholder="0"
                className="h-8.5 w-20 border border-[#E2E8F0] rounded-lg px-2.5 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 font-medium"
              />
              <span className="text-xs text-gray-500 font-medium">{row.original.unit}</span>
            </div>
          );
        },
        enableSorting: false,
        size: isDiscrepancyApprovalMode ? 65 : isReceiveMode || isDispatchMode ? 95 : 120,
      },
    ];

    // Transfer Quantity is shown in Dispatch mode, Receive mode, Discrepancy mode, and Create mode (Hidden in Edit mode)
    if (!isEditMode) {
      cols.push({
        id: 'transferQty',
        accessorFn: (row) => Number(row.transferQty !== undefined && row.transferQty !== '' ? row.transferQty : row.orderQty || 0),
        header: ({ column }) => (
          <DataGridColumnHeader
            title={isReceiveMode || isDiscrepancyApprovalMode ? 'TRANS QTY' : 'TRANSFER QTY'}
            column={column}
            className="text-[#43474F] font-bold uppercase text-[11px] truncate"
          />
        ),
        cell: ({ row }) => {
          if (isReceiveMode || isDiscrepancyApprovalMode) {
            return (
              <span className="text-xs font-semibold text-gray-900 whitespace-nowrap">
                {row.original.transferQty || row.original.orderQty || '0'} <span className="text-[10.5px] text-gray-500 font-normal">{row.original.unit}</span>
              </span>
            );
          }
          const val =
            row.original.transferQty !== undefined && row.original.transferQty !== ''
              ? row.original.transferQty
              : row.original.orderQty || '';
          return (
            <div className="flex items-center gap-1.5">
              <BufferedNumberInput
                min="0"
                value={val}
                onChange={(val) => updateItemField(row.original.rowId, 'transferQty', val)}
                placeholder="0"
                className="h-8.5 w-20 border border-[#E2E8F0] rounded-lg px-2.5 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 font-medium"
              />
              <span className="text-xs text-gray-500 font-medium">{row.original.unit}</span>
            </div>
          );
        },
        enableSorting: false,
        size: isDiscrepancyApprovalMode ? 65 : isReceiveMode ? 95 : 120,
      });
    }

    // Current Stock (shown in non-receive, non-discrepancy modes)
    if (!isReceiveMode && !isDiscrepancyApprovalMode) {
      cols.push({
        id: 'currentStock',
        accessorFn: (row) => Number(row.currentStock || 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="CURRENT STOCK" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
        ),
        cell: ({ row }) => (
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${stockBadgeClass(row.original)}`}>
            {row.original.currentStock !== undefined && row.original.currentStock !== null
              ? Number(row.original.currentStock).toFixed(2)
              : '0.00'}{' '}
            {row.original.unit}
          </span>
        ),
        enableSorting: false,
        size: 95,
      });
    }

    // Add Accepted and Rejected quantity fields in Receive Mode
    if (isReceiveMode) {
      cols.push(
        {
          id: 'acceptedQty',
          accessorFn: (row) => Number(row.acceptedQty || 0),
          header: ({ column }) => (
            <DataGridColumnHeader title="ACCEPTED QTY" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => {
            const maxVal = Number(row.original.transferQty || row.original.orderQty || 0);
            return (
              <div className="flex items-center gap-1.5">
                <BufferedNumberInput
                  min="0"
                  max={maxVal > 0 ? maxVal : undefined}
                  step="any"
                  value={row.original.acceptedQty}
                  onChange={(val) => updateItemField(row.original.rowId, 'acceptedQty', val)}
                  placeholder="0"
                  className="h-8.5 w-20 border border-[#E2E8F0] rounded-lg px-2.5 text-xs font-semibold text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                />
                <span className="text-xs text-gray-500 font-medium">{row.original.unit}</span>
              </div>
            );
          },
          enableSorting: false,
          size: 105,
        },
        {
          id: 'rejectedQty',
          accessorFn: (row) => Number(row.rejectedQty || 0),
          header: ({ column }) => (
            <DataGridColumnHeader title="DAMAGED QTY" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => {
            const maxVal = Number(row.original.transferQty || row.original.orderQty || 0);
            return (
              <div className="flex items-center gap-1.5">
                <BufferedNumberInput
                  min="0"
                  max={maxVal > 0 ? maxVal : undefined}
                  step="any"
                  value={row.original.rejectedQty}
                  onChange={(val) => updateItemField(row.original.rowId, 'rejectedQty', val)}
                  placeholder="0"
                  className="h-8.5 w-20 border border-[#E2E8F0] rounded-lg px-2.5 text-xs font-semibold text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                />
                <span className="text-xs text-gray-500 font-medium">{row.original.unit}</span>
              </div>
            );
          },
          enableSorting: false,
          size: 110,
        }
      );
    }

    // Add Discrepancy Resolution columns in Discrepancy Approval Mode
    if (isDiscrepancyApprovalMode) {
      cols.push(
        {
          id: 'acceptedQty',
          accessorFn: (row) => Number(row.acceptedQty || 0),
          header: ({ column }) => (
            <DataGridColumnHeader title="RCVD QTY" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              {row.original.acceptedQty} <span className="text-[10.5px] text-emerald-600/80 font-normal">{row.original.unit}</span>
            </span>
          ),
          enableSorting: false,
          size: 65,
        },
        {
          id: 'rejectedQty',
          accessorFn: (row) => Number(row.rejectedQty || 0),
          header: ({ column }) => (
            <DataGridColumnHeader title="DMG QTY" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <span className="text-xs font-semibold text-rose-600 whitespace-nowrap">
              {row.original.rejectedQty} <span className="text-[10.5px] text-rose-500/80 font-normal">{row.original.unit}</span>
            </span>
          ),
          enableSorting: false,
          size: 65,
        },
        {
          id: 'shortageQuantity',
          accessorFn: (row) => Number(row.shortageQuantity || 0),
          header: ({ column }) => (
            <DataGridColumnHeader title="SHORT QTY" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
              {row.original.shortageQuantity} <span className="text-[10.5px] text-amber-600/80 font-normal">{row.original.unit}</span>
            </span>
          ),
          enableSorting: false,
          size: 65,
        },
        {
          id: 'discrepancyResolution',
          header: ({ column }) => (
            <DataGridColumnHeader title="RESOLUTION" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <select
              value={row.original.discrepancyResolution || 'SENDER_STOCK'}
              onChange={(e) => updateItemField(row.original.rowId, 'discrepancyResolution', e.target.value)}
              className="h-8.5 w-full min-w-0 border border-[#E2E8F0] rounded-lg px-1.5 text-xs font-semibold text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 cursor-pointer"
            >
              <option value="SENDER_STOCK">Add in Source Outlet Stock</option>
              <option value="RECEIVER_STOCK">Add in Destination Outlet Stock</option>
              <option value="MISCELLANEOUS_SHORTAGE">Mark as Miscellaneous Shortage</option>
            </select>
          ),
          enableSorting: false,
          size: 135,
        },
        {
          id: 'reasonCategory',
          header: ({ column }) => (
            <DataGridColumnHeader title="REASON *" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <BufferedTextInput
              value={row.original.reasonCategory || ''}
              onChange={(val) => updateItemField(row.original.rowId, 'reasonCategory', val)}
              formatOnBlur={formatRemarks}
              placeholder="Mandatory reason..."
              title={row.original.reasonCategory || 'Mandatory reason...'}
              className="h-8.5 w-full min-w-0 border border-[#E2E8F0] rounded-lg px-2 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 font-medium"
            />
          ),
          enableSorting: false,
          size: 180,
        },
        {
          id: 'discrepancyRemarks',
          header: ({ column }) => (
            <DataGridColumnHeader title="REMARKS" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
          ),
          cell: ({ row }) => (
            <BufferedTextInput
              value={row.original.discrepancyRemarks || ''}
              onChange={(val) => updateItemField(row.original.rowId, 'discrepancyRemarks', val)}
              formatOnBlur={formatRemarks}
              placeholder="Remarks..."
              title={row.original.discrepancyRemarks || 'Remarks...'}
              className="h-8.5 w-full min-w-0 border border-[#E2E8F0] rounded-lg px-2 text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 font-normal"
            />
          ),
          enableSorting: false,
          size: 180,
        }
      );
    }

    const showPlanCol =
      referenceType === 'LEFTOVER_TRANSFER' ||
      transferMeta.itemType === 'FINISHED_FOOD' ||
      manifestItems.some(
        (m) =>
          normalizeStockTransferItemType(m.itemType) === 'FINISHED_FOOD' ||
          Boolean(m.sourceProductionPlanCode)
      );

    if (showPlanCol && (isReceiveMode || isDispatchMode || isViewOnly)) {
      cols.push({
        id: 'sourceProductionPlanCode',
        accessorFn: (row) => row.sourceProductionPlanCode || '',
        header: ({ column }) => (
          <DataGridColumnHeader title="SOURCE PLAN" column={column} className="text-[#43474F] font-bold uppercase text-[11px] truncate" />
        ),
        cell: ({ row }) =>
          row.original.sourceProductionPlanCode ? (
            <span className="font-mono text-xs font-semibold text-gray-800 whitespace-nowrap">
              {row.original.sourceProductionPlanCode}
            </span>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          ),
        enableSorting: false,
        size: 120,
      });
    }

    // Normal Request mode action column (Delete item) in Create & Edit modes
    if (!isReceiveMode && !isDispatchMode && !isDiscrepancyApprovalMode && !isViewOnly) {
      cols.push({
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTION" column={column} className="text-[#43474F] font-bold uppercase text-xs" />
        ),
        cell: ({ row }) => {
          const rowIdentifier = row.original.rowId ?? row.original.id ?? row.original.itemId ?? row.id;
          return (
            <button
              type="button"
              onClick={() => handleRemoveItem(rowIdentifier)}
              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer"
              title="Delete item"
            >
              <Trash2 size={16} />
            </button>
          );
        },
        enableSorting: false,
        size: 45,
      });
    }

    return cols;
  }, [
    isReceiveMode,
    isDispatchMode,
    isDiscrepancyApprovalMode,
    isEditMode,
    isViewOnly,
    openBatchVisualizerForItem,
    fromOutlet,
    fromSubOutlet,
    toOutlet,
    isOutletUser,
    effectiveOutletId,
    updateItemField,
    stockBadgeClass,
    handleRemoveItem,
    openRemarkRowIds,
    toggleRemarkInput,
    canSelectBatches,
    referenceType,
    transferMeta.itemType,
    manifestItems,
  ]);

  const table = useReactTable({
    data: manifestItems,
    columns,
    getRowId: (row) => String(row.rowId || row.id),
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const getPageTitle = () => {
    if (isDiscrepancyApprovalMode) return 'Area Manager Discrepancy Approval';
    if (isReceiveMode) return 'Receive & Verify Stock Transfer';
    if (isDispatchMode) return 'Approve & Dispatch Stock Transfer';
    if (isEditMode) return 'Edit Stock Transfer Request';
    if (isFinishedFoodTransfer) return 'New Leftover / Finished Food Transfer Request';
    return 'New Stock Transfer Request';
  };

  if (!isAllowed) {
    return (
      <AccessDenied
        pageTitle={
          isDiscrepancyApprovalMode
            ? 'STR Discrepancy Approval'
            : isReceiveMode
              ? 'Stock Transfer Request Received'
              : isDispatchMode
                ? 'STR Approval'
                : isEditMode
                  ? 'Stock Transfer Request'
                  : 'Stock Transfer Request'
        }
      />
    );
  }

  return (
    <Container width="fluid" className="w-full max-w-full overflow-x-hidden px-2 sm:px-4 lg:px-6">
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Page Header */}
        <PageHeader
          title={getPageTitle()}
          description=''
          actions={
            <button
              type="button"
              onClick={() =>
                navigate(
                  location.state?.from ||
                    (isDiscrepancyApprovalMode
                      ? '/inventory/str-discrepancy-approval'
                      : isReceiveMode
                      ? '/inventory/transfer-receive-requests'
                      : isDispatchMode || location.state?.fromApproval || location.pathname.includes('str-approval')
                      ? '/inventory/str-approval'
                      : '/inventory/stock-transfer')
                )
              }
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-sm cursor-pointer"
            >
              <ArrowLeft size={14} />
              Back to List
            </button>
          }
        />

        {loadingInitialData || scopeLoading ? (
          <div className="flex flex-col items-center justify-center py-24 bg-white border border-[#E2E8F0] rounded-2xl shadow-sm">
            <Loader2 className="w-9 h-9 animate-spin text-[#084E92] mb-3" />
            <p className="text-sm font-semibold text-gray-700">Loading transfer request data...</p>
          </div>
        ) : (
          <>
            {/* Header Form Card */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-sm space-y-5">
              {(referenceType === 'LEFTOVER_TRANSFER' ||
                transferMeta.itemType === 'FINISHED_FOOD' ||
                transferMeta.originatingShiftsSummary ||
                transferMeta.originatingMealTypeName) && (
                <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs">
                  {referenceType === 'LEFTOVER_TRANSFER' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      Leftover Transfer
                    </span>
                  )}
                  {(transferMeta.originatingShiftsSummary || transferMeta.originatingMealTypeName) && (
                    <div className="flex items-center gap-1.5 text-[#084E92]">
                      <span className="font-semibold text-gray-600">Originating Shift:</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white text-[#084E92] border border-blue-200">
                        {transferMeta.originatingShiftsSummary || transferMeta.originatingMealTypeName}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {/* Row 0: Company for Group Users */}
              {isGroupUser && (
                <div className="max-w-sm pb-1">
                  <label className="text-xs font-semibold text-gray-700">
                    Company <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={companyOptions}
                    value={selectedCompany}
                    onChange={(e) => handleCompanyChange(e.target.value)}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || companiesLoading}
                    placeholder={companiesLoading ? 'Loading companies...' : 'Select company'}
                  />
                </div>
              )}

              {/* Row 1 & 2: Units & Locations (3 Columns per Row) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {/* From Unit */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    From Unit {!isOutletUser && <span className="text-red-500">*</span>}
                  </label>
                  {isOutletUser ? (
                    <div className="h-10 mt-1.5 px-3.5 flex items-center rounded-xl bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-700">
                      {scopeUnits?.find((u) => String(u.id) === String(effectiveOutletId))?.name ||
                        units?.find((u) => String(u.id) === String(effectiveOutletId))?.name ||
                        'Current Unit'}
                    </div>
                  ) : (
                    <SearchableSelect
                      className="mt-1.5"
                      options={outletOptions}
                      value={fromOutlet}
                      onChange={(e) => handleFromOutletChange(e.target.value)}
                      disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || (isGroupUser && !selectedCompany)}
                      placeholder={
                        isGroupUser && !selectedCompany
                          ? 'Select company first'
                          : unitsLoading
                            ? 'Loading units...'
                            : 'Select unit'
                      }
                    />
                  )}
                </div>

                {/* From Sub-Unit / Location */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    From Sub-Unit {isFromSubUnitRequired ? (
                      <span className="text-red-500">*</span>
                    ) : (
                      <span className="text-[10px] text-gray-400 font-normal ml-1">(Optional)</span>
                    )}
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={fromSubOutletOptions}
                    value={fromSubOutlet}
                    onChange={(e) => handleFromSubOutletChange(e.target.value)}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || (!isOutletUser && !fromOutlet) || subUnitsLoading}
                    placeholder={
                      !isOutletUser && !fromOutlet
                        ? 'Select unit first'
                        : subUnitsLoading
                          ? 'Loading sub-units...'
                          : fromSubOutletOptions.length === 0
                            ? 'No sub-units available'
                            : isFromSubUnitRequired
                              ? 'Select sub-unit (Mandatory if To empty)'
                              : 'Select sub-unit'
                    }
                  />
                </div>

                {/* From Sub-Location */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    From Sub-Location <span className="text-[10px] text-gray-400 font-normal ml-1">(Optional)</span>
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={fromSubLocationOptions}
                    value={fromSubLocation}
                    onChange={(e) => setFromSubLocation(e.target.value)}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || !fromSubOutlet || fromSubLocationsLoading}
                    placeholder={
                      !fromSubOutlet
                        ? 'Select sub-unit first'
                        : fromSubLocationsLoading
                          ? 'Loading sub-locations...'
                          : fromSubLocations.length === 0
                            ? 'None available'
                            : 'Select sub-location'
                    }
                  />
                </div>

                {/* To Unit */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    To Unit <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={toOutletOptions}
                    value={toOutlet}
                    onChange={(e) => {
                      setToOutlet(e.target.value);
                      setToSubOutlet('');
                      setToSubLocation('');
                      setToSubLocationName('');
                    }}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || (isGroupUser && !selectedCompany)}
                    placeholder={
                      isGroupUser && !selectedCompany
                        ? 'Select company first'
                        : unitsLoading
                          ? 'Loading units...'
                          : 'Select unit'
                    }
                  />
                </div>

                {/* To Sub-Unit / Location */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    To Sub-Unit {isToSubUnitRequired ? (
                      <span className="text-red-500">*</span>
                    ) : (
                      <span className="text-[10px] text-gray-400 font-normal ml-1">(Optional)</span>
                    )}
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={toSubOutletOptions}
                    value={toSubOutlet}
                    onChange={(e) => {
                      setToSubOutlet(e.target.value);
                      setToSubLocation('');
                      setToSubLocationName('');
                    }}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || !toOutlet || subUnitsLoading}
                    placeholder={
                      !toOutlet
                        ? 'Select unit first'
                        : subUnitsLoading
                          ? 'Loading sub-units...'
                          : toSubOutletOptions.length === 0
                            ? 'No sub-units available'
                            : isToSubUnitRequired
                              ? 'Select sub-unit (Mandatory if From empty)'
                              : 'Select sub-unit'
                    }
                  />
                </div>

                {/* To Sub-Location */}
                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    To Sub-Location <span className="text-[10px] text-gray-400 font-normal ml-1">(Optional)</span>
                  </label>
                  <SearchableSelect
                    className="mt-1.5"
                    options={toSubLocationOptions}
                    value={toSubLocation}
                    onChange={(e) => setToSubLocation(e.target.value)}
                    disabled={isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode || !toSubOutlet || toSubLocationsLoading}
                    placeholder={
                      !toSubOutlet
                        ? 'Select sub-unit first'
                        : toSubLocationsLoading
                          ? 'Loading sub-locations...'
                          : toSubLocations.length === 0
                            ? 'None available'
                            : 'Select sub-location'
                    }
                  />
                </div>
              </div>

              {/* Intra-Unit Transfer Notice */}
              {isSameUnit && (
                <div className="mt-2.5 px-4 py-2.5 rounded-xl bg-blue-50/80 border border-blue-200/80 flex items-center gap-2 text-xs text-[#084E92]">
                  <CheckCircle2 size={15} className="shrink-0 text-[#084E92]" />
                  <span>
                    {hasIntraSubUnit ? (
                      <>
                        <strong>Intra-Unit Direct Transfer:</strong> Source and destination units are the same. Approval is not required; this transfer will be dispatched directly{toSubOutlet ? ' to the destination sub-unit' : ' to the destination unit'}.
                      </>
                    ) : (
                      <>
                        <strong>Intra-Unit Transfer:</strong> Source and destination units are the same. Selecting either <strong>From Sub-Unit</strong> or <strong>To Sub-Unit</strong> is mandatory.
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Row 2: Common Vehicle & Driver Details + Remarks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-gray-100">
                <div>
                  <label className="text-xs font-semibold text-gray-700">Vehicle Number</label>
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. GJ-01-AB-1234"
                    disabled={isReceiveMode || isDiscrepancyApprovalMode}
                    className="h-10 w-full mt-1.5 border border-[#E2E8F0] rounded-xl px-3.5 text-xs outline-none bg-white focus:border-[#2952E3] disabled:bg-gray-50 uppercase"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700">Driver Name</label>
                  <input
                    type="text"
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="Driver full name"
                    disabled={isReceiveMode || isDiscrepancyApprovalMode}
                    className="h-10 w-full mt-1.5 border border-[#E2E8F0] rounded-xl px-3.5 text-xs outline-none bg-white focus:border-[#2952E3] disabled:bg-gray-50"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700">Driver Contact</label>
                  <input
                    type="tel"
                    value={driverContact}
                    maxLength={10}
                    onChange={(e) => setDriverContact(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile number"
                    disabled={isReceiveMode || isDiscrepancyApprovalMode}
                    className="h-10 w-full mt-1.5 border border-[#E2E8F0] rounded-xl px-3.5 text-xs outline-none bg-white focus:border-[#2952E3] disabled:bg-gray-50"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700">
                    Remarks {isReceiveMode && <span className="text-red-500">*</span>}
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    onBlur={() => setRemarks((prev) => formatRemarks(prev))}
                    placeholder={
                      isDiscrepancyApprovalMode
                        ? 'Area Manager overall remarks/notes...'
                        : isReceiveMode
                          ? 'Mandatory reason/remarks for acceptance or rejection...'
                          : 'Notes or transport reference...'
                    }
                    disabled={isViewOnly}
                    className="h-10 w-full mt-1.5 border border-[#E2E8F0] rounded-xl px-3.5 text-xs outline-none bg-white focus:border-[#2952E3] disabled:bg-gray-50"
                  />
                </div>
              </div>
            </div>

            {/* Item Selection Card (Visible only when creating a new transfer request) */}
            {!transferIdParam && !isReceiveMode && !isDispatchMode && !isDiscrepancyApprovalMode && (
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <RawMaterialSearchPicker
                    items={items}
                    alreadyAddedIds={manifestItems.map((r) => r.itemId)}
                    onSelect={handleAddItem}
                    loading={itemsLoading}
                    disabled={itemsLoading || (!isOutletUser && !fromOutlet) || (isGroupUser && !selectedCompany)}
                    placeholder={
                      isGroupUser && !selectedCompany
                        ? 'Please select Company first...'
                        : !isOutletUser && !fromOutlet
                            ? 'Please select From Unit first...'
                          : itemsLoading
                            ? 'Loading items...'
                            : 'Search & select item to transfer by name or code...'
                    }
                    label={isFinishedFoodTransfer ? 'Add Finished Food / Leftover Item' : 'Add Raw Material Item'}
                    isSticky={false}
                  />

                  <div className="flex items-center gap-2 shrink-0 sm:self-end pb-1.5">
                    <span className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs text-[#084E92] font-semibold bg-[#EEF4FE]">
                      <Boxes size={14} />
                      Items Added: {manifestItems.length} {manifestItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Transfer Manifest Items Table Card */}
            <div className="w-full border border-[#E2E8F0] rounded-2xl bg-white shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] bg-white">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#EEF2FE] text-[#2952E3] flex items-center justify-center">
                    <FileText size={16} />
                  </div>
                  <div>
                    <span className="font-bold text-[#0F172A] text-sm block">Transfer Manifest Items</span>
                  </div>
                </div>
                <span className="text-xs font-semibold text-gray-500">
                  Total Items: <strong className="text-[#0F172A]">{manifestItems.length} Distinct Items</strong>
                </span>
              </div>

              <DataGrid
                table={table}
                recordCount={manifestItems.length}
                className="rounded-none border-0"
                tableLayout={{
                  dense: true,
                  width: 'auto',
                  cellBorder: true,
                  headerBorder: true,
                  rowBorder: true,
                }}
                tableClassNames={{
                  base: 'w-full',
                  headerRow: '[&>th]:px-2 [&>th]:whitespace-nowrap',
                  bodyRow: '[&>td]:px-2',
                }}
              >
                <Card className="rounded-none border-0 shadow-none">
                  <CardTable className="w-full overflow-x-hidden">
                    <DataGridTable />
                  </CardTable>
                  <CardFooter className="bg-[#F8FAFC] border-t border-[#E2E8F0] rounded-b-2xl flex items-center justify-end py-3">
                    <DataGridPagination />
                  </CardFooter>
                </Card>
              </DataGrid>
            </div>

            {/* Bottom Actions Bar */}
            <div className="flex items-center justify-end gap-3 pt-2">
              {isDiscrepancyApprovalMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/inventory/str-discrepancy-approval')}
                    className="px-5 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResolveDiscrepancy}
                    disabled={submitting}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-md hover:bg-emerald-700 transition disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    Resolve & Approve Discrepancy
                  </button>
                </>
              ) : isReceiveMode ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenRejectModal}
                    disabled={submitting}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-[#F0B4BC] text-[#C0293D] hover:bg-[#FBEAEC] transition shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={15} />
                    Reject Stock Transfer
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptTransfer}
                    disabled={submitting}
                    className="flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#14804A] text-white text-xs font-semibold hover:bg-[#106b3d] transition cursor-pointer shadow-md disabled:opacity-50"
                  >
                    {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    Accept Stock Transfer
                  </button>
                </>
              ) : isEditMode ? (
                <button
                  type="button"
                  onClick={handleSaveTransferRequest}
                  disabled={submitting}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#073e77] transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  {isDirectDispatch ? 'Direct Dispatch' : 'Update Request'}
                </button>
              ) : isDispatchMode ? (
                <>
                  <button
                    type="button"
                    onClick={handleSaveTransferRequest}
                    disabled={submitting}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#CBD5E1] bg-white text-gray-700 text-xs font-semibold shadow-sm hover:bg-gray-50 transition disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitTransfer}
                    disabled={submitting}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#073e77] transition disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                    Confirm & Dispatch
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveTransferRequest}
                  disabled={submitting}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#073e77] transition disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  {isDirectDispatch ? 'Direct Dispatch' : 'Save Request'}
                </button>
              )}
            </div>
          </>
        )}

        {/* Reject Confirmation & Reason Modal */}
        <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <XCircle size={22} />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">Reject Stock Transfer</DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    Confirm rejection of this stock transfer
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="py-3 space-y-4 text-xs">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Reason for Rejection <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  onBlur={() => setRejectionReason((prev) => formatRemarks(prev))}
                  placeholder="Please enter the reason for rejecting this stock transfer..."
                  className="w-full text-xs p-3 border border-gray-200 rounded-xl outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition resize-none text-gray-800"
                  disabled={submitting}
                />
              </div>
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={submitting || !rejectionReason.trim()}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition shadow-sm cursor-pointer disabled:opacity-50"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                Confirm Rejection
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirmation Dialog for Location / Company Change */}
        <Dialog open={Boolean(pendingOrgChange)} onOpenChange={(open) => !open && handleCancelOrgChange()}>
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">
                    {pendingOrgChange?.type === 'company' ? 'Change Company?' : 'Change Source Location?'}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    {pendingOrgChange?.type === 'company'
                      ? 'Resetting outlets and manifest items'
                      : 'Updating stock levels for manifest items'}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {pendingOrgChange?.type === 'company' ? (
              <div className="py-2 text-xs text-gray-600 leading-relaxed">
                Changing the company to <strong className="text-gray-900">{pendingOrgChange?.targetName}</strong> will clear the selected outlets and reset the <strong className="text-gray-900">{manifestItems.length} item{manifestItems.length > 1 ? 's' : ''}</strong> in your transfer manifest. Do you want to proceed?
              </div>
            ) : (
              <div className="py-2 text-xs text-gray-600 leading-relaxed">
                Changing the source location to <strong className="text-gray-900">{pendingOrgChange?.targetName}</strong> will recalculate and update the current available stock for the <strong className="text-gray-900">{manifestItems.length} item{manifestItems.length > 1 ? 's' : ''}</strong> in your transfer manifest. Do you want to proceed?
              </div>
            )}
            <DialogFooter className="flex items-center justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={handleCancelOrgChange}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmOrgChange}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#073e77] rounded-xl transition shadow-sm cursor-pointer"
              >
                {pendingOrgChange?.type === 'company' ? 'Proceed & Reset' : 'Proceed & Update Stock'}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Single Unified FIFO Batch Flow & Batch Selection Modal */}
        {selectedVisualizerItem && (
          <FifoBatchVisualizerModal
            isOpen={visualizerModalOpen}
            onClose={() => {
              setVisualizerModalOpen(false);
              setSelectedVisualizerItem(null);
            }}
            item={selectedVisualizerItem}
            transferItemId={
              isReceiveMode || isDispatchMode || isDiscrepancyApprovalMode
                ? selectedVisualizerItem.transferItemId || (selectedVisualizerItem.id && selectedVisualizerItem.id !== selectedVisualizerItem.itemId ? selectedVisualizerItem.id : undefined)
                : undefined
            }
            itemId={Number(selectedVisualizerItem.itemId || selectedVisualizerItem.rawMaterialId || selectedVisualizerItem.id)}
            itemType={selectedVisualizerItem.itemType || 'RAW_MATERIAL'}
            unitId={selectedVisualizerItem.unitId ? Number(selectedVisualizerItem.unitId) : undefined}
            fromOrganizationId={selectedVisualizerItem.fromOrganizationId || (fromOutlet ? Number(fromOutlet) : undefined)}
            fromSubOutletId={selectedVisualizerItem.fromSubOutletId || (fromSubOutlet ? Number(fromSubOutlet) : undefined)}
            fromSubLocationId={selectedVisualizerItem.fromSubLocationId || (fromSubLocation ? Number(fromSubLocation) : undefined)}
            toOrganizationId={selectedVisualizerItem.toOrganizationId || (toOutlet ? Number(toOutlet) : undefined)}
            toSubOutletId={selectedVisualizerItem.toSubOutletId || (toSubOutlet ? Number(toSubOutlet) : undefined)}
            toSubLocationId={selectedVisualizerItem.toSubLocationId || (toSubLocation ? Number(toSubLocation) : undefined)}
            brandId={toBrandIdPayload(selectedVisualizerItem.brandId) ?? undefined}
            itemName={selectedVisualizerItem.itemName}
            fromOutletName={selectedVisualizerItem.fromOutletName}
            toOutletName={selectedVisualizerItem.toOutletName}
            transferQty={selectedVisualizerItem.transferQty !== '' && selectedVisualizerItem.transferQty != null ? Number(selectedVisualizerItem.transferQty) : selectedVisualizerItem.orderQty != null ? Number(selectedVisualizerItem.orderQty) : 0}
            unit={selectedVisualizerItem.unit || 'kg'}
            viewOnly={!canSelectBatches}
            isSelectionMode={canSelectBatches}
            onSaveBatches={canSelectBatches ? handleSaveItemBatches : undefined}
          />
        )}
      </div>
    </Container>
  );
};

export default StockTransferRequest;