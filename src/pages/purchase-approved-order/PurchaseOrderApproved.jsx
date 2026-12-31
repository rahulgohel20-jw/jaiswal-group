// ============================================
// File: src/pages/purchase-order/PurchaseOrderApproval.jsx
// ============================================

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import {
  Search,
  Filter,
  ClipboardList,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Loader2,
  AlertTriangle,
  Eye,
  Pencil,
  Clock3,
  Package,
  FileText,
  Download,
  Ban,
} from 'lucide-react';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { usePurchaseOrders } from '../purchase-order-requests/utils/usePurchaseOrders';
import { PO_STATUS, getPoStatusLabel } from '../purchase-order-requests/utils/poStatus';
import { closePurchaseOrder, getManualPurchasesPaginated } from '@/services/apiServices';
import { getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import { normalizeManualPurchaseStatus, parseDateToInput } from '../manual-purchase/manualPurchaseUtils';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { ExportReportModal } from './ExportReportModal';
import { ClosePurchaseOrderModal } from './ClosePurchaseOrderModal';
import { formatRemarks } from '@/utils/textUtils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SearchBar } from '@/components/common/SearchBar';
import { CodeCell } from '@/components/common/CodeCell';
import { useServerSort } from '@/hooks/useServerSort';

// Statuses visible to an approver, which of those still allow Approve/Reject,
// and which are editable (approver can still adjust an in-progress PO).
const APPROVER_VISIBLE_STATUSES = [
  PO_STATUS.SENT_FOR_APPROVAL,
  PO_STATUS.IN_PROGRESS,
  PO_STATUS.APPROVED,
  PO_STATUS.CLOSED,
  PO_STATUS.REJECTED,
  PO_STATUS.CANCELLED,
];
const ACTIONABLE_STATUSES = [PO_STATUS.SENT_FOR_APPROVAL, PO_STATUS.IN_PROGRESS];
const EDITABLE_STATUSES = [];

const ALL_STATUS = 'ALL';
const STATUS_FILTER_OPTIONS = [
  { value: ALL_STATUS, label: 'All Status' },
  ...APPROVER_VISIBLE_STATUSES.map((status) => ({
    value: status,
    label: getPoStatusLabel(status),
  })),
];

const STATUS_META = {
  [PO_STATUS.PENDING]: { bg: '#FEF6E7', fg: '#B7791F' },
  [PO_STATUS.SENT_FOR_APPROVAL]: { bg: '#EEF2FE', fg: '#2952E3' },
  [PO_STATUS.IN_PROGRESS]: { bg: '#FEF6E7', fg: '#B7791F' },
  [PO_STATUS.APPROVED]: { bg: '#E7F7EE', fg: '#14804A' },
  [PO_STATUS.CLOSED]: { bg: '#F2F4F7', fg: '#667085' },
  [PO_STATUS.REJECTED]: { bg: '#FBEAEC', fg: '#C0293D' },
  [PO_STATUS.CANCELLED]: { bg: '#F2F4F7', fg: '#667085' },
  DRAFT: { bg: '#FEF6E7', fg: '#B7791F' },
};

const formatToSlashDate = (val) => {
  if (!val) return '—';
  const iso = parseDateToInput(val);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  return String(val);
};

const parseDateToTime = (dateStr, createdAt, id) => {
  if (createdAt) {
    const match = String(createdAt).match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?:\s*([AP]M))?)?/i
    );
    if (match) {
      let [, d, m, y, h = '0', min = '0', ampm] = match;
      let hour = parseInt(h, 10);
      if (ampm) {
        if (ampm.toUpperCase() === 'PM' && hour < 12) hour += 12;
        if (ampm.toUpperCase() === 'AM' && hour === 12) hour = 0;
      }
      return new Date(y, m - 1, d, hour, parseInt(min, 10)).getTime();
    }
    const t = new Date(createdAt).getTime();
    if (!isNaN(t)) return t;
  }
  if (dateStr) {
    const match = String(dateStr).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (match) {
      const [, d, m, y] = match;
      return new Date(y, m - 1, d).getTime();
    }
    const t = new Date(dateStr).getTime();
    if (!isNaN(t)) return t;
  }
  return Number(id) || 0;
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

function StatusPill({ status }) {
  const meta = STATUS_META[status] ?? { fg: '#667085' };
  const label = status === 'DRAFT' ? 'Draft' : getPoStatusLabel(status);
  return (
    <span
      style={{ color: meta.fg }}
      title={label}
      className="text-xs font-semibold block truncate max-w-full"
    >
      {label}
    </span>
  );
}

