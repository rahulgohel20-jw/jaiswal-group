import { useCallback, useEffect, useMemo, useState } from 'react';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { CheckCircle2, Eye, Loader2, RefreshCw, SquarePen, Trash2, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router';
import { notify } from '@/utils/toast';
import {
  deleteVendorById,
  getVendorsPaginated,
  updateVendorApprovalStatus,
} from '@/services/apiServices';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { Container } from '@/components/common/container';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { usePagePermissions } from '@/utils/permissions';
import { getUserIdFromToken } from '@/utils/auth';
import {
  VENDOR_APPROVAL_FILTER_OPTIONS,
  VENDOR_APPROVAL_STATUS,
  extractPaginatedVendors,
  mapVendorToRow,
} from './vendorHelper';
import {
  VendorApprovalModal,
  VendorStatusBadge,
  VendorStatusFilter,
  VendorTruncatedCell,
} from './VendorStatusComponents';

const str = (val) => String(val ?? '');

const VendorApproval = () => {
  const navigate = useNavigate();
  const { canView } = usePagePermissions([
    'Vendor Approval',
    'Vendor Approval List',
    'Approve Vendor',
  ]);

  const [vendors, setVendors] = useState([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);

  const [approvalModal, setApprovalModal] = useState({
    isOpen: false,
    vendor: null,
    targetStatus: null,
    saving: false,
  });

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (statusFilter === 'ALL') {
        const [pendingRes, rejectedRes] = await Promise.all([
          getVendorsPaginated({
            page: 0,
            pageSize: 500,
            status: VENDOR_APPROVAL_STATUS.PENDING,
          }),
          getVendorsPaginated({
            page: 0,
            pageSize: 500,
            status: VENDOR_APPROVAL_STATUS.REJECTED,
          }),
        ]);
        const pendingList = extractPaginatedVendors(pendingRes, 500).list;
        const rejectedList = extractPaginatedVendors(rejectedRes, 500).list;
        const mergedMap = new Map();
        [...pendingList, ...rejectedList].forEach((raw) => {
          const mapped = mapVendorToRow(raw);
          if (
            mapped.id != null &&
            (mapped.status === VENDOR_APPROVAL_STATUS.PENDING ||
              mapped.status === VENDOR_APPROVAL_STATUS.REJECTED)
          ) {
            mergedMap.set(mapped.id, mapped);
          }
        });
        const combined = Array.from(mergedMap.values()).sort(
          (a, b) => Number(b.id || 0) - Number(a.id || 0),
        );
        setVendors(combined);
        setTotalElements(combined.length);
        setTotalPages(Math.max(1, Math.ceil(combined.length / (pagination.pageSize || 10))));
      } else {
        const params = {
          page: pagination.pageIndex,
          pageSize: pagination.pageSize,
          status: statusFilter,
        };
        const res = await getVendorsPaginated(params);
        const { list, totalElements: total, totalPages: pages } = extractPaginatedVendors(
          res,
          pagination.pageSize,
        );
        const onlyApprovalRows = list
          .map(mapVendorToRow)
          .filter(
            (v) =>
              v.status === VENDOR_APPROVAL_STATUS.PENDING ||
              v.status === VENDOR_APPROVAL_STATUS.REJECTED,
          );
        setVendors(onlyApprovalRows);
        setTotalElements(total);
        setTotalPages(pages);
      }
    } catch (err) {
      console.error(err);
      setError('Failed to load vendor approval list. Please try again.');
      setVendors([]);
      setTotalElements(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [pagination.pageIndex, pagination.pageSize, statusFilter]);

  useEffect(() => {
    if (!canView) return;
    fetchVendors();
  }, [canView, fetchVendors]);

  const term = search.trim().toLowerCase();

  const filteredVendors = useMemo(() => {
    const base = vendors.filter(
      (v) =>
        v.status === VENDOR_APPROVAL_STATUS.PENDING ||
        v.status === VENDOR_APPROVAL_STATUS.REJECTED,
    );
    return term
      ? base.filter((v) =>
          [v.name, v.vendorCode, v.emailid, v.company, v.mobile].some((field) =>
            str(field).toLowerCase().includes(term),
          ),
        )
      : base;
  }, [vendors, term]);

  const displayedVendors = useMemo(() => {
    if (statusFilter !== 'ALL') return filteredVendors;
    const start = pagination.pageIndex * pagination.pageSize;
    return filteredVendors.slice(start, start + pagination.pageSize);
  }, [filteredVendors, statusFilter, pagination.pageIndex, pagination.pageSize]);

  const effectiveTotalElements =
    statusFilter === 'ALL' ? filteredVendors.length : totalElements;
  const effectiveTotalPages =
    statusFilter === 'ALL'
      ? Math.max(1, Math.ceil(filteredVendors.length / (pagination.pageSize || 10)))
      : totalPages;

  const handleStatusChange = (val) => {
    setStatusFilter(val);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  };

  const handleEdit = useCallback(
    (vendor) => {
      navigate('/vendors/add-vendor', {
        state: {
          vendorId: vendor.id,
          isEdit: true,
          fromApproval: true,
        },
      });
    },
    [navigate],
  );

  const openApprovalModal = useCallback((vendor, targetStatus) => {
    setApprovalModal({
      isOpen: true,
      vendor,
      targetStatus,
      saving: false,
    });
  }, []);

  const closeApprovalModal = useCallback(() => {
    setApprovalModal((prev) =>
      prev.saving
        ? prev
        : { isOpen: false, vendor: null, targetStatus: null, saving: false },
    );
  }, []);

  const openDeleteConfirm = useCallback((vendor) => {
    setDeleteTarget({
      id: vendor.id,
      itemLabel: vendor.name || vendor.company || vendor.vendorCode,
    });
    setShowDeleteConfirm(true);
  }, []);

  const closeDeleteConfirm = useCallback(() => {
    if (deleteSaving) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  }, [deleteSaving]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setDeleteSaving(true);
    try {
      await deleteVendorById(deleteTarget.id);
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      await fetchVendors();
    } catch (err) {
      console.error(err);
      setError('Failed to delete vendor. Please try again.');
    } finally {
      setDeleteSaving(false);
    }
  };

  const handleConfirmApproval = async (remarks = '') => {
    const { vendor, targetStatus } = approvalModal;
    if (!vendor?.id || !targetStatus) return;

    const userId = getUserIdFromToken();
    setApprovalModal((prev) => ({ ...prev, saving: true }));
    try {
      await updateVendorApprovalStatus(vendor.id, {
        approvedBy: userId,
        status: targetStatus,
        remarks,
        ...(targetStatus === VENDOR_APPROVAL_STATUS.APPROVED ? { isActive: true } : {}),
      });
      notify.success(
        targetStatus === VENDOR_APPROVAL_STATUS.APPROVED
          ? 'Vendor approved and moved to Vendors List.'
          : 'Vendor rejected successfully.',
      );
      setApprovalModal({ isOpen: false, vendor: null, targetStatus: null, saving: false });
      await fetchVendors();
    } catch (err) {
      console.error('Failed to update vendor approval status:', err);
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Failed to update vendor status. Please try again.';
      notify.error(msg);
      setApprovalModal((prev) => ({ ...prev, saving: false }));
    }
  };

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="text-[11px]! font-semibold text-gray-500 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-500">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 50,
      },
      {
        id: 'vendorCode',
        accessorFn: (row) => row.vendorCode,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Vendor Code"
            column={column}
            className="text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) =>
          row.original.vendorCode ? (
            <button
              type="button"
              onClick={() =>
                navigate('/vendors/view-vendor', {
                  state: { vendorId: row.original.id, fromApproval: true },
                })
              }
              className="text-xs text-[#084E92] font-semibold hover:underline cursor-pointer text-left whitespace-nowrap"
            >
              {row.original.vendorCode}
            </button>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          ),
        size: 120,
        enableSorting: false,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Vendor Name"
            column={column}
            className="text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <VendorTruncatedCell
            value={row.original.name}
            widthClass="max-w-[140px]"
            className="font-medium text-xs text-gray-800"
          />
        ),
        size: 155,
        enableSorting: true,
      },
      {
        id: 'email',
        accessorFn: (row) => row.emailid,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Email Address"
            column={column}
            className="text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <VendorTruncatedCell value={row.original.emailid} widthClass="max-w-[160px]" />
        ),
        size: 175,
        enableSorting: false,
      },
      {
        id: 'mobile',
        accessorFn: (row) => row.mobile,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Mobile Number"
            column={column}
            className="text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-800 font-medium whitespace-nowrap">
            {row.original.mobile || '—'}
          </span>
        ),
        size: 110,
        enableSorting: false,
      },
      {
        id: 'company',
        accessorFn: (row) => row.company,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Company"
            column={column}
            className="text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <VendorTruncatedCell value={row.original.company} widthClass="max-w-[140px]" />
        ),
        size: 155,
        enableSorting: false,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            className="text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => <VendorStatusBadge status={row.original.status} />,
        size: 85,
        enableSorting: false,
      },
      {
        id: 'actions',
        header: () => (
          <span className="text-[11px] font-bold text-[#43474F] uppercase tracking-wide whitespace-nowrap">
            Actions
          </span>
        ),
        cell: ({ row }) => {
          const vendor = row.original;
          const isPending = vendor.status === VENDOR_APPROVAL_STATUS.PENDING;
          const isApproved = vendor.status === VENDOR_APPROVAL_STATUS.APPROVED;

          return (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() =>
                  navigate('/vendors/view-vendor', {
                    state: { vendorId: vendor.id, fromApproval: true },
                  })
                }
                className="text-gray-500 hover:text-green-600 p-1 rounded-md hover:bg-green-50 transition cursor-pointer"
                title="View vendor details"
              >
                <Eye size={16} />
              </button>
              {!isApproved && (
                <button
                  type="button"
                  onClick={() => handleEdit(vendor)}
                  className="text-gray-500 hover:text-blue-600 p-1 rounded-md hover:bg-blue-50 transition cursor-pointer"
                  title="Edit vendor"
                >
                  <SquarePen size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => openDeleteConfirm(vendor)}
                className="text-red-300 hover:text-red-600 p-1 rounded-md hover:bg-red-50 transition cursor-pointer"
                title="Delete vendor"
              >
                <Trash2 size={16} />
              </button>
              {isPending && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      openApprovalModal(vendor, VENDOR_APPROVAL_STATUS.APPROVED)
                    }
                    className="text-emerald-600 hover:text-emerald-700 p-1 rounded-md hover:bg-emerald-50 transition cursor-pointer"
                    title="Approve vendor"
                  >
                    <CheckCircle2 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openApprovalModal(vendor, VENDOR_APPROVAL_STATUS.REJECTED)
                    }
                    className="text-rose-500 hover:text-rose-700 p-1 rounded-md hover:bg-rose-50 transition cursor-pointer"
                    title="Reject vendor"
                  >
                    <XCircle size={16} />
                  </button>
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 120,
      },
    ],
    [handleEdit, navigate, openApprovalModal, openDeleteConfirm, pagination.pageIndex, pagination.pageSize],
  );

  const table = useReactTable({
    data: displayedVendors,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    pageCount: effectiveTotalPages,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Vendor Approval List" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Vendor Approval List"
          actions={
            <button
              type="button"
              onClick={fetchVendors}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#C3C6D1] text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 transition cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchVendors} />

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              isStandalone={false}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
              }}
              onClear={() => {
                setSearch('');
                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
              }}
              placeholder="Search by vendor name, code, email..."
            />
          </div>
          <VendorStatusFilter
            value={statusFilter}
            onChange={handleStatusChange}
            options={VENDOR_APPROVAL_FILTER_OPTIONS}
          />
        </div>

        {/* Table */}
        <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading vendor approvals…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={effectiveTotalElements}
              className="w-full"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                headerRow: '[&>th]:px-1.5',
                bodyRow: '[&>td]:px-1.5',
              }}
            >
              <Card className="rounded-t-none border-t-0 w-full shadow-none">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter>
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      <VendorApprovalModal
        isOpen={approvalModal.isOpen}
        onClose={closeApprovalModal}
        onConfirm={handleConfirmApproval}
        vendor={approvalModal.vendor}
        targetStatus={approvalModal.targetStatus}
        saving={approvalModal.saving}
      />

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteSaving}
        title="Delete Vendor"
      />
    </Container>
  );
};

export default VendorApproval;
