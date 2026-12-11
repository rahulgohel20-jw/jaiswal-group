import { useEffect, useMemo, useState } from 'react';
import { OrgTypes } from '@/constants/orgTypes';
import { notify } from '@/utils/toast';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel
} from '@tanstack/react-table';
import {
  Download,
  Eye,
  Filter,
  Loader2,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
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
  deleteCompany,
  getCompanyById,
  getOrganizationByType,
} from '../../services/apiServices';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import MasterExportModal from '../../utils/MasterExportModal';

/* -----------------------------------------------------------------------
 * Status badge
 * -------------------------------------------------------------------- */
const STATUS_TEXT_COLORS = {
  active:     'text-emerald-600',
  pending:    'text-amber-600',
  onboarding: 'text-blue-600',
  inactive:   'text-gray-500',
};

const STATUS_LABELS = {
  active:     'Active',
  pending:    'Pending',
  onboarding: 'Onboarding',
  inactive:   'Inactive',
};

const StatusBadge = ({ status }) => (
  <span
    className={`font-semibold text-xs whitespace-nowrap ${
      STATUS_TEXT_COLORS[status] || 'text-gray-600'
    }`}
  >
    {STATUS_LABELS[status] || status || '—'}
  </span>
);

// Truncates long text, reveals full value on hover
const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-gray-800 font-medium',
  onClick,
}) => (
  <span title={value} onClick={onClick} className={`block truncate text-xs ${className} ${widthClass}`}>
    {value || '—'}
  </span>
);

const STATUS_OPTIONS = [
  { value: 'all',        label: 'All Status' },
  { value: 'active',     label: 'Active' },
  { value: 'pending',    label: 'Pending' },
  { value: 'onboarding', label: 'Onboarding' },
  { value: 'inactive',   label: 'Inactive' },
];

