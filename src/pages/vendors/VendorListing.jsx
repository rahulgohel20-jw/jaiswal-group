import { useCallback, useEffect, useMemo, useState } from 'react';
import StatusConfirmModal from '@/utils/StatusConfirmModal';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { notify } from '@/utils/toast';
import { getUserIdFromToken } from '@/utils/auth';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel,
} from '@tanstack/react-table';
import {
  Download,
  Eye,
  Loader2,
  SquarePen,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { getVendorsPaginated, updateVendorApprovalStatus } from '@/services/apiServices';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { Container } from '@/components/common/container';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import {
  VENDOR_ACTIVE_FILTER_OPTIONS,
  VENDOR_APPROVAL_STATUS,
  extractPaginatedVendors,
  mapVendorToRow,
} from './vendorHelper';
import {
  VendorStatusBadge,
  VendorStatusFilter,
  VendorTruncatedCell,
} from './VendorStatusComponents';
import MasterExportModal from '../../utils/MasterExportModal';

// Safe string helper so null/undefined API values never crash search or render
const str = (val) => String(val ?? '');

const VendorList = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canView, canExport } = usePagePermissions('Vendors');

  const [vendors, setVendors] = useState([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);

  const [showExportModal, setShowExportModal] = useState(false);
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusSaving, setStatusSaving] = useState(false);

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        page: pagination.pageIndex,
        pageSize: pagination.pageSize,
        status: VENDOR_APPROVAL_STATUS.APPROVED,
        ...(activeFilter === 'ACTIVE'
          ? { isActive: true }
          : activeFilter === 'DEACTIVATED'
            ? { isActive: false }
            : {}),
      };
      const res = await getVendorsPaginated(params);
      const { list, totalElements: total, totalPages: pages } = extractPaginatedVendors(
        res,
        pagination.pageSize,
      );
      const mapped = list
        .map(mapVendorToRow)
        .filter((v) => v.status === VENDOR_APPROVAL_STATUS.APPROVED);
      setVendors(mapped);
      setTotalElements(total);
      setTotalPages(pages);
    } catch (err) {
      console.error(err);
      setError('Failed to load vendors. Please try again.');
      setVendors([]);
      setTotalElements(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [pagination.pageIndex, pagination.pageSize, activeFilter]);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const term = search.trim().toLowerCase();

  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (v.status !== VENDOR_APPROVAL_STATUS.APPROVED) return false;
      if (activeFilter === 'ACTIVE' && !v.isActive) return false;
      if (activeFilter === 'DEACTIVATED' && v.isActive) return false;
      if (!term) return true;
      return [v.name, v.vendorCode, v.emailid, v.company, v.mobile].some((field) =>
        str(field).toLowerCase().includes(term),
      );
    });
  }, [vendors, activeFilter, term]);

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
  };

  const handleActiveFilterChange = (val) => {
    setActiveFilter(val);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  };

  const openStatusConfirm = useCallback((vendor) => {
    const currentActive = Boolean(vendor?.isActive);
    setStatusTarget({
      id: vendor.id,
      status: vendor.status || VENDOR_APPROVAL_STATUS.APPROVED,
      itemLabel: vendor.name || vendor.company || vendor.vendorCode,
      nextActive: !currentActive,
    });
    setShowStatusConfirm(true);
  }, []);

  const closeStatusConfirm = useCallback(() => {
    if (statusSaving) return;
    setShowStatusConfirm(false);
    setStatusTarget(null);
  }, [statusSaving]);

  const confirmStatusChange = async () => {
    if (!statusTarget?.id) return;
    setStatusSaving(true);
    try {
      await updateVendorApprovalStatus(statusTarget.id, {
        approvedBy: getUserIdFromToken(),
        status: statusTarget.status || VENDOR_APPROVAL_STATUS.APPROVED,
        isActive: statusTarget.nextActive,
      });
      notify.success(
        `Vendor ${statusTarget.nextActive ? 'activated' : 'deactivated'} successfully.`,
      );
      setShowStatusConfirm(false);
      setStatusTarget(null);
      await fetchVendors();
    } catch (err) {
      console.error('Failed to update vendor active status:', err);
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Failed to update vendor status. Please try again.';
      notify.error(msg);
    } finally {
      setStatusSaving(false);
    }
  };

  const handleEdit = (vendor) => {
    navigate('/vendors/add-vendor', {
      state: {
        vendorId: vendor.id,
        isEdit: true,
      },
    });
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
          <DataGridColumnHeader title="Vendor Code" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) =>
          row.original.vendorCode ? (
            <button
              type="button"
              onClick={() =>
                navigate('/vendors/view-vendor', {
                  state: { vendorId: row.original.id },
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
          <DataGridColumnHeader title="Vendor Name" column={column} className="text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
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
          <DataGridColumnHeader title="Email Address" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <VendorTruncatedCell
            value={row.original.emailid}
            widthClass="max-w-[160px]"
          />
        ),
        size: 175,
        enableSorting: false,
      },
      {
        id: 'mobile',
        accessorFn: (row) => row.mobile,
        header: ({ column }) => (
          <DataGridColumnHeader title="Mobile Number" column={column} className="text-[11px]! whitespace-nowrap" />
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
          <DataGridColumnHeader title="Company" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <VendorTruncatedCell
            value={row.original.company}
            widthClass="max-w-[140px]"
          />
        ),
        size: 155,
        enableSorting: false,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="Status" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => <VendorStatusBadge status={row.original.status} />,
        size: 85,
        enableSorting: false,
      },
      {
        id: 'isActive',
        accessorFn: (row) => (row.isActive ? 'Active' : 'Deactivated'),
        header: ({ column }) => (
          <DataGridColumnHeader title="Active Status" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const isActive = Boolean(row.original.isActive);
          return (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <label
                className={`relative inline-flex items-center ${
                  canEdit ? 'cursor-pointer' : 'cursor-not-allowed'
                }`}
                title={
                  canEdit
                    ? isActive
                      ? 'Click to deactivate vendor'
                      : 'Click to activate vendor'
                    : isActive
                      ? 'Active'
                      : 'Deactivated'
                }
              >
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={!canEdit}
                  onChange={() => openStatusConfirm(row.original)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-gray-300 rounded-full peer peer-checked:bg-[#084E92] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-5 peer-disabled:opacity-60 peer-disabled:cursor-not-allowed" />
              </label>
              <span
                className={`text-xs font-semibold ${
                  isActive ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {isActive ? 'Active' : 'Deactivated'}
              </span>
            </div>
          );
        },
        size: 135,
        enableSorting: false,
      },
      {
        id: 'actions',
        header: () => (
          <span className="text-[11px] font-bold text-[#43474F] uppercase tracking-wide whitespace-nowrap">
            Actions
          </span>
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() =>
                navigate('/vendors/view-vendor', {
                  state: { vendorId: row.original.id },
                })
              }
              className="text-gray-500 hover:text-green-600 cursor-pointer"
              title="View vendor"
            >
              <Eye size={17} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => handleEdit(row.original)}
                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                title="Update vendor"
              >
                <SquarePen size={17} />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 100,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, openStatusConfirm, pagination.pageIndex, pagination.pageSize],
  );

  const table = useReactTable({
    data: filteredVendors,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    pageCount: totalPages,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Vendors" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Vendors"
          actions={
            <div className="flex items-center gap-3">
              {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
              {canAdd && (
                <HeaderActionButton to="/vendors/add-vendor">
                  Add New Vendor
                </HeaderActionButton>
              )}
            </div>

          }
        />

        <PageErrorAlert error={error} onRetry={fetchVendors} />

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              isStandalone={false}
              value={search}
              onChange={handleSearchChange}
              onClear={() => setSearch('')}
              placeholder="Search by vendor name, code, email..."
            />
          </div>
          <VendorStatusFilter
            value={activeFilter}
            onChange={handleActiveFilterChange}
            options={VENDOR_ACTIVE_FILTER_OPTIONS}
          />
        </div>

        {/* Table */}
        <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading vendors…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements}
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

      <MasterExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        tableName="vendors"
        title="Export Vendors Report"
      />
      <StatusConfirmModal
        isOpen={showStatusConfirm}
        onClose={closeStatusConfirm}
        onConfirm={confirmStatusChange}
        itemLabel={statusTarget?.itemLabel}
        nextStatusLabel={statusTarget?.nextActive ? 'Active' : 'Deactivated'}
        title={statusTarget?.nextActive ? 'Activate Vendor?' : 'Deactivate Vendor?'}
        saving={statusSaving}
      />
    </Container>
  );
};

export default VendorList;