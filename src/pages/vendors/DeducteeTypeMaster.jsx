import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  CircleCheck,
  CircleX,
  Eye,
  FileText,
  Loader2,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Container } from '@/components/common/container';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { SearchBar } from '@/components/common/SearchBar';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import StatusConfirmModal from '@/utils/StatusConfirmModal';
import { usePagePermissions } from '@/utils/permissions';
import { getUsernameFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';
import {
  deleteDeducteeTypeById,
  getAllDeducteeTypes,
  getDeducteeTypeById,
  updateDeducteeType,
} from '@/services/apiServices';
import { extractItem, extractList } from './vendorHelper';
import DeducteeTypeModal from './DeducteeTypeModal';

const normalizeDeducteeType = (raw = {}) => ({
  id: raw.id,
  code: raw.code ?? '',
  name: raw.name ?? raw.deducteeTypeName ?? '',
  description: raw.description ?? '',
  isActive:
    raw.isActive !== undefined && raw.isActive !== null
      ? Boolean(raw.isActive)
      : raw.active !== undefined
        ? Boolean(raw.active)
        : true,
  username: raw.username ?? '',
});

const DeducteeTypeMaster = () => {
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions([
    'Deductee Type Master',
    'Deductee Type',
  ]);

  const [deducteeTypes, setDeducteeTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Status');

  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);

  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusSaving, setStatusSaving] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const fetchDeducteeTypes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAllDeducteeTypes();
      const list = extractList(res).map(normalizeDeducteeType);
      setDeducteeTypes(list);
    } catch (err) {
      console.error('Failed to load deductee types:', err);
      const msg = getApiErrorMessage(err, 'Failed to load deductee types');
      setError(msg);
      setDeducteeTypes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeducteeTypes();
  }, [fetchDeducteeTypes]);

  const handleAddClick = () => {
    setIsViewOnly(false);
    setEditingItem(null);
    setShowModal(true);
  };

  const openRecordModal = async (row, viewOnly) => {
    setIsViewOnly(viewOnly);
    setEditingItem(row);
    setShowModal(true);
    setModalLoading(true);
    try {
      const res = await getDeducteeTypeById(row.id);
      const item = extractItem(res);
      if (item && item.id != null) {
        setEditingItem(normalizeDeducteeType(item));
      }
    } catch (err) {
      console.error('Failed to fetch deductee type by id:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingItem(null);
    setIsViewOnly(false);
    setModalLoading(false);
  };

  const openStatusConfirm = (row) => {
    setStatusTarget({
      ...row,
      nextActive: !row.isActive,
    });
    setShowStatusConfirm(true);
  };

  const closeStatusConfirm = () => {
    if (statusSaving) return;
    setShowStatusConfirm(false);
    setStatusTarget(null);
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    try {
      setStatusSaving(true);
      await updateDeducteeType({
        id: Number(statusTarget.id),
        code: statusTarget.code,
        name: statusTarget.name,
        description: statusTarget.description,
        isActive: Boolean(statusTarget.nextActive),
        username: getUsernameFromToken() || statusTarget.username || 'system',
      });
      notify.success(
        `Deductee type marked as ${statusTarget.nextActive ? 'Active' : 'Inactive'}`
      );
      setShowStatusConfirm(false);
      setStatusTarget(null);
      await fetchDeducteeTypes();
    } catch (err) {
      console.error('Failed to update deductee type status:', err);
      notify.error(getApiErrorMessage(err, 'Failed to update status'));
    } finally {
      setStatusSaving(false);
    }
  };

  const openDeleteConfirm = (row) => {
    setDeleteTarget({ id: row.id, name: row.name });
    setShowDeleteConfirm(true);
  };

  const closeDeleteConfirm = () => {
    if (deleteLoading) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleteLoading(true);
      await deleteDeducteeTypeById(deleteTarget.id);
      notify.success('Deductee type deleted successfully');
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      await fetchDeducteeTypes();
    } catch (err) {
      console.error('Failed to delete deductee type:', err);
      notify.error(getApiErrorMessage(err, 'Failed to delete deductee type'));
    } finally {
      setDeleteLoading(false);
    }
  };

  const activeCount = useMemo(
    () => deducteeTypes.filter((d) => d.isActive).length,
    [deducteeTypes]
  );

  const inactiveCount = useMemo(
    () => deducteeTypes.filter((d) => !d.isActive).length,
    [deducteeTypes]
  );

  const stats = [
    {
      title: 'Total Deductee Types',
      value: String(deducteeTypes.length),
      icon: <FileText size={18} />,
      iconBg: 'bg-[#D5E3FF]',
      iconColor: 'text-[#00376C]',
    },
    {
      title: 'Active',
      value: String(activeCount),
      icon: <CircleCheck size={18} />,
      iconBg: 'bg-[#DCFCE7]',
      iconColor: 'text-[#15803D]',
    },
    {
      title: 'Inactive',
      value: String(inactiveCount),
      icon: <CircleX size={18} />,
      iconBg: 'bg-[#FEE2E2]',
      iconColor: 'text-[#DC2626]',
    },
  ];

  const filteredItems = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    return deducteeTypes.filter((item) => {
      const matchesSearch =
        !term ||
        item.code.toLowerCase().includes(term) ||
        item.name.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term);

      const matchesStatus =
        statusFilter === 'All Status' ||
        (item.isActive ? 'Active' : 'Inactive') === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [deducteeTypes, searchText, statusFilter]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchText, statusFilter]);

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 75,
      },
      {
        accessorKey: 'code',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="CODE"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="inline-flex px-2 py-0.5 rounded bg-blue-50 text-[#084E92] font-semibold text-xs border border-blue-100">
            {row.original.code || '—'}
          </span>
        ),
        enableSorting: true,
        size: 130,
      },
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="NAME"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span
            className="font-medium text-xs text-gray-800 truncate max-w-[240px] block"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
        enableSorting: true,
        size: 240,
      },
      {
        accessorKey: 'description',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="DESCRIPTION"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span
            className="text-xs text-gray-600 truncate max-w-[280px] block"
            title={row.original.description}
          >
            {row.original.description || '—'}
          </span>
        ),
        enableSorting: false,
        size: 280,
      },
      {
        id: 'status',
        accessorFn: (row) => row.isActive,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="STATUS"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <label
            className={`relative inline-flex ${
              canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
            }`}
          >
            <input
              type="checkbox"
              checked={row.original.isActive === true}
              disabled={!canEdit}
              onChange={() => {
                if (!canEdit) return;
                openStatusConfirm(row.original);
              }}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-300 rounded-full peer peer-checked:bg-[#084E92] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-full" />
          </label>
        ),
        size: 110,
        enableSorting: false,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ACTIONS"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => openRecordModal(row.original, true)}
              title="View Details"
              className="bg-transparent border-0 p-0 cursor-pointer"
            >
              <Eye size={18} className="text-gray-500 hover:text-green-600" />
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => openRecordModal(row.original, false)}
                title="Edit"
                className="bg-transparent border-0 p-0 cursor-pointer"
              >
                <SquarePen
                  size={18}
                  className="text-gray-500 hover:text-blue-600"
                />
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                title="Delete"
                className="bg-transparent border-0 p-0 cursor-pointer"
              >
                <Trash2
                  size={18}
                  className="text-red-300 hover:text-red-600"
                />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 110,
      },
    ],
    [canEdit, canDelete]
  );

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Deductee Type Master" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        <PageHeader
          title="Deductee Type Master"
          description=""
          actions={
            canAdd ? (
              <HeaderActionButton onClick={handleAddClick}>
                Add Deductee Type
              </HeaderActionButton>
            ) : null
          }
        />

        <PageErrorAlert error={error} onRetry={fetchDeducteeTypes} className="my-3" />

        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-[#43474F]">
          {stats.map((item) => (
            <div
              key={item.title}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs"
            >
              <div
                className={`w-9 h-9 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}
              >
                {item.icon}
              </div>
              <div className="flex flex-col items-end text-right">
                <span className="text-xs font-semibold text-[#00376C]">
                  {item.title}
                </span>
                <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                  {item.value}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Search & Filter */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SearchBar
            placeholder="Search by code, name or description..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onClear={() => setSearchText('')}
          />

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl bg-white">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All Status">All Status</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden bg-white">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading deductee types…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredItems.length}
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
                <CardTable>
                  <ScrollArea>
                    <DataGridTable />
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                </CardTable>
                <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      <DeducteeTypeModal
        isOpen={showModal}
        onClose={closeModal}
        onSaved={fetchDeducteeTypes}
        initialData={editingItem}
        isViewOnly={isViewOnly}
        loadingRecord={modalLoading}
      />

      <StatusConfirmModal
        isOpen={showStatusConfirm}
        onClose={closeStatusConfirm}
        onConfirm={confirmStatusChange}
        itemLabel={statusTarget?.name}
        nextStatusLabel={statusTarget?.nextActive ? 'Active' : 'Inactive'}
        saving={statusSaving}
      />

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.name}
        title="Delete Deductee Type"
        saving={deleteLoading}
      />
    </Container>
  );
};

export default DeducteeTypeMaster;
