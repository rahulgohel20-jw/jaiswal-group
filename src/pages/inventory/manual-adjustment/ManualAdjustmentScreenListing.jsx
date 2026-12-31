import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Search,
  ChevronRight,
  Eye,
  Plus,
  Filter,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Layers,
  Send,
} from 'lucide-react';
import { notify } from '@/utils/toast';
import { Card, CardTable, CardFooter } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { Link, useNavigate } from 'react-router';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import {
  getAdjustmentList,
  postAdjustment,
  postBulkAdjustment,
  cancelAdjustment,
} from '@/services/apiServices';
import { OrgTypes } from '@/constants/orgTypes';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { usePagePermissions } from '@/utils/permissions';
import { formatRemarks } from '@/utils/textUtils';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { SearchBar } from '@/components/common/SearchBar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

/* Helper to safely extract string from SearchableSelect event or string */
const extractValue = (e) => {
  if (e && typeof e === 'object' && e.target) {
    return e.target.value !== undefined ? String(e.target.value) : '';
  }
  return e !== undefined && e !== null ? String(e) : '';
};

/* ---------- Badges & UI helpers (Matching PurchaseRequisitionList) ---------- */

const STATUS_TEXT_COLORS = {
  DRAFT: 'text-gray-700',
  Draft: 'text-gray-700',
  POSTED: 'text-emerald-700',
  Posted: 'text-emerald-700',
  CANCELLED: 'text-rose-600',
  Cancelled: 'text-rose-600',
  CANCELED: 'text-rose-600',
};

const StatusBadge = ({ status = 'DRAFT' }) => {
  const raw = String(status || 'DRAFT').toUpperCase();
  const displayLabel =
    raw === 'DRAFT'
      ? 'Draft'
      : raw === 'POSTED'
      ? 'Posted'
      : raw === 'CANCELLED' || raw === 'CANCELED'
      ? 'Cancelled'
      : status;
  const color = STATUS_TEXT_COLORS[raw] || 'text-gray-700';

  return (
    <span className={`font-semibold text-xs whitespace-nowrap ${color}`}>
      {displayLabel}
    </span>
  );
};

const TruncatedCell = ({
  value,
  widthClass = 'max-w-[180px]',
  className = 'text-xs text-gray-800 font-medium',
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value}
  </span>
);

const UNIT_SYMBOL_MAP = {
  KILOGRAM: 'KG',
  KILOGRAMS: 'KG',
  KG: 'KG',
  GRAM: 'GM',
  GRAMS: 'GM',
  G: 'GM',
  LITRE: 'LTR',
  LITRES: 'LTR',
  LITER: 'LTR',
  LITERS: 'LTR',
  LTR: 'LTR',
  PIECES: 'PCS',
  PIECE: 'PCS',
  PCS: 'PCS',
  BOX: 'BOX',
  BOXES: 'BOX',
  METER: 'MTR',
  METERS: 'MTR',
  MTR: 'MTR',
  MT: 'MT',
};

const UnitBadge = ({ unit, symbol }) => {
  const raw = String(symbol || unit || '').trim();
  const key = raw.toUpperCase();
  const display = UNIT_SYMBOL_MAP[key] || (raw.length > 6 ? raw.slice(0, 5) : raw) || '—';

  return (
    <span
      title={raw}
      className="text-xs font-semibold text-gray-700 uppercase whitespace-nowrap block truncate"
    >
      {display}
    </span>
  );
};

/* Date timestamp parser for accurate ascending/descending date sorting */
const parseDateToTimestamp = (dateStr) => {
  if (!dateStr || dateStr === '—') return 0;
  if (/^\d{2}\/\d{2}\/\d{4}/.test(dateStr)) {
    const parts = dateStr.split('/');
    return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0])).getTime() || 0;
  }
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? 0 : t;
};

