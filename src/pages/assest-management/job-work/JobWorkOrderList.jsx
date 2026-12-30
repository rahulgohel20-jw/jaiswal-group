import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FilePlus2,
  History,
  Printer,
  Send,
  SquarePen,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { CodeCell } from '@/components/common/CodeCell';
import { AccessDenied } from '@/components/common/AccessDenied';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import SearchableSelect from '@/utils/SearchableSelect';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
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
import { usePagePermissions } from '@/utils/permissions';
import { useServerSort } from '@/hooks/useServerSort';
import { getUserIdFromToken } from '@/utils/auth';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import {
  cancelJobWorkOrder,
  deleteJobWorkOrder,
  downloadJobWorkOrderPdf,
  getJobWorkOrdersPaginated,
  issueJobWorkOrder,
  markJobWorkOrderReturned,
} from '@/services/apiServices';
import {
  getJwoStatusMeta,
  JWO_STATUS,
  JWO_STATUS_OPTIONS,
  openBlobPdf,
} from './jobWorkUtils';

const StatCard = ({ icon, iconBg, iconFg, label, value }) => (
  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
    <div
      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
      style={{ background: iconBg, color: iconFg }}
    >
      {icon}
    </div>
    <div className="flex flex-col items-end text-right">
      <span className="text-xs font-semibold text-[#00376C]">{label}</span>
      <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">{value}</span>
    </div>
  </div>
);

