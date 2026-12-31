// ============================================
// File: src/pages/purchase-order-requests/PurchaseOrderRequest.jsx
// ============================================

import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Filter,
  ChevronRight,
  ClipboardList,
  Package,
  CircleCheck,
  CircleX,
  Plus,
  Search,
  Loader2,
  Eye,
  SquarePen,
  Trash2,
  Download,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { Container } from '@/components/common/container';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePurchaseOrders } from './utils/usePurchaseOrders';
import { OrgTypes } from '@/constants/orgTypes';
import { PO_STATUS_GROUP, PO_GROUPS, getPoStatusLabel } from './utils/poStatus';
import { getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import { getManualPurchasesPaginated, deleteManualPurchase } from '@/services/apiServices';
import { getManualPurchaseStatusLabel, normalizeManualPurchaseStatus, parseDateToInput } from '../manual-purchase/manualPurchaseUtils';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { CodeCell } from '@/components/common/CodeCell';
import { useServerSort } from '@/hooks/useServerSort';
import { PurchaseExportReportModal } from '../purchase-reports/PurchaseExportReportModal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const STAGE = {
  PR_NO_PO: 'PR_NO_PO',
  PO: 'PO',
  MANUAL_PURCHASE: 'MANUAL_PURCHASE',
};

const AWAITING_PO_GROUP = 'AWAITING_PO';
const ALL_GROUP = 'ALL';

const PO_COLUMN_TO_SORT_FIELD = {
  date: 'poDate',
  expectedDeliveryDate: 'expectedDeliveryDate',
};

// Reverse of PO_STATUS_GROUP: group key -> array of rawStatus values that
// belong to it. Built once from the existing status->group map so it never
// drifts out of sync with poStatus.js.
const GROUP_TO_STATUSES = Object.entries(PO_STATUS_GROUP).reduce((acc, [status, group]) => {
  (acc[group] = acc[group] || []).push(status);
  return acc;
}, {});

const ALL_PO_STATUSES = Object.keys(PO_STATUS_GROUP);

const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-gray-800 font-medium',
}) => (
  <span title={value} className={`block truncate text-xs ${className} ${widthClass}`}>
    {value || '—'}
  </span>
);

const STATUS_TEXT_COLORS = {
  'TO BE GENERATED': 'text-gray-600',
  Draft: 'text-amber-600',
  'Sent for Approval': 'text-blue-600',
  'In Progress': 'text-indigo-600',
  Approved: 'text-emerald-600',
  Rejected: 'text-rose-600',
  Closed: 'text-gray-500',
  Cancelled: 'text-gray-500',
};

const StatusBadge = ({ status }) => {
  const color = STATUS_TEXT_COLORS[status] || 'text-gray-700';
  const label = status === 'TO BE GENERATED' ? 'Pending PO' : (status || '—');
  return (
    <span
      title={status || '—'}
      className={`text-xs font-semibold block truncate max-w-full ${color}`}
    >
      {label}
    </span>
  );
};

// Only rendered for GROUP / SUB_COMPANY — same dropdown used on the PR list page.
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

const PO_STATUS_OPTIONS = [
  { value: ALL_GROUP, label: 'All Status' },
  ...PO_GROUPS.map((g) => ({ value: g.key, label: g.label })),
];

function MasterStatusDropdown({ value, onChange }) {
  return (
    <div className="relative min-w-47.5">
      <Filter size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className="h-10 w-full pl-10 pr-8 rounded-xl border border-[#C3C6D1] bg-white text-sm text-[#101828] font-medium focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
        >
          <SelectValue />
        </SelectTrigger>

        <SelectContent>
          {PO_STATUS_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function StatCard({ icon, iconBg, iconFg, label, value }) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: iconBg, color: iconFg }}
      >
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
    const match = String(createdAt).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?:\s*([AP]M))?)?/i);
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

const sortByDateDesc = (a, b) => {
  const timeA = parseDateToTime(a.date, a.createdAt, a.id);
  const timeB = parseDateToTime(b.date, b.createdAt, b.id);
  if (timeB !== timeA) return timeB - timeA;
  return (Number(b.id) || 0) - (Number(a.id) || 0);
};