/* Single unified adjustment delta cell without background box */
const AdjustmentDeltaCell = ({ delta }) => {
  if (delta === null || delta === undefined || isNaN(delta)) {
    return <span className="text-gray-400 text-xs font-medium">—</span>;
  }
  const num = Number(delta);
  const formatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (num > 0) {
    return (
      <span className="text-xs font-semibold text-emerald-600 whitespace-nowrap tabular-nums">
        {formatted}
      </span>
    );
  }
  if (num < 0) {
    return (
      <span className="text-xs font-semibold text-rose-600 whitespace-nowrap tabular-nums">
        {formatted}
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-gray-500 whitespace-nowrap tabular-nums">
      0.00
    </span>
  );
};

const PAGE_SIZE = 10;

const ManualAdjustmentScreenListing = () => {
  const navigate = useNavigate();

  // Permissions
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Closing Stock');

  // Role Scoping
  const {
    loading: scopeLoading,
    error: scopeError,
    retry: retryScope,
    isMultiCompanyMode,
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    units: scopeUnits,
    effectiveOutletId,
    effectiveOutletIds,
    selectedCompanyIds,
    getSubOutlets,
  } = useOrgScope();

  // Filter States
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [selectedSubOutletId, setSelectedSubOutletId] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [totalRecords, setTotalRecords] = useState(0);

  // Auxiliary dropdown data
  const [allOutlets, setAllOutlets] = useState([]);
  const [subUnits, setSubUnits] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [subUnitsLoading, setSubUnitsLoading] = useState(false);

  // Table Data & Loading
  const [adjustments, setAdjustments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [postingId, setPostingId] = useState(null);
  const [bulkPosting, setBulkPosting] = useState(false);

  // Selection state for draft bulk operations
  const [selectedRowIds, setSelectedRowIds] = useState([]);

  // Cancellation Modal state
  const [cancellingItem, setCancellingItem] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Auto-set Outlet for Outlet User once scope is resolved
  useEffect(() => {
    if (!scopeLoading) {
      if (isOutletUser) {
        const orgId = effectiveOutletId || getOrgIdFromToken();
        if (orgId) {
          setSelectedOutletId(String(orgId));
        }
      } else {
        setSelectedOutletId('');
        setSelectedSubOutletId('');
      }
    }
  }, [isOutletUser, effectiveOutletId, scopeLoading]);

  /* 1. Outlets from scope */
  useEffect(() => {
    if (Array.isArray(scopeUnits)) {
      setAllOutlets(
        scopeUnits.map((o) => ({
          id: o.id,
          name: o.name || `Outlet #${o.id}`,
          code: o.code || '',
        }))
      );
      setUnitsLoading(false);
    }
  }, [scopeUnits]);

  /* 2. Sub-Outlets from scope */
  useEffect(() => {
    const list = getSubOutlets(selectedOutletId || effectiveOutletId);
    const mapped = (Array.isArray(list) ? list : []).map((item) => ({
      id: item.id,
      name: item.subOutletName || item.name || `Sub-Outlet #${item.id}`,
      code: item.subOutletCode || item.code || '',
      organizationId: item.organizationId ?? item.outletId ?? item.outlet?.id,
      status: item.status || (item.isActive !== false ? 'active' : 'inactive'),
    }));
    setSubUnits(mapped);
    setSubUnitsLoading(false);
  }, [selectedOutletId, effectiveOutletId, getSubOutlets]);

  /* Outlet Options based on Role Scope */
  const outletOptions = useMemo(() => {
    if (isCompanyUser) {
      return (scopeUnits || []).map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    if (scopeUnits && scopeUnits.length > 0) {
      return scopeUnits.map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    return allOutlets.map((unit) => ({
      value: String(unit.id),
      label: `${unit.name}${unit.code ? ` (${unit.code})` : ''}`,
    }));
  }, [isCompanyUser, scopeUnits, allOutlets]);

  /* Sub-Outlet Options based on active Outlet */
  const subOutletOptions = useMemo(() => {
    const targetOutletId = isOutletUser
      ? String(effectiveOutletId || getOrgIdFromToken() || selectedOutletId)
      : String(selectedOutletId);

    if (!targetOutletId) return [];

    return subUnits
      .filter(
        (sub) =>
          sub.status === 'active' &&
          String(sub.organizationId) === String(targetOutletId)
      )
      .map((sub) => ({
        value: String(sub.id),
        label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
      }));
  }, [subUnits, selectedOutletId, isOutletUser, effectiveOutletId]);

  /* 3. Fetch Adjustment List from API */
  const fetchAdjustments = useCallback(async () => {
    if (scopeLoading || scopeError) return;

    const activeOrgId = isOutletUser
      ? (effectiveOutletId || getOrgIdFromToken() || selectedOutletId)
      : isMultiCompanyMode && !selectedOutletId
      ? effectiveOutletIds
      : selectedOutletId;

    setLoading(true);
    setError(null);
    try {
      const params = {
        page: pagination.pageIndex,
        size: pagination.pageSize,
      };
      if (activeOrgId) params.organizationId = Array.isArray(activeOrgId) ? activeOrgId : Number(activeOrgId);
      if (selectedSubOutletId) {
        params.subOutletId = Number(selectedSubOutletId);
        params.suboutletId = Number(selectedSubOutletId);
      }
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (search.trim()) params.search = search.trim();

      const res = await getAdjustmentList(params);
      const rawData = res?.data?.data ?? res?.data;
      const list = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.content)
        ? rawData.content
        : Array.isArray(rawData?.list)
        ? rawData.list
        : [];

      const total =
        rawData?.totalElements ??
        rawData?.total ??
        (Array.isArray(rawData) ? rawData.length : list.length);
      setTotalRecords(total);

      // Parse records based on swagger / backend schema
      const mapped = list.map((item, idx) => {
        const actual = Number(
          item.currentStock ??
          item.actualStock ??
          item.previousStock ??
          item.opbStock ??
          0
        );
        const rawQty = Number(
          item.adjustmentQuantity ??
          item.quantity ??
          0
        );
        const adjTypeStr = String(item.adjustmentType || '').trim().toUpperCase();
        const isDeduction =
          adjTypeStr === 'DEDUCTION' ||
          adjTypeStr === 'SUBTRACTION' ||
          adjTypeStr === 'DECREASE' ||
          rawQty < 0;

        const delta = isDeduction ? -Math.abs(rawQty) : Math.abs(rawQty);

        const physical = Number(
          item.afterAdjustmentStock ??
          item.physicalStock ??
          (actual != null ? actual + delta : delta)
        );

        return {
          id: item.id || idx + 1,
          adjustmentCode: item.adjustmentCode || `ADJ-${item.id || idx + 1}`,
          adjustmentDate:
            item.adjustmentDate ||
            item.manageDate ||
            item.createdAt?.slice(0, 10) ||
            '—',
          organizationId: item.organizationId,
          organizationName: item.organizationName || '',
          organizationCode: item.organizationCode || '',
          subOutletId: item.subOutletId,
          subOutletName: item.subOutletName || '',
          subLocationId: item.subLocationId || item.subLocation?.id || null,
          subLocationName:
            item.subLocationName ||
            item.subLocation?.subLocationName ||
            item.subLocation?.locationName ||
            item.subLocation?.name ||
            '',
          itemType: item.itemType || 'RAW_MATERIAL',
          itemId: item.itemId || item.id,
          itemName: item.itemName || `Item #${item.itemId || item.id || idx + 1}`,
          sku: item.sku || item.itemCode || '',
          unit: item.unitName || item.unitSymbol || item.unit || 'Units',
          unitSymbol: item.unitSymbol || '',
          adjustmentType: isDeduction ? 'DEDUCTION' : 'ADDITION',
          quantity: Math.abs(rawQty),
          actualStock: actual,
          currentStock: actual,
          physicalStock: physical,
          afterAdjustmentStock: physical,
          adjustmentQuantity: delta,
          rawAdjustmentQuantity: Math.abs(rawQty),
          status: String(item.status || 'DRAFT').toUpperCase(),
          remarks: item.remarks || item.reason || '—',
          unitRate: Number(item.unitRate || 0),
          totalAmount: Number(item.totalAmount || 0),
          createdAt: item.createdAt || '',
          createdBy: item.createdBy || null,
          createdByName: item.createdByName || '',
          updatedAt: item.updatedAt || '',
          updatedBy: item.updatedBy || null,
          updatedByName: item.updatedByName || '',
        };
      });

      setAdjustments(mapped);
    } catch (err) {
      console.warn('Could not fetch live adjustments from API:', err);
      setError(err?.response?.data?.message || err?.message || 'Failed to load adjustments');
      setAdjustments([]);
    } finally {
      setLoading(false);
    }
  }, [
    scopeLoading,
    scopeError,
    pagination.pageIndex,
    pagination.pageSize,
    selectedOutletId,
    selectedSubOutletId,
    statusFilter,
    search,
    isOutletUser,
    effectiveOutletId,
    isMultiCompanyMode,
    effectiveOutletIds,
    selectedCompanyIds,
  ]);

  useEffect(() => {
    if (!scopeLoading && !scopeError) {
      fetchAdjustments();
    }
  }, [fetchAdjustments, scopeLoading, scopeError]);

  /* Filter adjustments locally for responsive search & status matching */
  const filteredAdjustments = useMemo(() => {
    return adjustments.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) {
        return false;
      }
      if (selectedSubOutletId && String(row.subOutletId) !== String(selectedSubOutletId)) {
        return false;
      }
      const term = search.trim().toLowerCase();
      if (!term) return true;
      return (
        row.itemName?.toLowerCase().includes(term) ||
        row.remarks?.toLowerCase().includes(term) ||
        row.adjustmentCode?.toLowerCase().includes(term) ||
        row.organizationName?.toLowerCase().includes(term) ||
        row.subOutletName?.toLowerCase().includes(term) ||
        row.subLocationName?.toLowerCase().includes(term)
      );
    });
  }, [search, statusFilter, selectedSubOutletId, adjustments]);

  /* Clear all filters handler */
  const handleClearFilters = () => {
    setSearch('');
    setSelectedSubOutletId('');
    setStatusFilter('ALL');
    if (!isOutletUser) {
      setSelectedOutletId('');
    }
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      selectedSubOutletId ||
      statusFilter !== 'ALL' ||
      (!isOutletUser && selectedOutletId)
  );

  /* Single Post Handler */
  const handlePost = useCallback(
    async (id) => {
      if (!id) return;
      setPostingId(id);
      try {
        const currentUserId = getUserIdFromToken();
        await postAdjustment(id, currentUserId);
        notify.success('Adjustment posted successfully');
        setSelectedRowIds((prev) => prev.filter((item) => item !== id));
        await fetchAdjustments();
      } catch (err) {
        console.error('Failed to post adjustment:', err);
        const errMsg =
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          'Failed to post adjustment';
        notify.error(errMsg);
      } finally {
        setPostingId(null);
      }
    },
    [fetchAdjustments]
  );

  /* Bulk Post Handler */
  const handleBulkPost = useCallback(async () => {
    const draftIds = selectedRowIds.filter((id) => {
      const item = adjustments.find((a) => a.id === id);
      return item && String(item.status).toUpperCase() === 'DRAFT';
    });

    if (draftIds.length === 0) {
      notify.warning('Please select at least one draft adjustment to post');
      return;
    }

    setBulkPosting(true);
    try {
      const currentUserId = getUserIdFromToken();
      try {
        await postBulkAdjustment({
          ids: draftIds,
          adjustmentIds: draftIds,
          userId: currentUserId,
        });
        notify.success(`${draftIds.length} adjustment(s) posted successfully in bulk`);
      } catch (bulkErr) {
        console.warn('postBulkAdjustment failed, attempting individual post fallback:', bulkErr);
        let successCount = 0;
        for (const id of draftIds) {
          try {
            await postAdjustment(id, currentUserId);
            successCount++;
          } catch (e) {
            console.error(`Failed to post adjustment #${id}:`, e);
          }
        }
        if (successCount > 0) {
          notify.success(`${successCount} of ${draftIds.length} adjustment(s) posted successfully`);
        } else {
          throw bulkErr;
        }
      }
      setSelectedRowIds([]);
      await fetchAdjustments();
    } catch (err) {
      console.error('Failed to post bulk adjustments:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to post bulk adjustments';
      notify.error(errMsg);
    } finally {
      setBulkPosting(false);
    }
  }, [selectedRowIds, adjustments, fetchAdjustments]);

  /* Cancel Modal Handlers */
  const handleOpenCancelModal = useCallback((item) => {
    setCancellingItem(item);
    setCancelReason('');
  }, []);

  const handleConfirmCancel = useCallback(async () => {
    if (!cancellingItem) return;
    if (!cancelReason.trim()) {
      notify.warning('Please enter a reason for cancellation');
      return;
    }

    setCancelling(true);
    try {
      const currentUserId = getUserIdFromToken();
      await cancelAdjustment(cancellingItem.id, {
        userId: currentUserId,
        reason: formatRemarks(cancelReason.trim()),
      });
      notify.success('Adjustment voucher cancelled successfully');
      setCancellingItem(null);
      setCancelReason('');
      setSelectedRowIds((prev) => prev.filter((id) => id !== cancellingItem.id));
      await fetchAdjustments();
    } catch (err) {
      console.error('Failed to cancel adjustment:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to cancel adjustment';
      notify.error(errMsg);
    } finally {
      setCancelling(false);
    }
  }, [cancellingItem, cancelReason, fetchAdjustments]);

  /* Columns definition with styling matching PurchaseRequisitionList.jsx */
  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: ({ table }) => {
          const draftRows = table.getRowModel().rows.filter(
            (r) => String(r.original.status).toUpperCase() === 'DRAFT'
          );
          const isAllSelected =
            draftRows.length > 0 &&
            draftRows.every((r) => selectedRowIds.includes(r.original.id));
          const isSomeSelected =
            draftRows.some((r) => selectedRowIds.includes(r.original.id)) && !isAllSelected;

          return (
            <div className="flex items-center justify-center p-1">
              <input
                type="checkbox"
                checked={isAllSelected}
                ref={(el) => {
                  if (el) el.indeterminate = isSomeSelected;
                }}
                disabled={draftRows.length === 0}
                onChange={(e) => {
                  if (e.target.checked) {
                    const draftIds = draftRows.map((r) => r.original.id);
                    setSelectedRowIds((prev) => Array.from(new Set([...prev, ...draftIds])));
                  } else {
                    const draftIds = new Set(draftRows.map((r) => r.original.id));
                    setSelectedRowIds((prev) => prev.filter((id) => !draftIds.has(id)));
                  }
                }}
                className="w-4 h-4 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer disabled:opacity-30"
                title="Select all draft adjustments"
              />
            </div>
          );
        },
        cell: ({ row }) => {
          const isDraft = String(row.original.status).toUpperCase() === 'DRAFT';
          const isSelected = selectedRowIds.includes(row.original.id);

          if (!isDraft) {
            return <div className="w-3.5 h-3.5" />;
          }

          return (
            <div className="flex items-center justify-center p-0.5">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={(e) => {
                  if (e.target.checked) {
                    setSelectedRowIds((prev) => [...prev, row.original.id]);
                  } else {
                    setSelectedRowIds((prev) => prev.filter((id) => id !== row.original.id));
                  }
                }}
                className="w-3.5 h-3.5 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer"
              />
            </div>
          );
        },
        enableSorting: false,
        size: 36,
      },
      {
        id: 'srNo',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 45,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader title="ITEM NAME" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <div className="min-w-0 max-w-[180px]">
            <span
              className="font-medium text-gray-800 block text-xs truncate"
              title={row.original.itemName}
            >
              {row.original.itemName}
            </span>
          </div>
        ),
        enableSorting: false,
        size: 180,
      },
      {
        id: 'unitOutlet',
        accessorFn: (row) => row.organizationName,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT / OUTLET" column={column} className="text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <div className="flex flex-col gap-0.5 min-w-0 max-w-[160px]">
            <span
              className="font-medium text-xs text-gray-800 truncate block"
              title={row.original.organizationName || '—'}
            >
              {row.original.organizationName || '—'}
            </span>
            {row.original.subOutletName && (
              <span
                className="text-[11px] text-gray-500 block truncate"
                title={row.original.subOutletName}
              >
                {row.original.subOutletName}
              </span>
            )}
            {row.original.subLocationName && (
              <span
                className="text-[11px] text-gray-600 font-medium block truncate"
                title={row.original.subLocationName}
              >
                ↳ {row.original.subLocationName}
              </span>
            )}
          </div>
        ),
        enableSorting: false,
        size: 165,
      },
      {
        id: 'manageDate',
        accessorFn: (row) => row.adjustmentDate,
        header: ({ column }) => (
          <DataGridColumnHeader title="DATE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => {
          const raw = row.original.adjustmentDate || '—';
          const dateOnly = raw.includes(' ') ? raw.split(' ')[0] : raw;
          return (
            <span className="text-xs text-gray-600 font-medium whitespace-nowrap">
              {dateOnly}
            </span>
          );
        },
        enableSorting: false,
        size: 85,
      },
      {
        id: 'adjustment',
        accessorFn: (row) => row.adjustmentQuantity,
        header: ({ column }) => (
          <DataGridColumnHeader title="ADJUSTMENT" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <AdjustmentDeltaCell delta={row.original.adjustmentQuantity} />
        ),
        enableSorting: false,
        size: 85,
      },
      {
        id: 'actualStock',
        accessorFn: (row) => row.actualStock,
        header: ({ column }) => (
          <DataGridColumnHeader title="BEFORE ADJ" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-700 text-xs font-medium whitespace-nowrap">
            {Number(row.original.actualStock || 0).toLocaleString('en-IN', {
               minimumFractionDigits: 2,
               maximumFractionDigits: 2,
             })}
          </span>
        ),
        enableSorting: false,
        size: 90,
      },
      {
        id: 'physicalStock',
        accessorFn: (row) => row.physicalStock,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="AFTER ADJ"
            column={column}
            className="text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-900 text-xs font-semibold whitespace-nowrap">
            {Number(row.original.physicalStock || 0).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        ),
        enableSorting: false,
        size: 90,
      },
      {
        id: 'unit',
        accessorFn: (row) => row.unit,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <UnitBadge unit={row.original.unit} symbol={row.original.unitSymbol} />,
        enableSorting: false,
        size: 60,
      },
      {
        id: 'unitRate',
        accessorFn: (row) => row.unitRate,
        header: ({ column }) => (
          <DataGridColumnHeader title="RATE (₹)" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-800 text-xs font-medium whitespace-nowrap">
            ₹{Number(row.original.unitRate || 0).toFixed(2)}
          </span>
        ),
        enableSorting: false,
        size: 75,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        enableSorting: false,
        size: 75,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTION" column={column} className="text-xs" />
        ),
        cell: ({ row }) => {
          const statusUpper = String(row.original.status).toUpperCase();
          const isDraft = statusUpper === 'DRAFT';

          return (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() => navigate(`/inventory/manual-adjustment/view/${row.original.id}`)}
                className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                title="View Voucher"
              >
                <Eye size={16} />
              </button>
              {isDraft && (canEdit || canAdd) && (
                <>
                  <button
                    type="button"
                    onClick={() => handlePost(row.original.id)}
                    disabled={postingId === row.original.id}
                    className="text-[#084E92] hover:text-[#073e77] cursor-pointer p-0.5 rounded hover:bg-blue-50 transition disabled:opacity-50"
                    title="Post Adjustment"
                  >
                    {postingId === row.original.id ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenCancelModal(row.original)}
                    className="text-gray-400 hover:text-rose-600 cursor-pointer p-0.5 rounded hover:bg-rose-50 transition"
                    title="Cancel Adjustment"
                  >
                    <XCircle size={16} />
                  </button>
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 85,
      },
    ],
    [navigate, postingId, canEdit, canAdd, selectedRowIds, handlePost, handleOpenCancelModal, pagination.pageIndex, pagination.pageSize]
  );

  const pageCount = useMemo(() => {
    return Math.max(1, Math.ceil(totalRecords / pagination.pageSize));
  }, [totalRecords, pagination.pageSize]);

  const table = useReactTable({
    data: filteredAdjustments,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    pageCount,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Closing Stock" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Header Title + Action Button */}
        <PageHeader
          title="Closing Stock"
          actions={
            canAdd && (
              <HeaderActionButton to="/inventory/manual-adjustment/create">
                Create Closing Stock Adjustment
              </HeaderActionButton>
            )
          }
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={scopeError ? retryScope : fetchAdjustments}
        />

        {/* Filter Toolbar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
          <div className={isOutletUser ? 'lg:col-span-6' : 'lg:col-span-5'}>
            <SearchBar
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
              }}
              onClear={() => {
                setSearch('');
                setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
              }}
              placeholder="Search item, remarks, code..."
              wrapperClassName="w-full"
            />
          </div>

          {!isOutletUser && (
            <CompanyScopeFilter className="lg:col-span-2" />
          )}

          {!isOutletUser && (
            <div className="lg:col-span-3">
              <SearchableSelect
                name="outlet"
                options={outletOptions}
                value={selectedOutletId}
                onChange={(e) => {
                  const val = extractValue(e);
                  setSelectedOutletId(val);
                  setSelectedSubOutletId('');
                  setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
                }}
                placeholder={unitsLoading ? 'Loading units...' : 'All Units...'}
                disabled={unitsLoading}
                isClearable={true}
              />
            </div>
          )}

          <div className={isOutletUser ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <SearchableSelect
              name="subOutlet"
              options={subOutletOptions}
              value={selectedSubOutletId}
              onChange={(e) => {
                setSelectedSubOutletId(extractValue(e));
                setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
              }}
              placeholder={
                !selectedOutletId && !isOutletUser
                  ? 'Select a unit first...'
                  : subUnitsLoading
                  ? 'Loading sub-units...'
                  : 'All Sub-Units...'
              }
              disabled={(!selectedOutletId && !isOutletUser) || subUnitsLoading}
              isClearable={true}
            />
          </div>

          <div className={`relative ${isOutletUser ? 'lg:col-span-3' : 'lg:col-span-2'}`}>
            <Filter
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
              }}
              className="h-10 w-full pl-8 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs font-semibold text-[#101828] appearance-none focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
            >
              <option value="ALL">All Status</option>
              <option value="DRAFT">Draft</option>
              <option value="POSTED">Posted</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Bulk Actions Banner */}
        {selectedRowIds.length > 0 && (
          <div className="flex items-center justify-between bg-blue-50/90 border border-blue-200 rounded-xl px-4 py-2.5 shadow-2xs flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-[#084E92] text-white flex items-center justify-center font-bold text-[11px]">
                {selectedRowIds.length}
              </div>
              <div>
                <p className="text-xs font-bold text-[#0F172A]">
                  {selectedRowIds.length} Draft Adjustment{selectedRowIds.length > 1 ? 's' : ''} Selected
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedRowIds([])}
                className="px-3 py-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition cursor-pointer shadow-2xs"
              >
                Deselect
              </button>
              <button
                type="button"
                onClick={handleBulkPost}
                disabled={bulkPosting}
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#073e77] rounded-lg transition shadow-2xs cursor-pointer disabled:opacity-60"
              >
                {bulkPosting ? <Loader2 size={13} className="animate-spin" /> : <Layers size={13} />}
                Post Bulk ({selectedRowIds.length})
              </button>
            </div>
          </div>
        )}

        {/* Data Grid Table (Maximized height for comfortable viewing) */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden shadow-xs">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading manual adjustments…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalRecords}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                headerRow: '[&>th]:px-2',
                bodyRow: '[&>td]:px-2',
              }}
            >
              <Card className="rounded-2xl border-0 shadow-none">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl border-t border-[#E7EAF0] py-2.5">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>

        {/* Cancellation Reason Modal Dialog */}
        <Dialog
          open={Boolean(cancellingItem)}
          onOpenChange={(open) => {
            if (!open) {
              setCancellingItem(null);
              setCancelReason('');
            }
          }}
        >
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">
                    Cancel Closing Stock Adjustment
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    Voucher #{cancellingItem?.adjustmentCode || cancellingItem?.id} • {cancellingItem?.itemName}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="py-3 space-y-3">
              <p className="text-xs text-gray-600 leading-relaxed">
                Are you sure you want to cancel this draft closing stock adjustment? Once cancelled, this voucher will be permanently marked as cancelled and cannot be posted or edited.
              </p>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Reason for Cancellation <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  onBlur={() => setCancelReason((prev) => formatRemarks(prev))}
                  placeholder="Enter the detailed reason for cancellation..."
                  className="w-full border border-[#E2E8F0] rounded-xl p-3 text-xs outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 resize-none text-gray-800"
                />
              </div>
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => {
                  setCancellingItem(null);
                  setCancelReason('');
                }}
                disabled={cancelling}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer disabled:opacity-60"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={cancelling || !cancelReason.trim()}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {cancelling && <Loader2 size={14} className="animate-spin" />}
                Confirm Cancellation
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Container>
  );
};

export default ManualAdjustmentScreenListing;