function StatusDropdown({ value, onChange }) {
  return (
    <div className="relative min-w-[190px]">
      <Filter size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-10 w-full pl-10 pr-8 rounded-xl border border-[#C3C6D1] bg-white text-sm text-[#101828] font-medium focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]">
          <SelectValue placeholder="All Status" />
        </SelectTrigger>

        <SelectContent>
          {STATUS_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/* -----------------------------------------------------------------------
 * Main component
 * -------------------------------------------------------------------- */
const CompanyListing = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Companies');

  const [companies,    setCompanies]    = useState([]);
  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pagination,   setPagination]   = useState({ pageIndex: 0, pageSize: 10 });
  const [error,        setError]        = useState(null);
  const [loading,      setLoading]      = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget,      setDeleteTarget]      = useState(null);
  const [deleteLoading,     setDeleteLoading]     = useState(false);
  const [sorting, setSorting] = useState([]);
  const [showExportModal, setShowExportModal] = useState(false);

  const normalizeCompany = (item) => ({
    id:        item.id,
    name:      item.companyNameEnglish || '',
    code:      item.companyCode        || '',
    location:  item.cityName           || '',
    mobile:    item.mobilenumber       || '',
    gstNumber: item.gstNumber          || '',
    status:    item.isActive ? 'active' : 'inactive',
  });

  const fetchCompanies = async () => {
    setLoading(true);
    setError(null);
    try {
      const res  = await getOrganizationByType(OrgTypes.SUB_COMPANY);
      const list = res?.data?.data || res?.data?.content || res?.data || [];
      setCompanies(list.map(normalizeCompany));
    } catch (err) {
      console.error(err);
      setError('Failed to fetch companies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchCompanies(); }, []);

  /* ---- view / edit ---- */
  const handleViewClick = async (company) => {
    try {
      const res         = await getCompanyById(company.id);
      const fullCompany = res?.data?.data || res?.data || null;
      navigate('/companies/company-details', { state: { company: fullCompany } });
    } catch (err) {
      console.error('Failed to fetch company details:', err);
      notify.error(err, 'Failed to load company details');
    }
  };

  const handleEdit = async (company) => {
    try {
      const res = await getCompanyById(company.id);
      const fullCompany = res?.data?.data || res?.data || null;
      navigate('/companies/registration', { state: { company: fullCompany } });
    } catch (err) {
      console.error('Failed to fetch company for edit:', err);
      notify.error(err, 'Failed to load company details');
    }
  };

  /* ---- filter ---- */
  const filteredCompanies = useMemo(() => {
    const q = search.toLowerCase();
    return companies.filter((c) => {
      const matchSearch =
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || c.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [companies, search, statusFilter]);

  /* ---- delete ---- */
  const openDeleteConfirm = (item) => {
    setDeleteTarget({ id: item.id, itemLabel: item.name });
    setShowDeleteConfirm(true);
  };
  const closeDeleteConfirm = () => {
    if (deleteLoading) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await deleteCompany(deleteTarget.id);
      closeDeleteConfirm();
      fetchCompanies();
    } catch (err) {
      console.error('Failed to delete company:', err);
    } finally {
      setDeleteLoading(false);
    }
  };

  useEffect(() => {
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }, [search, statusFilter]);

  /* ---- columns ---- */
  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2">{String(row.index + 1).padStart(2, '0')}</span>
        ),
        enableSorting: false,
        size: 36,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader title="COMPANY NAME" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.name}
            className="font-medium text-gray-800 text-xs"
          />
        ),
        size: 200,
        enableSorting: true,
      },
      {
        id: 'code',
        accessorFn: (row) => row.code,
        header: ({ column }) => (
          <DataGridColumnHeader title="CODE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.code}
            onClick={row.original.code ? () => handleViewClick(row.original) : undefined}
            className={
              row.original.code
                ? 'font-semibold text-[#084E92] text-xs cursor-pointer hover:underline'
                : 'font-semibold text-[#084E92] text-xs'
            }
          />
        ),
        enableSorting: false,
        size: 110,
      },
      {
        id: 'location',
        accessorFn: (row) => row.location,
        header: ({ column }) => (
          <DataGridColumnHeader title="CITY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.location} />
        ),
        enableSorting: false,
        size: 130,
      },
      {
        id: 'mobile',
        accessorFn: (row) => row.mobile,
        header: ({ column }) => (
          <DataGridColumnHeader title="MOBILE NO." column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.mobile} />
        ),
        enableSorting: false,
        size: 130,
      },
      {
        id: 'gstNumber',
        accessorFn: (row) => row.gstNumber,
        header: ({ column }) => (
          <DataGridColumnHeader title="GST NUMBER" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.gstNumber} />
        ),
        enableSorting: false,
        size: 150,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        enableSorting: false,
        size: 75,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleViewClick(row.original)}
              className="text-gray-500 hover:text-green-600 cursor-pointer"
              title="View company"
            >
              <Eye size={18} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => handleEdit(row.original)}
                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                title="Update company"
              >
                <SquarePen size={18} />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                className="text-red-300 hover:text-red-600 cursor-pointer"
                title="Delete company"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 85,
      },
    ],
    [canEdit, canDelete],
  );

  const table = useReactTable({
    data: filteredCompanies,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: setSorting,
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canView) return <AccessDenied pageTitle="Companies" />;

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Registered Companies"
          actions={
            <div className="flex items-center gap-3">
              {canExport && <HeaderActionButton
                variant="outline"
                onClick={() => setShowExportModal(true)}
                icon={<Download className={`w-3.5 h-3.5`} />}
                label="Export"
              />}
              {canAdd && (
                <HeaderActionButton to="/companies/registration">
                  Add New Company
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert
          error={error}
          onRetry={fetchCompanies}
        />

        {/* Search + status filter */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              placeholder="Search companies..."
            />
          </div>

          <StatusDropdown value={statusFilter} onChange={setStatusFilter} />
        </div>

        {/* Table card */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading companies…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredCompanies.length}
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
      <MasterExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        tableName="organizations"
        title="Export Company Report"
        organizationType="SUB_COMPANY"
      />

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteLoading}
      />
    </Container>
  );
};

export default CompanyListing;