const PurchaseOrderRequest = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Generate Purchase Order');
  const mpPerms = usePagePermissions(['Manual Purchase', 'Manual Purchases', 'Manual Purchase List']);
  const canViewMp = mpPerms.canView || canView;
  const canAddMp = mpPerms.canAdd || canAdd;
  const canEditMp = mpPerms.canEdit || canEdit;
  const canDeleteMp = mpPerms.canDelete || canDelete;
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const {
    loading: scopeLoading,
    orgType,
    isMultiCompanyMode,
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    showUnitDropdown,
    units,
    selectedCompanyIds,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    filterRowsByScope,
  } = useOrgScope();

  // Stage 1: approved PRs with no PO yet.
  const {
    list: prList,
    loading: prLoading,
    fetchApprovedRequestsByOutlet,
    rejectRequest,
    remove,
  } = usePurchaseOrders();

  // Real POs — fetched with optional status.
  const {
    list: poRawList,
    loading: poLoading,
    totalElements: poTotalElements,
    totalPages: poTotalPages,
    fetchByOutletandStatus,
  } = usePurchaseOrders();

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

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
  const [rowSelection, setRowSelection] = useState({});
  const [search, setSearch] = useState('');
  const [activeGroup, setActiveGroup] = useState(ALL_GROUP);
  const [rejectingId, setRejectingId] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const [manualPurchaseList, setManualPurchaseList] = useState([]);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpTotalElements, setMpTotalElements] = useState(0);

  const currentUnitId = isMultiCompanyMode && !selectedUnitId ? effectiveOutletIds : effectiveOutletId;
  const resolvedMpOutletId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId]);
  const isAwaitingPoOnly = activeGroup === AWAITING_PO_GROUP;
  const isAllGroups = activeGroup === ALL_GROUP;
  const includesManualPurchases =
    canViewMp &&
    !isAwaitingPoOnly;

  // Manual/full refresh
  const loadData = useCallback(() => {
    if (scopeLoading) return;
    const isAwaitingPo = activeGroup === AWAITING_PO_GROUP;
    const isAll = activeGroup === ALL_GROUP;
    const pageParam = pagination.pageIndex;
    const sizeParam = pagination.pageSize;
    const searchParam = search.trim() || undefined;

    if (isAwaitingPo || isAll) {
      fetchApprovedRequestsByOutlet(currentUnitId);
    }

    if (!isAwaitingPo) {
      const targetStatus = isAll ? undefined : (GROUP_TO_STATUSES[activeGroup]?.[0] || activeGroup);
      fetchByOutletandStatus(currentUnitId, targetStatus, pageParam, sizeParam, searchParam, sortBy, direction);
    }

    if (canViewMp && !isAwaitingPo) {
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
      const mappedMpStatus = isAll
        ? 'PENDING'
        : GROUP_TO_STATUSES[activeGroup]?.[0] || activeGroup;
      mpParams.status = mappedMpStatus === 'DRAFT' ? 'PENDING' : mappedMpStatus;
      if (searchParam) {
        mpParams.search = searchParam;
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
              const resolvedGroup = PO_STATUS_GROUP[statusUpper] || 'DRAFT';
              const resolvedMpUnitId =
                mp.outletId && Number(mp.outletId) > 0
                  ? Number(mp.outletId)
                  : mp.organizationId && Number(mp.organizationId) > 0
                    ? Number(mp.organizationId)
                    : null;
              return {
                ...mp,
                stage: STAGE.MANUAL_PURCHASE,
                group: resolvedGroup,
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
                displayStatus: getManualPurchaseStatusLabel(statusUpper),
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
    currentUnitId,
    resolvedMpOutletId,
    activeGroup,
    canViewMp,
    pagination.pageIndex,
    pagination.pageSize,
    search,
    sortBy,
    direction,
    fetchApprovedRequestsByOutlet,
    fetchByOutletandStatus,
  ]);

  useEffect(() => {
    if (scopeLoading) return;
    loadData();
  }, [loadData, scopeLoading]);

  useEffect(() => {
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [search, activeGroup, currentUnitId, sortBy, direction]);

  const handleReject = async (row) => {
    setRejectingId(row.id);
    try {
      await rejectRequest(row.id, {
        actionBy: getUsernameFromToken(),
        remarks: 'Rejected from Purchase Order Request list',
      });
      loadData();
    } catch (err) {
      console.error(err);
    } finally {
      setRejectingId(null);
    }
  };

  const openDeleteConfirm = (item) => {
    const isMp = item.stage === STAGE.MANUAL_PURCHASE;
    setDeleteTarget({
      id: item.id,
      stage: item.stage,
      itemLabel:
        item.poCode && item.poCode !== 'TO BE GENERATED'
          ? item.poCode
          : isMp
            ? `Manual Purchase #${item.id}`
            : `Draft PO #${item.id}`,
    });
    setShowDeleteConfirm(true);
  };

  const closeDeleteConfirm = () => {
    if (deleteSaving) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSaving(true);
    try {
      const userId = getUserIdFromToken();
      const actionBy = getUsernameFromToken() || userId;
      if (deleteTarget.stage === STAGE.MANUAL_PURCHASE) {
        await deleteManualPurchase(deleteTarget.id, userId ? { userId } : {});
      } else {
        await remove(deleteTarget.id, {
          userId,
          actionBy,
        });
      }
      closeDeleteConfirm();
      loadData();
    } catch (err) {
      console.error(err);
    } finally {
      setDeleteSaving(false);
    }
  };

  // ---- Current list for the active dropdown option ----
  const combinedList = useMemo(() => {
    const formattedPrs = prList.map((r) => ({
      ...r,
      stage: STAGE.PR_NO_PO,
      group: AWAITING_PO_GROUP,
      displayStatus: 'TO BE GENERATED',
      // Map PR specific fields to universal PO fields for unified columns
      expectedDeliveryDate: r.requiredDate,
    }));

    const formattedPos = (poRawList || []).map((p) => ({
      ...p,
      stage: STAGE.PO,
      group: PO_STATUS_GROUP[p.rawStatus] || 'UNKNOWN',
      displayStatus: getPoStatusLabel(p.rawStatus),
    }));

    const shouldMergeMpsHere =
      includesManualPurchases &&
      (pagination.pageIndex === 0 || (poTotalElements || formattedPos.length) <= formattedPos.length);

    const formattedMps = shouldMergeMpsHere
      ? manualPurchaseList.filter(
          (mp) => isAllGroups || mp.group === activeGroup
        )
      : [];

    const sortMergedPos = (items) => {
      if (items.length <= 1) return items;
      return items.slice().sort((a, b) => {
        if (sortBy === 'poDate') {
          const tA = parseDateToTime(a.date, null, a.id);
          const tB = parseDateToTime(b.date, null, b.id);
          return direction === 'ASC' ? tA - tB : tB - tA;
        }
        if (sortBy === 'expectedDeliveryDate') {
          const tA = parseDateToTime(a.expectedDeliveryDate, null, a.id);
          const tB = parseDateToTime(b.expectedDeliveryDate, null, b.id);
          return direction === 'ASC' ? tA - tB : tB - tA;
        }
        const diff = sortByDateDesc(a, b);
        return direction === 'ASC' ? -diff : diff;
      });
    };

    let result = [];
    if (isAwaitingPoOnly) {
      result = formattedPrs;
    } else if (isAllGroups) {
      result = [...formattedPrs, ...sortMergedPos([...formattedPos, ...formattedMps])];
    } else {
      const allowedStatuses = GROUP_TO_STATUSES[activeGroup] || [];
      const filteredPos = formattedPos.filter((p) => allowedStatuses.includes(p.rawStatus));
      result = sortMergedPos([...filteredPos, ...formattedMps]);
    }

    return filterRowsByScope(result);
  }, [
    isAwaitingPoOnly,
    isAllGroups,
    includesManualPurchases,
    prList,
    poRawList,
    poTotalElements,
    manualPurchaseList,
    activeGroup,
    pagination.pageIndex,
    sortBy,
    direction,
    filterRowsByScope,
  ]);

  // Unified columns suitable for both PRs (Awaiting PO) and POs
  const columns = useMemo(() => {
    return [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 36,
      },
      {
        accessorKey: 'poCode',
        header: ({ column }) => (
          <DataGridColumnHeader title="CODE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const isPrNoPo = row.original.stage === STAGE.PR_NO_PO;
          const isManualPurchase = row.original.stage === STAGE.MANUAL_PURCHASE;
          const codeVal = isPrNoPo ? (row.original.prCode || '—') : (row.original.poCode || '—');

          if (isPrNoPo) {
            return (
              <CodeCell
                code={codeVal}
                maxWidth="max-w-full"
                className="text-xs"
                onClick={() => navigate(`/purchase-requisition/view/${row.original.id}`)}
                subtitle={
                  <span className="px-1.5 py-0.5 rounded-full bg-gray-100 text-[9px] whitespace-nowrap font-medium text-gray-500 w-fit">
                    PR AWAITING PO
                  </span>
                }
              />
            );
          }

          if (isManualPurchase) {
            return (
              <CodeCell
                code={codeVal}
                maxWidth="max-w-full"
                className="text-xs"
                onClick={() => navigate(`/purchase/manual-purchase/view/${row.original.id}`)}
                subtitle={
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-[9px] whitespace-nowrap font-medium text-[#084E92] w-fit">
                    MANUAL PURCHASE
                  </span>
                }
              />
            );
          }

          return (
            <CodeCell
              code={codeVal}
              maxWidth="max-w-full"
              className="text-xs"
              onClick={() =>
                navigate(`/purchase/purchase-order-detail/${row.original.id}`, {
                  state: row.original,
                })
              }
            />
          );
        },
        enableSorting: false,
        size: 135,
      },
      {
        accessorKey: 'date',
        header: ({ column }) => (
          <DataGridColumnHeader title="DATE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-[#475467]">
            {row.original.stage === STAGE.PR_NO_PO ? '—' : (row.original.date || '—')}
          </span>
        ),
        enableSorting: true,
        size: 80,
      },
      {
        accessorKey: 'expectedDeliveryDate',
        header: ({ column }) => (
          <DataGridColumnHeader title="DELV. DATE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-[#475467]">
            {row.original.stage === STAGE.PR_NO_PO
              ? '—'
              : (row.original.expectedDeliveryDate || '—')}
          </span>
        ),
        enableSorting: true,
        size: 85,
      },
      {
        accessorKey: 'outlet',
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT NAME" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => <TruncatedCell value={row.original.outlet} widthClass="max-w-full" />,
        enableSorting: false,
        size: 105,
      },
      {
        accessorKey: 'vendorName',
        header: ({ column }) => (
          <DataGridColumnHeader title="VENDOR" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.stage === STAGE.PR_NO_PO ? '—' : (row.original.vendorName || '—')}
            widthClass="max-w-full"
          />
        ),
        enableSorting: false,
        size: 120,
      },
      {
        accessorKey: 'raisedBy',
        header: ({ column }) => (
          <DataGridColumnHeader title="RAISED BY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const raisedBy = row.original.raisedBy || row.original.createdByName;
          return <span className="text-xs text-gray-800 font-medium break-words">{raisedBy || '—'}</span>;
        },
        enableSorting: false,
        size: 130,
      },
      {
        accessorKey: 'displayStatus',
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => <StatusBadge status={row.original.displayStatus} />,
        enableSorting: false,
        size: 105,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />
        ),
        enableSorting: false,
        size: 65,
        cell: ({ row }) => {
          const original = row.original;
          const isRejecting = rejectingId === original.id;

          if (original.stage === STAGE.PR_NO_PO) {
            if (!canAdd) {
              return null;
            }
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <Link
                  to="/purchase/create-purchase-order-requests"
                  state={{ ...original, isGeneratePo: true }}
                  className="text-[#084E92] hover:text-[#063d73] cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                  title="Generate PO"
                >
                  <Plus size={16} />
                </Link>
              </div>
            );
          }

          if (original.stage === STAGE.MANUAL_PURCHASE) {
            if (original.group === 'DRAFT') {
              return (
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  {canEditMp && (
                    <Link
                      to={`/purchase/manual-purchase/edit/${original.id}`}
                      className="text-gray-500 hover:text-blue-600 cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                      title="Edit Manual Purchase"
                    >
                      <SquarePen size={16} />
                    </Link>
                  )}
                  {canDeleteMp && (
                    <button
                      type="button"
                      onClick={() => openDeleteConfirm(original)}
                      className="text-red-400 hover:text-red-600 cursor-pointer p-0.5 rounded hover:bg-red-50 transition"
                      title="Delete Manual Purchase"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                  {!canEditMp && (
                    <Link
                      to={`/purchase/manual-purchase/view/${original.id}`}
                      className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                      title="View Manual Purchase"
                    >
                      <Eye size={16} />
                    </Link>
                  )}
                </div>
              );
            }

            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <Link
                  to={`/purchase/manual-purchase/view/${original.id}`}
                  className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                  title="View Manual Purchase"
                >
                  <Eye size={16} />
                </Link>
              </div>
            );
          }

          if (original.group === 'DRAFT') {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                {canEdit && (
                  <Link
                    to={`/purchase/edit-purchase-order/${original.id}`}
                    state={original}
                    className="text-gray-500 hover:text-blue-600 cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                    title="Continue PO"
                  >
                    <SquarePen size={16} />
                  </Link>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => openDeleteConfirm(original)}
                    className="text-red-400 hover:text-red-600 cursor-pointer p-0.5 rounded hover:bg-red-50 transition"
                    title="Delete PO"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                {!canEdit && (
                  <Link
                    to={`/purchase/purchase-order-detail/${original.id}`}
                    state={original}
                    className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                    title="View PO"
                  >
                    <Eye size={16} />
                  </Link>
                )}
              </div>
            );
          }

          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <Link
                to={`/purchase/purchase-order-detail/${original.id}`}
                state={original}
                className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                title="View PO"
              >
                <Eye size={16} />
              </Link>
            </div>
          );
        },
      },
    ];
  }, [rejectingId, canAdd, canEdit, canDelete, canEditMp, canDeleteMp, navigate, pagination.pageIndex, pagination.pageSize]);

  const groupCounts = useMemo(() => {
    const counts = {
      AWAITING_PO: prList.length,
      DRAFT: 0,
      PENDING_APPROVAL: 0,
      IN_PROGRESS: 0,
      APPROVED: 0,
      CLOSED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };
    (poRawList || []).forEach((p) => {
      const group = PO_STATUS_GROUP[p.rawStatus];
      if (group && counts[group] !== undefined) {
        counts[group] += 1;
      }
    });
    if (includesManualPurchases) {
      (manualPurchaseList || []).forEach((mp) => {
        if (mp.group && counts[mp.group] !== undefined) {
          counts[mp.group] += 1;
        }
      });
    }
    return counts;
  }, [prList, poRawList, manualPurchaseList, includesManualPurchases]);

  const filteredRequests = useMemo(() => {
    const keyword = search.toLowerCase().trim();

    let rows = combinedList;
    if (keyword) {
      rows = combinedList.filter((item) => {
        return (
          (item.prCode || '').toLowerCase().includes(keyword) ||
          (item.raisedBy || '').toLowerCase().includes(keyword) ||
          (item.createdByName || '').toLowerCase().includes(keyword) ||
          (item.poCode || '').toLowerCase().includes(keyword) ||
          (item.outlet || '').toLowerCase().includes(keyword) ||
          (item.vendorName || '').toLowerCase().includes(keyword) ||
          (item.subOutletName || '').toLowerCase().includes(keyword)
        );
      });
    }
    if (isAwaitingPoOnly) {
      return rows.slice().sort(sortByDateDesc);
    }
    return rows;
  }, [combinedList, search, isAwaitingPoOnly]);

  const totalCount = useMemo(() => {
    const mpCount = includesManualPurchases ? (mpTotalElements || manualPurchaseList.length) : 0;
    if (isAwaitingPoOnly) {
      return prList.length;
    }
    if (isAllGroups) {
      return (poTotalElements || poRawList.length) + prList.length + mpCount;
    }
    return (poTotalElements || poRawList.length) + mpCount;
  }, [
    isAwaitingPoOnly,
    isAllGroups,
    includesManualPurchases,
    prList.length,
    poTotalElements,
    poRawList.length,
    mpTotalElements,
    manualPurchaseList.length,
  ]);

  const displayRequests = useMemo(() => {
    if (totalCount > 0 && totalCount === combinedList.length && filteredRequests.length > pagination.pageSize) {
      const start = pagination.pageIndex * pagination.pageSize;
      return filteredRequests.slice(start, start + pagination.pageSize);
    }
    return filteredRequests;
  }, [filteredRequests, totalCount, combinedList.length, pagination.pageIndex, pagination.pageSize]);

  const pageCount = useMemo(() => {
    if (!isAwaitingPoOnly && totalCount === combinedList.length) {
      return Math.max(1, Math.ceil(totalCount / pagination.pageSize));
    }
    if (poTotalPages > 0 && !isAwaitingPoOnly) return poTotalPages;
    return Math.max(1, Math.ceil(totalCount / pagination.pageSize));
  }, [poTotalPages, isAwaitingPoOnly, totalCount, combinedList.length, pagination.pageSize]);

  const table = useReactTable({
    data: displayRequests,
    columns,
    state: { pagination, rowSelection, sorting },
    manualPagination: true,
    manualSorting: true,
    pageCount,
    onPaginationChange: handlePaginationChange,
    onRowSelectionChange: setRowSelection,
    onSortingChange,
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const loading = prLoading || poLoading || mpLoading;

  if (!canView && !canViewMp) {
    return <AccessDenied pageTitle="Generate Purchase Order" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Generate Purchase Order"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E7EAF0] text-[#101828] text-xs font-semibold hover:bg-gray-50 transition shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#084E92]" />
                PO Reports
              </button>
              {canAddMp && (
                <HeaderActionButton
                  to="/purchase/manual-purchase/create"
                  variant="outline"
                >
                  Manual Purchase
                </HeaderActionButton>
              )}
              {canAdd && (
                <HeaderActionButton to="/purchase/create-purchase-order-requests">
                  Create New PO
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <StatCard
            icon={<ClipboardList size={18} />}
            iconBg="#EEF2FE"
            iconFg="#2952E3"
            label="Total Requests"
            value={combinedList.length}
          />
          <StatCard
            icon={<Package size={18} />}
            iconBg="#FDF1E3"
            iconFg="#B5590B"
            label="Awaiting PO"
            value={groupCounts.AWAITING_PO || 0}
          />
          <StatCard
            icon={<CircleCheck size={18} />}
            iconBg="#FEF6E7"
            iconFg="#B7791F"
            label="Draft"
            value={groupCounts.DRAFT || 0}
          />
          <StatCard
            icon={<CircleX size={18} />}
            iconBg="#EEF2FE"
            iconFg="#2952E3"
            label="Sent for Approval"
            value={groupCounts.PENDING_APPROVAL || 0}
          />
        </div>

        {/* Search + unit dropdown + status dropdown, aligned in one row */}
        <div className="flex items-center gap-3 mb-5 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              placeholder="Search by PR Code, PO Code, or Raised By..."
            />
          </div>

          <CompanyScopeFilter />

          {showUnitDropdown && (
            <UnitDropdown units={units} selectedUnitId={selectedUnitId} onChange={setSelectedUnitId} />
          )}

          <MasterStatusDropdown value={activeGroup} onChange={setActiveGroup} />
        </div>

        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading purchase orders…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalCount}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl">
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
      </div>

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteSaving}
        title={
          deleteTarget?.stage === STAGE.MANUAL_PURCHASE
            ? 'Delete Manual Purchase'
            : 'Delete Purchase Order'
        }
      />

      <PurchaseExportReportModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        categoryKey="PO"
      />
    </Container>
  );
};

export default PurchaseOrderRequest;