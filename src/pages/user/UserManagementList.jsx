import React, { useEffect, useMemo, useState } from 'react';
import { getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel
} from '@tanstack/react-table';
import { SearchBar } from '@/components/common/SearchBar';
import {
  Download,
  Eye,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import {
  deleteEmployeeById,
  getActiveCompany,
  getAllEmployees,
  getOrganizationByType
} from '@/services/apiServices';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Container } from '@/components/common/container';
import { extractList, mapEmployeeToRow } from './utils/Employeemappers';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';

import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { OrgTypes } from '@/constants/orgTypes';
import SearchableSelect from '../../utils/SearchableSelect';
import { getAllDepartmentMaster } from '../../services/apiServices';
import MasterExportModal from '../../utils/MasterExportModal';

// NOTE: these summary cards are still static placeholder numbers. Wire them
// up to real counts once there's a dashboard/summary endpoint — get-all's
// result length can at least drive "TOTAL USERS" in the meantime (see below).

// Truncates long text within a fixed-width box, revealing the full value on hover
const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-xs text-gray-800 font-medium',
  onClick,
}) => (
  <span title={value} onClick={onClick} className={`block truncate ${widthClass} ${className}`}>
    {value}
  </span>
);

const UserManagementList = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Users');

  const [userData, setUserData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [activeCompanies, setActiveCompanies] = useState([]);
  const [search, setSearch] = useState('');
  const [departments, setDepartments] = useState([]);
  const [sorting, setSorting] = useState([]);
  const [companyFilter, setCompanyFilter] = useState('all');
  const [companies, setCompanies] = useState([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Master Export Modal State
  const [showExportModal, setShowExportModal] = useState(false);

  const fetchCompanies = async () => {
    try {
      const res = await getOrganizationByType(OrgTypes.SUB_COMPANY);
      const list = res?.data?.data || res?.data?.content || res?.data || [];
      const formatted = list.map((c) => ({
        id: c.id,
        name: c.companyNameEnglish || c.name || '',
      }));
      setActiveCompanies(formatted); // or setCompanies(formatted) depending on your state naming
      setCompanies(formatted);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchActiveCompanies = async () => {
    try {
      const res = await getActiveCompany();
      const companies = res?.data?.data || [];

      setActiveCompanies(companies);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchDepartmentOptions = async () => {
    try {
      const userId = getUserIdFromToken();
      const res = await getAllDepartmentMaster(userId);
      const list = extractList(res).map((d) => ({
        id: d.id,
        name: d.name ?? d.roleName ?? d.departmentName ?? '',
      }));
      setDepartments(list);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchUsers = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await getAllEmployees();
      const rows = extractList(res).map(mapEmployeeToRow);
      setUserData(rows);
    } catch (err) {
      console.error(err);
      setLoadError('Could not load users. Please refresh to try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchCompanies();
    fetchDepartmentOptions();
  }, []);

  const filteredUser = useMemo(
    () =>
      userData.filter((u) => {
        const searchText = search.toLowerCase().trim();

        const matchesSearch =
          !searchText ||
          u.name?.toLowerCase().includes(searchText) ||
          u.email?.toLowerCase().includes(searchText) ||
          u.code?.toLowerCase().includes(searchText) ||
          u.erpemployeecode?.toLowerCase().includes(searchText) ||
          u.company?.toLowerCase().includes(searchText);

        const matchesCompany =
          !companyFilter ||
          companyFilter === 'all' ||
          u.company === companyFilter;

        const matchesCategory =
          departmentFilter === 'all' || u.department === departmentFilter;

        return matchesSearch && matchesCompany && matchesCategory;
      }),
    [userData, search,companyFilter, departmentFilter],
  );

  useEffect(() => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
  }, [search,companyFilter, departmentFilter]);
  // Edit reuses the same registration form component, switched into "update"
  // mode by the presence of state.user — the form fetches the full record
  // by id itself, so only the id needs to travel reliably here.
  const handleEdit = (user) => {
    navigate('/users/update-user', {
      state: { user: { id: user.id, name: user.name } },
    });
  };

  // View now opens a dedicated details page instead of a modal.
  const handleView = (user) => {
    navigate('/users/view-user', { state: { user } });
  };
  const openDeleteConfirm = (item) => {
    setDeleteTarget({ id: item.id, itemLabel: item.name });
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
      await deleteEmployeeById(deleteTarget.id);
      closeDeleteConfirm();
      fetchUsers();
    } catch (err) {
      console.error(err);
      notify.error(err, 'Failed to delete users');
    } finally {
      setDeleteSaving(false);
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
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2">{String(row.index + 1).padStart(2, '0')}</span>
        ),
        enableSorting: false,
        size: 70,
        minSize: 60,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="USER NAME"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <div className="flex gap-3 items-center w-full min-w-0">
            <div className="flex flex-col gap-1 min-w-0">
              <span
                className="font-medium text-xs text-gray-800 truncate block"
                title={row.original.name}
              >
                {row.original.name}
              </span>
              <span
                className="font-medium text-xs text-[#737781] truncate block"
                title={row.original.createdAt}
              >
                {row.original.createdAt}
              </span>
            </div>
          </div>
        ),
        size: 160,
        enableSorting: true,
      },
      {
        id: 'code',
        accessorFn: (row) => row.code,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="USER CODE"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.code}
            onClick={row.original.code ? () => handleView(row.original) : undefined}
            className={
              row.original.code
                ? 'font-semibold text-xs text-[#084E92] cursor-pointer hover:underline'
                : 'font-semibold text-xs text-[#084E92]'
            }
          />
        ),
        size: 150,
        enableSorting: true,
      },
      {
        id: 'email',
        accessorFn: (row) => row.email,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="EMAIL ADDRESS"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.email}
          />
        ),
        size: 220,
        enableSorting: false,
      },
      {
        id: 'company',
        accessorFn: (row) => row.company,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="COMPANY"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.company}
          />
        ),
        size: 180,
        enableSorting: false,
      },
      {
        id: 'department',
        accessorFn: (row) => row.department,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="DEPARTMENT"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.department}
          />
        ),
        size: 160,
        enableSorting: false,
      },
      {
        id: 'action',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleView(row.original)}
              className="text-gray-500 hover:text-green-600 cursor-pointer"
              title="View user"
            >
              <Eye size={18} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => handleEdit(row.original)}
                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                title="Update user"
              >
                <SquarePen size={18} />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                className="text-red-300 hover:text-red-600 cursor-pointer"
                title="Delete user"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 100,
      },
    ],
    [canEdit, canDelete],
  );

  const table = useReactTable({
    data: filteredUser,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Users" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="User Management List"
          actions={
            <div className="flex items-center gap-3">
            {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}

              {canAdd && (
                <HeaderActionButton to="/users/add-user">
                  Add New User
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert
          error={loadError}
          onRetry={fetchUsers}
        />

        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-center">
            {/* Search Section - Left */}
            <SearchBar
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code or email..."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              {/* Company Filter */}
    
              <SearchableSelect
                name="company"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Companies' },
                  ...companies.map((company) => ({
                    value: company.name,
                    label: company.name,
                  })),
                ]}
                placeholder="All Companies"
              />

              {/* Department Filter */}
              <Select
                value={departmentFilter}
                onValueChange={setDepartmentFilter}
              >
                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map((opt) => (
                    <SelectItem key={opt.id} value={opt.name}>
                      {opt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
          {loading ? (
            <div className="px-6 py-16 text-center text-sm text-gray-400">
              Loading users...
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredUser.length}
              className="rounded-2xl"
              tableLayout={{
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              {/* Table Card */}
              <Card className="rounded-t-none border-t-0 rounded-2xl">
                <CardTable>
                  <ScrollArea>
                    <DataGridTable />
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                </CardTable>
                <CardFooter className="bg-[#F9F9FF]  rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>

        <DeleteConfirmModal
          isOpen={showDeleteConfirm}
          onClose={closeDeleteConfirm}
          onConfirm={confirmDelete}
          itemLabel={deleteTarget?.itemLabel}
          saving={deleteSaving}
        />

        {/* Master Report Export Modal */}
        <MasterExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          tableName="users"
          title="Export Users Report"
        />
      </div>
    </Container>
  );
};

export default UserManagementList;