const JobWorkOrderList = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions([
    'Job Work Orders',
    'Job Work Order',
    'Asset Maintenance',
    'Assets',
  ]);

  const {
    loading: scopeLoading,
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    isOutletUser,
  } = useOrgScope();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pageInfo, setPageInfo] = useState({ totalPages: 0, totalElements: 0 });
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  const { sortBy, direction, sorting, onSortingChange } = useServerSort({
    defaultSortBy: 'id',
    defaultDirection: 'DESC',
    columnToField: {
      jwoNumber: 'jwoNumber',
      jwoDate: 'jwoDate',
      repairCost: 'repairCost',
    },
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [debouncedSearch, statusFilter, fromDate, toDate, selectedUnitId, effectiveOutletId, sortBy, direction]);

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId]);

  const loadOrders = useCallback(async () => {
    if (scopeLoading) return;
    setLoading(true);
    try {
      const res = await getJobWorkOrdersPaginated({
        page: pagination.pageIndex,
        size: pagination.pageSize,
        sortBy,
        direction,
        organizationId: resolvedOrgId || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: debouncedSearch || undefined,
      });
      const data = res?.data?.data ?? res?.data ?? {};
      setRows(Array.isArray(data.content) ? data.content : []);
      setPageInfo({
        totalPages: Number(data.totalPages || 0),
        totalElements: Number(data.totalElements || 0),
      });
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to load Job Work Orders.'));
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
    resolvedOrgId,
    statusFilter,
    fromDate,
    toDate,
    debouncedSearch,
  ]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleIssue = async (row) => {
    setActionLoadingId(row.id);
    try {
      await issueJobWorkOrder(row.id, getUserIdFromToken());
      notify.success(`JWO ${row.jwoNumber} issued. Asset is now Out for Repair.`);
      loadOrders();
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to issue JWO.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkReturned = async (row) => {
    setActionLoadingId(row.id);
    try {
      await markJobWorkOrderReturned(row.id, { userId: getUserIdFromToken() });
      notify.success(`Asset for ${row.jwoNumber} marked as returned.`);
      loadOrders();
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to mark asset returned.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancel = async (row) => {
    setActionLoadingId(row.id);
    try {
      await cancelJobWorkOrder(row.id, { userId: getUserIdFromToken() });
      notify.success(`JWO ${row.jwoNumber} cancelled.`);
      loadOrders();
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to cancel JWO.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePrintPdf = async (row) => {
    setActionLoadingId(row.id);
    try {
      const res = await downloadJobWorkOrderPdf(row.id);
      openBlobPdf(res.data, `${row.jwoNumber || `JWO-${row.id}`}.pdf`);
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to download JWO PDF.'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSaving(true);
    try {
      await deleteJobWorkOrder(deleteTarget.id, getUserIdFromToken());
      notify.success('Draft Job Work Order deleted.');
      setDeleteTarget(null);
      loadOrders();
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to delete JWO.'));
    } finally {
      setDeleteSaving(false);
    }
  };

  const stats = useMemo(() => {
    const outForRepair = rows.filter(
      (r) => r.status === JWO_STATUS.ISSUED || r.status === JWO_STATUS.IN_REPAIR
    ).length;
    const completed = rows.filter((r) => r.status === JWO_STATUS.COMPLETED).length;
    const totalSpend = rows.reduce((sum, r) => sum + Number(r.repairCost || 0), 0);
    return {
      total: pageInfo.totalElements,
      outForRepair,
      completed,
      totalSpend,
    };
  }, [rows, pageInfo.totalElements]);

  const columns = useMemo(
    () => [
      {
        id: 'jwoNumber',
        accessorKey: 'jwoNumber',
        size: 155,
        header: ({ column }) => <DataGridColumnHeader column={column} title="JWO Number" />,
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <CodeCell
              code={row.original.jwoNumber}
              onClick={() => navigate(`/assets/job-work-orders/view/${row.original.id}`)}
            />
          </div>
        ),
      },
      {
        id: 'jwoDate',
        accessorKey: 'jwoDate',
        size: 110,
        header: ({ column }) => <DataGridColumnHeader column={column} title="JWO Date" />,
        cell: ({ row }) => <span className="text-xs text-gray-700 whitespace-nowrap">{row.original.jwoDate || '—'}</span>,
      },
      {
        id: 'assetName',
        accessorKey: 'assetName',
        size: 210,
        enableSorting: false,
        header: 'Asset',
        cell: ({ row }) => (
          <div className="min-w-[180px] max-w-[220px]">
            <p className="text-xs font-semibold text-gray-900 truncate" title={row.original.assetName}>
              {row.original.assetName || '—'}
            </p>
            <p className="text-[11px] text-gray-500 truncate">
              {row.original.assetCode} {row.original.assetCategoryName ? `• ${row.original.assetCategoryName}` : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'subOutletName',
        accessorKey: 'subOutletName',
        size: 150,
        enableSorting: false,
        header: 'Site / Unit',
        cell: ({ row }) => (
          <span className="text-xs text-gray-700 whitespace-nowrap block max-w-[150px] truncate" title={row.original.subOutletName || row.original.organizationName}>
            {row.original.subOutletName || row.original.organizationName || '—'}
          </span>
        ),
      },
      {
        id: 'vendorName',
        accessorKey: 'vendorName',
        size: 160,
        enableSorting: false,
        header: 'Supplier',
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-800 whitespace-nowrap block max-w-[160px] truncate" title={row.original.vendorName}>
            {row.original.vendorName || '—'}
          </span>
        ),
      },
      {
        id: 'faultDescription',
        accessorKey: 'faultDescription',
        size: 200,
        enableSorting: false,
        header: 'Fault Description',
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 line-clamp-2 min-w-[160px] max-w-[220px]" title={row.original.faultDescription}>
            {row.original.faultDescription || '—'}
          </span>
        ),
      },
      {
        id: 'expectedReturnDate',
        accessorKey: 'expectedReturnDate',
        size: 145,
        enableSorting: false,
        header: 'Return Date',
        cell: ({ row }) => (
          <div className="text-xs text-gray-700 whitespace-nowrap">
            <div>Exp: {row.original.expectedReturnDate || '—'}</div>
            {row.original.actualReturnDate && (
              <div className="text-emerald-600 font-medium">Act: {row.original.actualReturnDate}</div>
            )}
          </div>
        ),
      },
      {
        id: 'status',
        accessorKey: 'status',
        size: 165,
        enableSorting: false,
        header: 'JWO Status',
        cell: ({ row }) => {
          const meta = getJwoStatusMeta(row.original.status);
          return (
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${meta.badge}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dot}`} />
              {meta.label}
            </span>
          );
        },
      },
      {
        id: 'purchaseCode',
        accessorKey: 'purchaseCode',
        size: 145,
        enableSorting: false,
        header: 'Purchase Invoice',
        cell: ({ row }) =>
          row.original.manualPurchaseId ? (
            <Link
              to={`/purchase/manual-purchase/view/${row.original.manualPurchaseId}`}
              className="text-xs font-semibold text-[#084E92] hover:underline whitespace-nowrap"
            >
              {row.original.purchaseCode}
            </Link>
          ) : (
            <span className="text-xs text-gray-400 whitespace-nowrap">Pending</span>
          ),
      },
      {
        id: 'repairCost',
        accessorKey: 'repairCost',
        size: 120,
        header: ({ column }) => <DataGridColumnHeader column={column} title="Repair Cost" />,
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-900 whitespace-nowrap">
            {Number(row.original.repairCost || 0) > 0 ? formatCurrency(row.original.repairCost) : '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        size: 170,
        enableSorting: false,
        header: 'Actions',
        cell: ({ row }) => {
          const r = row.original;
          const busy = actionLoadingId === r.id;
          const isDraft = r.status === JWO_STATUS.DRAFT;
          const isIssued = r.status === JWO_STATUS.ISSUED || r.status === JWO_STATUS.IN_REPAIR;
          const canBill =
            !r.manualPurchaseId &&
            (r.status === JWO_STATUS.ISSUED ||
              r.status === JWO_STATUS.IN_REPAIR ||
              r.status === JWO_STATUS.RETURNED_PENDING_INVOICE);

          return (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                title="View Details"
                onClick={() => navigate(`/assets/job-work-orders/view/${r.id}`)}
                className="p-1.5 rounded-lg text-gray-500 hover:text-[#084E92] hover:bg-blue-50"
              >
                <Eye size={15} />
              </button>
              {isDraft && canEdit && (
                <button
                  type="button"
                  title="Edit Draft"
                  onClick={() => navigate(`/assets/job-work-orders/edit/${r.id}`)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-amber-600 hover:bg-amber-50"
                >
                  <SquarePen size={15} />
                </button>
              )}
              {isDraft && canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  title="Issue JWO (Send for Repair)"
                  onClick={() => handleIssue(r)}
                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50"
                >
                  <Send size={15} />
                </button>
              )}
              {canBill && (
                <button
                  type="button"
                  title="Create Purchase Invoice against JWO"
                  onClick={() => navigate(`/purchase/manual-purchase/create?jwoId=${r.id}`)}
                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50"
                >
                  <FilePlus2 size={15} />
                </button>
              )}
              {isIssued && canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  title="Mark Asset Returned"
                  onClick={() => handleMarkReturned(r)}
                  className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50"
                >
                  <CheckCircle2 size={15} />
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                title="Print / Download JWO PDF"
                onClick={() => handlePrintPdf(r)}
                className="p-1.5 rounded-lg text-gray-600 hover:text-[#084E92] hover:bg-gray-100"
              >
                <Printer size={15} />
              </button>
              {(isDraft || isIssued) && !r.manualPurchaseId && canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  title="Cancel JWO"
                  onClick={() => handleCancel(r)}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                >
                  <XCircle size={15} />
                </button>
              )}
              {isDraft && canDelete && (
                <button
                  type="button"
                  title="Delete Draft"
                  onClick={() => setDeleteTarget(r)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [actionLoadingId, canDelete, canEdit, navigate]
  );

  const table = useReactTable({
    data: rows,
    columns,
    pageCount: pageInfo.totalPages,
    state: { pagination, sorting },
    manualPagination: true,
    manualSorting: true,
    onPaginationChange: setPagination,
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) return <AccessDenied />;

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-4">
        <PageHeader
          title="Job Work Orders"
          description="Manage asset repairs sent to external suppliers and track return status"
          actions={
            <div className="flex items-center gap-2 flex-wrap">
              <HeaderActionButton
                variant="outline"
                icon={History}
                onClick={() => navigate('/assets/repair-history')}
                label="Repair History"
              />
              {canAdd && (
                <HeaderActionButton
                  onClick={() => navigate('/assets/job-work-orders/create')}
                  label="Create JWO"
                />
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          icon={<ClipboardList size={18} />}
          iconBg="#EFF6FF"
          iconFg="#084E92"
          label="Total JWOs"
          value={stats.total}
        />
        <StatCard
          icon={<Wrench size={18} />}
          iconBg="#FEF3C7"
          iconFg="#B45309"
          label="Out for Repair (Page)"
          value={stats.outForRepair}
        />
        <StatCard
          icon={<CheckCircle2 size={18} />}
          iconBg="#ECFDF5"
          iconFg="#047857"
          label="Completed (Page)"
          value={stats.completed}
        />
        <StatCard
          icon={<Clock size={18} />}
          iconBg="#F5F3FF"
          iconFg="#6D28D9"
          label="Repair Spend (Page)"
          value={formatCurrency(stats.totalSpend)}
        />
      </div>

      <Card className="border-[#E2E8F0] rounded-2xl shadow-sm overflow-visible">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <SearchBar
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Search JWO no, asset, supplier, fault..."
            />
          </div>
          {showUnitDropdown && (
            <div className="w-52 shrink-0">
              <SearchableSelect
                name="unitId"
                options={[
                  { value: '', label: 'All Units / Companies' },
                  ...units.map((u) => ({
                    value: String(u.id),
                    label: u.companyNameEnglish || u.name,
                  })),
                ]}
                value={selectedUnitId ? String(selectedUnitId) : ''}
                onChange={(e) => setSelectedUnitId(e?.target?.value ? Number(e.target.value) : null)}
                placeholder="Filter by Company"
              />
            </div>
          )}
          <div className="w-48 shrink-0">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 rounded-xl bg-white">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {JWO_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#E2E8F0] text-xs text-gray-700 bg-white"
              title="From Date"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#E2E8F0] text-xs text-gray-700 bg-white"
              title="To Date"
            />
          </div>
        </div>

        <DataGrid table={table} recordCount={pageInfo.totalElements} isLoading={loading}>
          <CardTable>
            <ScrollArea className="w-full">
              <DataGridTable />
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
          </CardTable>
          <CardFooter className="border-t border-[#E2E8F0] px-4 py-3">
            <DataGridPagination />
          </CardFooter>
        </DataGrid>
      </Card>
      </div>

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleteSaving}
        title="Delete Draft Job Work Order"
        message={`Are you sure you want to delete draft JWO ${deleteTarget?.jwoNumber || ''}?`}
      />
    </Container>
  );
};

export default JobWorkOrderList;