function StatCard({ icon, iconBg, iconFg, label, value }) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: iconBg, color: iconFg }}>
        {icon}
      </div>
      <div className="flex flex-col items-end text-right">
        <span className="text-xs font-semibold text-[#00376C]">{label}</span>
        <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
          {value}
        </span>
      </div>
    </div>
  );
}

// Only rendered for GROUP / SUB_COMPANY — OUTLET users never see this.
function UnitDropdown({ units, selectedUnitId, onChange }) {
  const options = units.map((u) => ({ value: u.id, label: u.name }));
  return (
    <div className="min-w-[220px]">
      <SearchableSelect
        name="unit"
        value={selectedUnitId ?? ''}
        onChange={(e) => onChange(e.target.value)}
        options={options}
        placeholder={units.length === 0 ? 'No units available' : 'Select unit...'}
        disabled={units.length === 0}
      />
    </div>
  );
}

function StatusDropdown({ value, onChange }) {
  return (
    <div className="relative">
      <Filter size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
     <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className="h-10 pl-10 pr-8 rounded-xl border border-[#C3C6D1] bg-white text-sm text-[#101828] font-medium focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
        >
          <SelectValue />
        </SelectTrigger>

        <SelectContent>
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const PO_COLUMN_TO_SORT_FIELD = {
  date: 'poDate',
  expectedDeliveryDate: 'expectedDeliveryDate',
};

const PAGE_SIZE = 10;

const PurchaseOrderApproval = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(ALL_STATUS);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE });

  const handlePaginationChange = useCallback((updater) => {
    setPagination((old) => {
      const next = typeof updater === 'function' ? updater(old) : updater;
      if (next.pageSize !== old.pageSize) {
        return { ...next, pageIndex: 0 };
      }
      return next;
    });
  }, []);
  const {
    sortBy,
    direction,
    sorting,
    onSortingChange,
  } = useServerSort({
    defaultSortBy: 'createdAt',
    defaultDirection: 'DESC',
    columnToField: PO_COLUMN_TO_SORT_FIELD,
  });

  // Close PO modal state
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [selectedPoToClose, setSelectedPoToClose] = useState(null);
  const [closeReason, setCloseReason] = useState('');
  const [closingPo, setClosingPo] = useState(false);
  const [closeError, setCloseError] = useState('');

  // Selected PO ID on main table for Short Item report
  const [selectedPoId, setSelectedPoId] = useState('');

  // Export Report modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [reportType, setReportType] = useState('Short Item Received');

  const {
    loading: scopeLoading,
    error: scopeError,
    orgType,
    isMultiCompanyMode,
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    companyId,
    filterRowsByScope,
  } = useOrgScope();

  const {
    list: allPos,
    loading: poLoading,
    totalElements: poTotalElements,
    totalPages: poTotalPages,
    fetchByOutletandStatus,
  } = usePurchaseOrders();

  const { canView } = usePagePermissions('Approve Purchase Order');
  const mpPerms = usePagePermissions(['Manual Purchase', 'Manual Purchases', 'Manual Purchase List']);
  const canViewMp = mpPerms.canView || canView;

  const [manualPurchaseList, setManualPurchaseList] = useState([]);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpTotalElements, setMpTotalElements] = useState(0);

  const currentUnitId = isOutletUser
    ? Number(effectiveOutletId)
    : isMultiCompanyMode && !selectedUnitId
    ? effectiveOutletIds
    : (selectedUnitId ? Number(selectedUnitId) : Number(companyId || effectiveOutletId || getOrgIdFromToken() || 0));

  const resolvedMpOutletId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId]);

  const includesManualPurchases =
    canViewMp &&
    (statusFilter === ALL_STATUS || APPROVER_VISIBLE_STATUSES.includes(statusFilter));

  const loadData = useCallback(() => {
    if (scopeLoading || scopeError) return;
    const statusParam = statusFilter === ALL_STATUS ? undefined : statusFilter;
    const pageParam = pagination.pageIndex;
    const sizeParam = pagination.pageSize;
    fetchByOutletandStatus(
      currentUnitId,
      statusParam,
      pageParam,
      sizeParam,
      query.trim() || undefined,
      sortBy,
      direction
    );

    if (includesManualPurchases) {
      setMpLoading(true);
      const mpParams = {
        page: 0,
        size: 100,
        sortBy: 'createdAt',
        direction: 'DESC',
      };
      if (resolvedMpOutletId) {
        mpParams.outletId = resolvedMpOutletId;
        mpParams.organizationId = resolvedMpOutletId;
      }
      mpParams.status = statusFilter === ALL_STATUS ? PO_STATUS.PENDING : statusFilter;
      if (query.trim()) {
        mpParams.search = query.trim();
      }

      getManualPurchasesPaginated(mpParams)
        .then((res) => {
          const body = res?.data || {};
          const pageData = body?.data && !Array.isArray(body.data) ? body.data : body;
          const rawList = Array.isArray(pageData?.content)
            ? pageData.content
            : Array.isArray(body?.data)
              ? body.data
              : Array.isArray(pageData?.items)
                ? pageData.items
                : Array.isArray(pageData)
                  ? pageData
                  : [];

          const normalized = rawList
            .filter((mp) => mp && mp.id)
            .map((mp) => {
              const statusUpper = normalizeManualPurchaseStatus(mp.status);
              const resolvedMpUnitId =
                mp.outletId && Number(mp.outletId) > 0
                  ? Number(mp.outletId)
                  : mp.organizationId && Number(mp.organizationId) > 0
                    ? Number(mp.organizationId)
                    : null;
              const netAmt =
                mp.netAmount ??
                mp.totalAmount ??
                mp.grandTotal ??
                mp.finalAmount ??
                0;
              return {
                ...mp,
                isManualPurchase: true,
                approverStatusGroup: statusUpper,
                rawStatus: statusUpper,
                poCode:
                  mp.manualPurchaseCode ||
                  mp.purchaseCode ||
                  mp.code ||
                  `MP-${mp.id}`,
                date: formatToSlashDate(mp.purchaseDate),
                expectedDeliveryDate: mp.dueDate ? formatToSlashDate(mp.dueDate) : '—',
                outlet:
                  mp.outletName ||
                  mp.organizationName ||
                  (resolvedMpUnitId ? `Unit #${resolvedMpUnitId}` : '—'),
                outletId: resolvedMpUnitId,
                subOutletId: mp.subOutletId ?? null,
                subOutletName: mp.subOutletName ?? '',
                vendorName: mp.isWalkInVendor
                  ? mp.walkInVendorName || 'Walk-In Vendor'
                  : mp.vendorName ||
                    mp.vendorCompanyName ||
                    (mp.vendorId ? `Vendor #${mp.vendorId}` : '—'),
                raisedBy:
                  mp.createdByName ||
                  mp.updatedByName ||
                  mp.userName ||
                  mp.createdBy ||
                  '',
                totalAmount: Number(netAmt) || 0,
                totalPrice: Number(netAmt) || 0,
              };
            });

          setManualPurchaseList(normalized);
          setMpTotalElements(
            Number(pageData?.totalElements ?? body?.totalElements ?? normalized.length)
          );
        })
        .catch((err) => {
          console.error('Failed to load manual purchases:', err);
          setManualPurchaseList([]);
          setMpTotalElements(0);
        })
        .finally(() => {
          setMpLoading(false);
        });
    } else {
      setManualPurchaseList([]);
      setMpTotalElements(0);
    }
  }, [
    scopeLoading,
    scopeError,
    currentUnitId,
    resolvedMpOutletId,
    includesManualPurchases,
    statusFilter,
    pagination.pageIndex,
    pagination.pageSize,
    query,
    sortBy,
    direction,
    fetchByOutletandStatus,
  ]);

  useEffect(() => {
    if (!scopeLoading && !scopeError) {
      loadData();
    }
  }, [loadData, scopeLoading, scopeError]);

  useEffect(() => {
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [query, statusFilter, currentUnitId, sortBy, direction]);

  // Safety net in case the response ever includes something outside
  // the approver-visible set, filtered by org scope.
  const approverPos = useMemo(() => {
    const visiblePos = allPos.filter((p) => APPROVER_VISIBLE_STATUSES.includes(p.rawStatus));
    const shouldMergeMpsHere =
      includesManualPurchases &&
      (pagination.pageIndex === 0 || (poTotalElements || visiblePos.length) <= visiblePos.length);

    const visibleMps = shouldMergeMpsHere
      ? manualPurchaseList.filter((mp) =>
          statusFilter === ALL_STATUS
            ? APPROVER_VISIBLE_STATUSES.includes(mp.rawStatus) ||
              mp.rawStatus === PO_STATUS.PENDING
            : mp.approverStatusGroup === statusFilter
        )
      : [];

    const merged = [...visiblePos, ...visibleMps].slice().sort((a, b) => {
      if (sortBy === 'poDate') {
        const tA = parseDateToTime(a.date, null, a.id);
        const tB = parseDateToTime(b.date, null, b.id);
        return direction === 'ASC' ? tA - tB : tB - tA;
      }
      if (sortBy === 'expectedDeliveryDate') {
        const tA = parseDateToTime(a.expectedDeliveryDate, null, a.id);
        const tB = parseDateToTime(b.expectedDeliveryDate, null, a.id);
        return direction === 'ASC' ? tA - tB : tB - tA;
      }
      const tA = parseDateToTime(a.date, a.createdAt, a.id);
      const tB = parseDateToTime(b.date, b.createdAt, b.id);
      const diff = tB !== tA ? tB - tA : (Number(b.id) || 0) - (Number(a.id) || 0);
      return direction === 'ASC' ? -diff : diff;
    });

    return filterRowsByScope(merged);
  }, [
    allPos,
    manualPurchaseList,
    includesManualPurchases,
    statusFilter,
    pagination.pageIndex,
    poTotalElements,
    sortBy,
    direction,
    filterRowsByScope,
  ]);

  // Selected PO object for display
  const selectedPoObject = useMemo(() => {
    if (!selectedPoId) return null;
    return approverPos.find((p) => String(p.id) === String(selectedPoId)) || null;
  }, [approverPos, selectedPoId]);

  // Single PO toggle handler
  const handleTogglePo = (id) => {
    setSelectedPoId((prev) => (String(prev) === String(id) ? '' : String(id)));
  };

  // Open modal for a specific report type
  const handleOpenExportModal = (type) => {
    setReportType(type);
    setExportModalOpen(true);
  };



  const counts = useMemo(() => {
    const c = {};
    APPROVER_VISIBLE_STATUSES.forEach((s) => (c[s] = 0));
    approverPos.forEach((p) => {
      const key = p.isManualPurchase ? p.approverStatusGroup : p.rawStatus;
      if (c[key] != null) c[key] += 1;
    });
    return c;
  }, [approverPos]);

  const filtered = useMemo(() => {
    let rows = approverPos;
    if (statusFilter !== ALL_STATUS) {
      rows = rows.filter((p) =>
        p.isManualPurchase
          ? p.approverStatusGroup === statusFilter
          : p.rawStatus === statusFilter
      );
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      rows = rows.filter(
        (p) =>
          (p.poCode || '').toLowerCase().includes(q) ||
          (p.prCode || '').toLowerCase().includes(q) ||
          (Array.isArray(p.prCodes) && p.prCodes.some((c) => String(c).toLowerCase().includes(q))) ||
          (p.outlet || '').toLowerCase().includes(q) ||
          (p.vendorName || '').toLowerCase().includes(q) ||
          (p.subOutletName || '').toLowerCase().includes(q) ||
          (p.raisedBy || '').toLowerCase().includes(q) ||
          (p.createdByName || '').toLowerCase().includes(q),
      );
    }
    return rows;
  }, [approverPos, statusFilter, query]);

  // Approve/Reject hand off to the shared create/edit form, tagged with
  // reviewMode so that page shows a decision button (Approve or Reject)
  // instead of Save Draft / Generate.
  const handleApprove = (po) => {
    navigate(`/purchase/edit-purchase-order/${po.id}`, {
      state: { ...po, reviewMode: 'approve' },
    });
  };

  const handleReject = (po) => {
    navigate(`/purchase/edit-purchase-order/${po.id}`, {
      state: { ...po, reviewMode: 'reject' },
    });
  };

  // View goes to the dedicated read-only detail page — used for
  // terminal-state rows (Approved / Rejected) where nothing is editable.
  const handleView = (po) => {
    if (po?.isManualPurchase) {
      navigate(`/purchase/manual-purchase/view/${po.id}`, {
        state: { from: '/purchase/approved-order' },
      });
      return;
    }
    navigate(`/purchase/purchase-order-detail/${po.id}`);
  };

  // Edit goes to the editable form for IN_PROGRESS rows with approve review mode.
  const handleEdit = (po) => {
    navigate(`/purchase/edit-purchase-order/${po.id}`, {
      state: { ...po, reviewMode: 'approve' },
    });
  };

  const handleOpenCloseModal = (po) => {
    setSelectedPoToClose(po);
    setCloseReason('');
    setCloseError('');
    setCloseModalOpen(true);
  };

  const handleCloseModalClose = () => {
    if (closingPo) return;
    setCloseModalOpen(false);
    setSelectedPoToClose(null);
    setCloseReason('');
    setCloseError('');
  };

  const handleConfirmClosePO = async () => {
    if (!closeReason.trim()) {
      setCloseError('Please enter a reason to close this Purchase Order.');
      return;
    }
    if (!selectedPoToClose?.id) return;

    try {
      setClosingPo(true);
      setCloseError('');
      const userId = getUserIdFromToken() || 0;
      const actionBy = getUsernameFromToken() || '';
      const payload = {
        actionBy: String(actionBy),
        poids: [Number(selectedPoToClose.id)],
        reason: formatRemarks(closeReason.trim()),
        userId: Number(userId),
      };

      const res = await closePurchaseOrder(selectedPoToClose.id, payload);
      if (
        res?.data?.success ||
        res?.status === 200 ||
        res?.data?.code === 200 ||
        res?.data?.status === 'SUCCESS' ||
        res?.data?.status === 200
      ) {
        notify.success(res?.data?.message || res?.data?.msg || 'Purchase Order closed successfully');
        handleCloseModalClose();
        loadData();
      } else {
        const errorMsg = res?.data?.message || res?.data?.msg || 'Failed to close Purchase Order';
        setCloseError(errorMsg);
        notify.error(errorMsg);
      }
    } catch (err) {
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Failed to close Purchase Order';
      setCloseError(errMsg);
      notify.error(errMsg);
    } finally {
      setClosingPo(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: () => (
          <div className="flex items-center justify-center p-1">
            <span className="text-[10px] uppercase font-bold text-gray-400">Select</span>
          </div>
        ),
        cell: ({ row }) => {
          const po = row.original;
          if (po.isManualPurchase) {
            return (
              <div className="flex items-center justify-center p-1 text-gray-300 text-xs">
                —
              </div>
            );
          }
          const isSelected = String(selectedPoId) === String(po.id);

          return (
            <div className="flex items-center justify-center p-1" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => handleTogglePo(po.id)}
                className="w-4 h-4 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer"
                title={isSelected ? 'Unselect this PO' : 'Select this PO for Short Item report'}
              />
            </div>
          );
        },
        enableSorting: false,
        size: 36,
      },
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-500 py-2">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 36,
      },
      {
        id: 'poCode',
        accessorFn: (row) => row.poCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PO CODE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const po = row.original;
          if (po.isManualPurchase) {
            return (
              <CodeCell
                code={po.poCode}
                maxWidth="max-w-full"
                className="text-xs"
                onClick={() => handleView(po)}
                subtitle={
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-[9px] whitespace-nowrap font-medium text-[#084E92] w-fit">
                    MANUAL PURCHASE
                  </span>
                }
              />
            );
          }
          const prDisplay =
            Array.isArray(po.prCodes) && po.prCodes.length > 0
              ? po.prCodes.join(', ')
              : po.prCode;
          return (
            <CodeCell
              code={po.poCode}
              maxWidth="max-w-full"
              className="text-xs"
              onClick={() => handleView(po)}
              subtitle={
                prDisplay ? (
                  <span
                    title={`PR: ${prDisplay}`}
                    onClick={(e) => {
                      if (po.purchaseRequisitionId) {
                        e.stopPropagation();
                        navigate(`/purchase-requisition/view/${po.purchaseRequisitionId}`);
                      }
                    }}
                    className={`text-[10.5px] font-medium text-slate-500 block truncate max-w-full ${
                      po.purchaseRequisitionId
                        ? 'hover:text-[#084E92] hover:underline cursor-pointer'
                        : ''
                    }`}
                  >
                    PR: {prDisplay}
                  </span>
                ) : null
              }
            />
          );
        },
        enableSorting: false,
        size: 145,
      },
      {
        id: 'date',
        accessorFn: (row) => row.date,
        header: ({ column }) => (
          <DataGridColumnHeader title="PO DATE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => <span className="whitespace-nowrap text-xs text-gray-600 font-medium">{row.original.date || '—'}</span>,
        enableSorting: true,
        size: 80,
      },
      {
        id: 'expectedDeliveryDate',
        accessorFn: (row) => row.expectedDeliveryDate,
        header: ({ column }) => (
          <DataGridColumnHeader title="DELV. DATE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-gray-600 font-medium">{row.original.expectedDeliveryDate || '—'}</span>
        ),
        enableSorting: true,
        size: 85,
      },
      {
        id: 'outlet',
        accessorFn: (row) => row.outlet,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT NAME" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => <TruncatedCell value={row.original.outlet} widthClass="max-w-full" />,
        enableSorting: false,
        size: 90,
      },
      {
        id: 'vendorName',
        accessorFn: (row) => row.vendorName,
        header: ({ column }) => (
          <DataGridColumnHeader title="VENDOR" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => <TruncatedCell value={row.original.vendorName || '—'} widthClass="max-w-full" />,
        enableSorting: false,
        size: 110,
      },
      {
        id: 'raisedBy',
        accessorFn: (row) => row.raisedBy || row.createdByName,
        header: ({ column }) => (
          <DataGridColumnHeader title="RAISED BY" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const name = row.original.raisedBy || row.original.createdByName;
          return <span className="text-xs text-gray-800 font-medium break-words">{name || '—'}</span>;
        },
        enableSorting: false,
        size: 105,
      },
      {
        id: 'totalAmount',
        accessorFn: (row) => row.totalAmount ?? row.totalPrice ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader title="TOTAL PRICE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const amt = Number(row.original.totalAmount ?? row.original.totalPrice ?? 0);
          return (
            <span className="text-xs font-bold text-slate-900 whitespace-nowrap">
              ₹{amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          );
        },
        enableSorting: false,
        size: 95,
      },
      {
        id: 'status',
        accessorFn: (row) => row.rawStatus,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => <StatusPill status={row.original.rawStatus} />,
        enableSorting: false,
        size: 85,
      },
      {
        id: 'action',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        enableSorting: false,
        size: 70,
        cell: ({ row }) => {
          const po = row.original;
          if (po.isManualPurchase) {
            const isMpActionable = ACTIONABLE_STATUSES.includes(po.rawStatus);
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                {isMpActionable ? (
                  <button
                    type="button"
                    onClick={() => handleView(po)}
                    className="text-emerald-600 hover:text-emerald-700 cursor-pointer p-0.5 rounded hover:bg-emerald-50 transition"
                    title="Review & Approve Manual Purchase"
                  >
                    <CheckCircle2 size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleView(po)}
                  className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                  title="View Manual Purchase"
                >
                  <Eye size={16} />
                </button>
              </div>
            );
          }
          const actionable = ACTIONABLE_STATUSES.includes(po.rawStatus);
          const editable = EDITABLE_STATUSES.includes(po.rawStatus);
          const isApproved = po.rawStatus === PO_STATUS.APPROVED || po.rawStatus === 'APPROVED';

          if (actionable) {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleApprove(po)}
                  className="text-emerald-600 hover:text-emerald-700 cursor-pointer p-0.5 rounded hover:bg-emerald-50 transition"
                  title="Approve PO"
                >
                  <CheckCircle2 size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(po)}
                  className="text-rose-500 hover:text-rose-700 cursor-pointer p-0.5 rounded hover:bg-rose-50 transition"
                  title="Reject PO"
                >
                  <XCircle size={16} />
                </button>
              </div>
            );
          }

          if (editable) {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleEdit(po)}
                  className="text-gray-500 hover:text-blue-600 cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                  title="Edit PO"
                >
                  <Pencil size={16} />
                </button>
              </div>
            );
          }

          if (isApproved) {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleView(po)}
                  className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                  title="View PO"
                >
                  <Eye size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCloseModal(po)}
                  className="text-red-400 hover:text-red-600 cursor-pointer p-0.5 rounded hover:bg-red-50 transition"
                  title="Close PO"
                >
                  <Ban size={16} />
                </button>
              </div>
            );
          }

          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <button
                type="button"
                onClick={() => handleView(po)}
                className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                title="View PO"
              >
                <Eye size={16} />
              </button>
            </div>
          );
        },
      },
    ],
    [selectedPoId, pagination.pageIndex, pagination.pageSize],
  );

  const totalRecordCount = useMemo(() => {
    const mpCount = includesManualPurchases ? (mpTotalElements || manualPurchaseList.length) : 0;
    return (poTotalElements || allPos.length) + mpCount;
  }, [includesManualPurchases, mpTotalElements, manualPurchaseList.length, poTotalElements, allPos.length]);

  const displayRows = useMemo(() => {
    if (totalRecordCount > 0 && totalRecordCount === approverPos.length && filtered.length > pagination.pageSize) {
      const start = pagination.pageIndex * pagination.pageSize;
      return filtered.slice(start, start + pagination.pageSize);
    }
    return filtered;
  }, [filtered, totalRecordCount, approverPos.length, pagination.pageIndex, pagination.pageSize]);

  const pageCount = useMemo(() => {
    if (totalRecordCount === approverPos.length) {
      return Math.max(1, Math.ceil(totalRecordCount / pagination.pageSize));
    }
    if (poTotalPages > 0) return poTotalPages;
    return Math.max(1, Math.ceil((totalRecordCount || filtered.length) / pagination.pageSize));
  }, [poTotalPages, totalRecordCount, approverPos.length, filtered.length, pagination.pageSize]);

  const table = useReactTable({
    data: displayRows,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    manualSorting: true,
    pageCount,
    onPaginationChange: handlePaginationChange,
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView && !canViewMp) {
    return <AccessDenied pageTitle="Approve Purchase Order" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-3.5">
        {/* Header with Separate Report Export Buttons */}
        <PageHeader
          title="Purchase Order Approval"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Button 1: Short Item Received */}
              <button
                type="button"
                onClick={() => handleOpenExportModal('SHORT_ITEM_RECEIVED')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#084E92] text-white text-xs font-semibold hover:bg-[#073e77] transition shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Short Item Received
                {selectedPoId && (
                  <span className="ml-1 bg-white/20 text-white px-1.5 py-0.5 rounded text-[10px] font-mono">
                    1 PO Selected
                  </span>
                )}
              </button>

              {/* Button 2: Pending GRN */}
              <button
                type="button"
                onClick={() => handleOpenExportModal("PENDING_GRN")}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E7EAF0] text-[#101828] text-xs font-semibold hover:bg-gray-50 transition shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-[#084E92]" />
                Pending GRN
              </button>
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
          <StatCard icon={<ClipboardList size={18} />} iconBg="#EEF2FE" iconFg="#2952E3" label="Sent for approval" value={counts[PO_STATUS.SENT_FOR_APPROVAL] ?? 0} />
          <StatCard icon={<Clock3 size={18} />} iconBg="#FEF6E7" iconFg="#B7791F" label="In progress" value={counts[PO_STATUS.IN_PROGRESS] ?? 0} />
          <StatCard icon={<CheckCircle2 size={18} />} iconBg="#E7F7EE" iconFg="#14804A" label="Approved" value={counts[PO_STATUS.APPROVED] ?? 0} />
          <StatCard icon={<XCircle size={18} />} iconBg="#FBEAEC" iconFg="#C0293D" label="Rejected" value={counts[PO_STATUS.REJECTED] ?? 0} />
          <StatCard icon={<Package size={18} />} iconBg="#F2F4F7" iconFg="#667085" label="Closed" value={counts[PO_STATUS.CLOSED] ?? 0} />
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
              placeholder="Search PO code or unit..."
            />
          </div>
          <CompanyScopeFilter />
          {showUnitDropdown && (
            <UnitDropdown units={units} selectedUnitId={selectedUnitId} onChange={setSelectedUnitId} />
          )}
          <StatusDropdown value={statusFilter} onChange={setStatusFilter} />
        </div>

        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden shadow-sm">
          {scopeLoading || poLoading || mpLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading purchase orders…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalRecordCount || filtered.length}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl shadow-none">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>

        {/* Export Report Date Selection Modal */}
        <ExportReportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          reportType={reportType}
          selectedPoId={selectedPoId}
          selectedPoObject={selectedPoObject}
          onClearPoSelection={() => setSelectedPoId('')}
        />

        {/* Close PO Confirmation & Reason Modal */}
        <ClosePurchaseOrderModal
          isOpen={closeModalOpen}
          onClose={handleCloseModalClose}
          po={selectedPoToClose}
          reason={closeReason}
          onReasonChange={(val) => {
            setCloseReason(val);
            if (closeError) setCloseError('');
          }}
          error={closeError}
          loading={closingPo}
          onConfirm={handleConfirmClosePO}
        />
      </div>
    </Container>
  );
};

export default PurchaseOrderApproval;