import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ClipboardList,
  CheckCircle2,
  Clock,
  Eye,
  SquarePen,
  Trash2,
  Loader2,
  Store,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { CodeCell } from '@/components/common/CodeCell';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '@/utils/SearchableSelect';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { usePagePermissions } from '@/utils/permissions';
import { useServerSort } from '@/hooks/useServerSort';
import { getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import {
  deleteManualPurchase,
  getManualPurchasesPaginated,
} from '@/services/apiServices';
import {
  formatDisplayDate,
  getManualPurchaseStatusLabel,
  getPurchaseTypeLabel,
  MANUAL_PURCHASE_STATUS,
  MANUAL_PURCHASE_STATUS_OPTIONS,
  normalizeManualPurchaseStatus,
  PURCHASE_TYPES,
  STATUS_COLORS,
} from './manualPurchaseUtils';

const COLUMN_TO_SORT_FIELD = {
  purchaseDate: 'purchaseDate',
  netAmount: 'totalAmount',
};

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

const ManualPurchaseListing = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions([
    'Manual Purchase',
    'Manual Purchases',
    'Manual Purchase List',
  ]);

  const {
    loading: scopeLoading,
    error: scopeError,
    isMultiCompanyMode,
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    isOutletUser,
    retry: retryScope,
  } = useOrgScope();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [pageInfo, setPageInfo] = useState({ totalPages: 0, totalElements: 0 });
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [purchaseTypeFilter, setPurchaseTypeFilter] = useState('ALL');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const { sortBy, direction, sorting, onSortingChange } = useServerSort({
    defaultSortBy: 'createdAt',
    defaultDirection: 'DESC',
    columnToField: COLUMN_TO_SORT_FIELD,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [
    debouncedSearch,
    statusFilter,
    purchaseTypeFilter,
    selectedUnitId,
    effectiveOutletId,
    sortBy,
    direction,
  ]);

  const handlePaginationChange = useCallback((updater) => {
    setPagination((old) => {
      const next = typeof updater === 'function' ? updater(old) : updater;
      if (next.pageSize !== old.pageSize) {
        return { ...next, pageIndex: 0 };
      }
      return next;
    });
  }, []);

  const resolvedOutletFilterId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    if (isMultiCompanyMode && Array.isArray(effectiveOutletIds) && effectiveOutletIds.length > 0) {
      return effectiveOutletIds;
    }
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId, isMultiCompanyMode, effectiveOutletIds]);

  const loadManualPurchases = useCallback(async () => {
    if (scopeLoading) return;
    setLoading(true);
    setFetchError(null);
    try {
      const params = {
        page: pagination.pageIndex,
        size: pagination.pageSize,
        sortBy,
        direction,
      };
      if (resolvedOutletFilterId) {
        params.outletId = resolvedOutletFilterId;
        params.organizationId = resolvedOutletFilterId;
      }
      params.status =
        statusFilter === 'ALL' || statusFilter === 'DRAFT' ? 'PENDING' : statusFilter;
      if (purchaseTypeFilter !== 'ALL') params.purchaseType = purchaseTypeFilter;
      if (debouncedSearch) params.search = debouncedSearch;

      const res = await getManualPurchasesPaginated(params);
      const body = res?.data || {};
      const pageData = body?.data && !Array.isArray(body.data) ? body.data : body;
      const list = Array.isArray(pageData?.content)
        ? pageData.content
        : Array.isArray(body?.data)
          ? body.data
          : Array.isArray(pageData?.items)
            ? pageData.items
            : Array.isArray(pageData)
              ? pageData
              : [];

      const normalized = list.map((item) => {
        const net =
          item.netAmount ??
          item.totalAmount ??
          item.grandTotal ??
          item.finalAmount ??
          0;
        return {
          ...item,
          displayCode:
            item.manualPurchaseCode ||
            item.purchaseCode ||
            item.code ||
            `MP-${item.id}`,
          displayVendor: item.isWalkInVendor
            ? item.walkInVendorName || 'Walk-In Vendor'
            : item.vendorName ||
              item.vendorCompanyName ||
              (item.vendorId ? `Vendor #${item.vendorId}` : '—'),
          displayOutlet:
            item.outletName ||
            item.organizationName ||
            (item.outletId || item.organizationId
              ? `Unit #${item.outletId || item.organizationId}`
              : '—'),
          displayStatus: normalizeManualPurchaseStatus(item.status),
          displayNetAmount: Number(net) || 0,
          displayPaidAmount: Number(item.paidAmount) || 0,
        };
      });

      setRows(normalized);
      setPageInfo({
        totalPages:
          pageData?.totalPages ??
          body?.totalPages ??
          Math.max(1, Math.ceil((pageData?.totalElements ?? normalized.length) / pagination.pageSize)),
        totalElements:
          pageData?.totalElements ??
          body?.totalElements ??
          normalized.length,
      });
    } catch (err) {
      console.error('Failed to load manual purchases:', err);
      setFetchError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          'Failed to load manual purchases.'
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [
    scopeLoading,
    pagination.pageIndex,
    pagination.pageSize,
    sortBy,
    direction,
    resolvedOutletFilterId,
    statusFilter,
    purchaseTypeFilter,
    debouncedSearch,
  ]);

  useEffect(() => {
    loadManualPurchases();
  }, [loadManualPurchases]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeleteSaving(true);
    try {
      const userId = getUserIdFromToken();
      await deleteManualPurchase(deleteTarget.id, userId ? { userId } : {});
      setDeleteTarget(null);
      loadManualPurchases();
    } catch (err) {
      console.error('Failed to delete manual purchase:', err);
      notify.error(err, 'Failed to delete manual purchase.');
    } finally {
      setDeleteSaving(false);
    }
  };

  const stats = useMemo(() => {
    let draftCount = 0;
    let approvedCount = 0;
    rows.forEach((r) => {
      if (r.displayStatus === MANUAL_PURCHASE_STATUS.APPROVED) approvedCount += 1;
      else if (
        r.displayStatus === MANUAL_PURCHASE_STATUS.PENDING ||
        r.displayStatus === MANUAL_PURCHASE_STATUS.IN_PROGRESS
      ) {
        draftCount += 1;
      }
    });
    return {
      total: pageInfo.totalElements || rows.length,
      draftCount,
      approvedCount,
    };
  }, [rows, pageInfo.totalElements]);

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 55,
      },
      {
        accessorKey: 'displayCode',
        header: ({ column }) => (
          <DataGridColumnHeader title="PURCHASE CODE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <CodeCell
            code={row.original.displayCode}
            maxWidth="max-w-full"
            className="text-xs"
            onClick={() => navigate(`/purchase/manual-purchase/view/${row.original.id}`)}
          />
        ),
        enableSorting: false,
        size: 145,
      },
      {
        accessorKey: 'purchaseDate',
        header: ({ column }) => (
          <DataGridColumnHeader title="DATE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-[#475467] whitespace-nowrap">
            {formatDisplayDate(row.original.purchaseDate)}
          </span>
        ),
        enableSorting: true,
        size: 105,
      },
      {
        accessorKey: 'displayOutlet',
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <span
              className="block truncate text-xs font-medium text-gray-800"
              title={row.original.displayOutlet}
            >
              {row.original.displayOutlet}
            </span>
            {row.original.subOutletName && (
              <span className="block truncate text-[10px] text-gray-400">
                {row.original.subOutletName}
              </span>
            )}
          </div>
        ),
        enableSorting: false,
        size: 140,
      },
      {
        accessorKey: 'displayVendor',
        header: ({ column }) => (
          <DataGridColumnHeader title="VENDOR" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="truncate text-xs font-medium text-gray-800"
                  title={r.displayVendor}
                >
                  {r.displayVendor}
                </span>
                {r.isWalkInVendor && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[9px] font-semibold text-amber-700 shrink-0">
                    <Store size={9} />
                    Walk-In
                  </span>
                )}
              </div>
              {r.isWalkInVendor && r.walkInVendorPhone && (
                <span className="block truncate text-[10px] text-gray-400">
                  {r.walkInVendorPhone}
                </span>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 185,
      },
      {
        accessorKey: 'purchaseType',
        header: ({ column }) => (
          <DataGridColumnHeader title="PURCHASE TYPE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-700 whitespace-nowrap">
            {getPurchaseTypeLabel(row.original.purchaseType)}
          </span>
        ),
        enableSorting: false,
        size: 130,
      },
      {
        accessorKey: 'netAmount',
        header: ({ column }) => (
          <DataGridColumnHeader title="NET AMOUNT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-bold text-gray-900 font-mono whitespace-nowrap">
            {formatCurrency(row.original.displayNetAmount)}
          </span>
        ),
        enableSorting: true,
        size: 115,
      },
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const status = row.original.displayStatus;
          const color = STATUS_COLORS[status]?.text || 'text-gray-600';
          return (
            <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>
              {getManualPurchaseStatusLabel(status)}
            </span>
          );
        },
        enableSorting: false,
        size: 90,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />
        ),
        enableSorting: false,
        size: 95,
        cell: ({ row }) => {
          const item = row.original;
          const isDraft = item.displayStatus === MANUAL_PURCHASE_STATUS.PENDING;
          const isEditable =
            isDraft ||
            item.displayStatus === MANUAL_PURCHASE_STATUS.IN_PROGRESS ||
            item.displayStatus === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL;
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <Link
                to={`/purchase/manual-purchase/view/${item.id}`}
                className="text-gray-500 hover:text-green-600 p-1 rounded hover:bg-green-50 transition"
                title="View Manual Purchase"
              >
                <Eye size={16} />
              </Link>
              {canEdit && isEditable && (
                <Link
                  to={`/purchase/manual-purchase/edit/${item.id}`}
                  className="text-gray-500 hover:text-[#084E92] p-1 rounded hover:bg-blue-50 transition"
                  title="Edit Manual Purchase"
                >
                  <SquarePen size={16} />
                </Link>
              )}
              {canDelete && isDraft && (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      id: item.id,
                      itemLabel: item.displayCode,
                    })
                  }
                  className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition cursor-pointer"
                  title="Delete Manual Purchase"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [navigate, canEdit, canDelete, pagination.pageIndex, pagination.pageSize]
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    manualSorting: true,
    pageCount: pageInfo.totalPages || 1,
    onPaginationChange: handlePaginationChange,
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Manual Purchase" />;
  }

  return (
    <Container width="fluid">
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Manual Purchase"
          description=''
          actions={
            canAdd && (
              <HeaderActionButton to="/purchase/manual-purchase/create">
                Create Manual Purchase
              </HeaderActionButton>
            )
          }
        />

        {scopeError && (
          <div className="rounded-xl border border-[#F0B4BC] bg-[#FBEAEC] px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-[#C0293D]">{scopeError}</span>
            <button
              type="button"
              onClick={retryScope}
              className="text-xs font-semibold text-[#C0293D] underline cursor-pointer bg-transparent border-0"
            >
              Retry
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <StatCard
            icon={<ClipboardList size={18} />}
            iconBg="#EEF2FE"
            iconFg="#2952E3"
            label="Total Purchases"
            value={stats.total}
          />
          <StatCard
            icon={<Clock size={18} />}
            iconBg="#FEF6E7"
            iconFg="#B7791F"
            label="Draft (This Page)"
            value={stats.draftCount}
          />
          <StatCard
            icon={<CheckCircle2 size={18} />}
            iconBg="#ECFDF5"
            iconFg="#059669"
            label="Approved (This Page)"
            value={stats.approvedCount}
          />
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={() => setSearchInput('')}
              placeholder="Search by code or vendor name..."
            />
          </div>

          <CompanyScopeFilter />

          {showUnitDropdown && (
            <div className="w-full sm:w-52 shrink-0">
              <SearchableSelect
                name="unit"
                value={selectedUnitId ? String(selectedUnitId) : ''}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                options={units.map((u) => ({
                  value: String(u.id),
                  label: u.name,
                }))}
                placeholder={units.length === 0 ? 'No units available' : 'All Units'}
                disabled={units.length === 0}
              />
            </div>
          )}

          <div className="w-full sm:w-44 shrink-0">
            <Select value={purchaseTypeFilter} onValueChange={setPurchaseTypeFilter}>
              <SelectTrigger className="h-10 w-full rounded-xl border border-[#C3C6D1] bg-white text-sm">
                <SelectValue placeholder="Purchase Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Purchase Types</SelectItem>
                {PURCHASE_TYPES.map((pt) => (
                  <SelectItem key={pt.value} value={pt.value}>
                    {pt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-full sm:w-44 shrink-0">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-10 w-full rounded-xl border border-[#C3C6D1] bg-white text-sm">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                {MANUAL_PURCHASE_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading manual purchases…
            </div>
          ) : fetchError ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-8 px-6 text-sm">
              <span className="text-[#C0293D]">{fetchError}</span>
              <button
                type="button"
                onClick={loadManualPurchases}
                className="font-semibold text-[#084E92] underline cursor-pointer bg-transparent border-0"
              >
                Retry
              </button>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={pageInfo.totalElements}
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
                <CardTable className="w-full overflow-x-auto">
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
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteSaving) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteSaving}
        title="Delete Manual Purchase"
      />
    </Container>
  );
};

export default ManualPurchaseListing;
