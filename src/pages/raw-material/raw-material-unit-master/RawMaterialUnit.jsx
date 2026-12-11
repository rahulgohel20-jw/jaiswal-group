import React, { useEffect, useMemo, useState } from 'react';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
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
  CircleCheck,
  CircleX,
  Download,
  Eye,
  Ruler,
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
import {
  deleteUnitMasterById,
  getAllRawMaterialUnits,
  getRawMaterialUnitById,
  updateUnitStatusById,
} from '../../../services/apiServices';
import StatusConfirmModal from '../../../utils/StatusConfirmModal';
import AddRawMaterialUnit from './AddRawMaterialUnit';
import { useNavigate } from 'react-router';
import { usePagePermissions } from '@/utils/permissions';
import MasterExportModal from '../../../utils/MasterExportModal';

const RawMaterialUnit = () => {
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Raw Material Unit Master');

  const [units, setUnit] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 5 });
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [sorting, setSorting] = useState([]);
  const [showExportModal, setShowExportModal] = useState(false);

  const navigate = useNavigate();
  const confirmStatusChange = async () => {
    if (!statusTarget) return;

    try {
      setStatusLoading(true);

      await updateUnitStatusById(statusTarget.id, statusTarget.nextActive);

      setShowStatusConfirm(false);
      setStatusTarget(null);

      fetchUnits();
    } catch (err) {
      console.error(err);
      notify.error(err, 'Failed to update status');
    } finally {
      setStatusLoading(false);
    }
  };
  const fetchUnits = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getAllRawMaterialUnits();
      const data = (res?.data?.data?.['Unit Details'] || []).map((item) => ({
        ...item,
        name: item.nameEnglish,
        symbol: item.symbolEnglish,
        status: item.isActive ? 'Active' : 'Inactive',
      }));

      setUnit(data);
      setError(null);
    } catch (err) {
      console.error(err);
      setError('Failed to load units');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchUnits();
  }, []);

  const handleAddClick = () => {
    setIsViewOnly(false);
    setEditingUnit(null);
    setIsUnitModalOpen(true);
  };

  const handleEditClick = async (unit) => {
    try {
      setIsViewOnly(false);
      setLoading(true);
      const res = await getRawMaterialUnitById(unit.id);
      const data = res?.data?.data?.['Unit Details']?.[0] || unit;
      setEditingUnit(data);
      setIsUnitModalOpen(true);
    } catch (err) {
      console.error('Failed to fetch unit details:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleViewClick = async (unit) => {
    try {
      setIsViewOnly(true);
      setLoading(true);
      const res = await getRawMaterialUnitById(unit.id);
      const data = res?.data?.data?.['Unit Details']?.[0] || unit;
      setEditingUnit(data);
      setIsUnitModalOpen(true);
    } catch (err) {
      console.error('Failed to fetch unit details:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleModalClose = () => {
    setIsUnitModalOpen(false);
    setEditingUnit(null);
    setIsViewOnly(false);
  };

  const handleUnitSaved = () => {
    fetchUnits();
  };

  const handleDelete = (unit) => {
    setDeleteTarget(unit);
    setShowDeleteConfirm(true);
  };
  const openDeleteConfirm = (row) => {
    setDeleteTarget({ id: row.id, name: row.nameEnglish || row.name });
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

      await deleteUnitMasterById(deleteTarget.id);

      setShowDeleteConfirm(false);
      setDeleteTarget(null);

      await fetchUnits();
    } catch (err) {
      console.error(err);
    } finally {
      setDeleteLoading(false);
    }
  };
  const closeStatusConfirm = () => {
    setShowStatusConfirm(false);
    setStatusTarget(null);
  };
  // const activeCount = units.filter((u) => u.status === 'Active').length;
  // const inactiveCount = units.length - activeCount;

  const STATS = [
    {
      title: 'Total Units',
      value: `${units.length}`,
      icon: <Ruler size={18} />,
      iconBg: 'bg-[#D5E3FF]',
      iconColor: 'text-[#00376C]',
      color: 'text-[#1B1B1F]',
    },
    {
      title: 'Active Units',
      value: `${units.filter((u) => u.status === 'Active').length}`,
      icon: <CircleCheck size={18} />,
      iconBg: 'bg-[#DCFCE7]',
      iconColor: 'text-[#15803D]',
      color: 'text-[#15803D]',
    },
    {
      title: 'Inactive Units',
      value: `${units.filter((u) => u.status === 'Inactive').length}`,
      icon: <CircleX size={18} />,
      iconBg: 'bg-[#FEE2E2]',
      iconColor: 'text-[#DC2626]',
      color: 'text-[#DC2626]',
    },
  ];

  const filteredUnits = useMemo(() => {
    const term = searchText.trim().toLowerCase();

    return units.filter((u) => {
      const matchesSearch =
        !term ||
        u.name.toLowerCase().includes(term) ||
        u.symbol.toLowerCase().includes(term);

      const matchesStatus =
        statusFilter === 'All Status' || u.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [units, searchText, statusFilter]);

  useEffect(() => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
  }, [searchText, statusFilter]);

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.No"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {row.index + 1}
          </span>
        ),
        enableSorting: false,
        size: 80,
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
            className="font-medium text-xs text-gray-800 py-2 capitalize truncate max-w-full block"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
        enableSorting: true,
      },
      {
        accessorKey: 'Symbol',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="SYMBOL"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span
            className="font-medium text-xs text-gray-800 py-2 uppercase truncate max-w-full block"
            title={row.original.symbol}
          >
            {row.original.symbol}
          </span>
        ),
        enableSorting: false,
      },
      {
        id: 'status',

        accessorFn: (row) => row.status,

        header: ({ column }) => (
          <DataGridColumnHeader
            title="STATUS"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),

        cell: ({ row }) => (
          <label className={`relative inline-flex ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
            <input
              type="checkbox"
              checked={row.original.status === 'Active'}
              disabled={!canEdit}
              className="sr-only peer uppercase text-sm"
              onChange={() => {
                if (!canEdit) return;
                setStatusTarget({
                  id: row.original.id,
                  itemLabel: row.original.name,
                  nextActive: row.original.status !== 'Active',
                  nextStatusLabel:
                    row.original.status === 'Active' ? 'Inactive' : 'Active',
                });
                setShowStatusConfirm(true);
              }}
            />

            <div
              className="
                                  w-11 h-6 
                                  bg-gray-300 
                                  rounded-full 
                                  peer 
                                  peer-checked:bg-[#084E92]
                                  after:absolute
                                  after:top-0.5
                                  after:left-0.5
                                  after:h-5
                                  after:w-5
                                  after:bg-white
                                  after:rounded-full
                                  after:transition-all
                                  peer-checked:after:translate-x-full
                                  "
            />
          </label>
        ),

        size: 120,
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
            <Eye
              size={18}
              className="text-gray-500 hover:text-green-600 cursor-pointer"
              onClick={() => handleViewClick(row.original)}
              title="View Details"
            />

            {canEdit && (
              <SquarePen
                size={18}
                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                onClick={() => handleEditClick(row.original)}
                title="Edit"
              />
            )}

            {canDelete && (
              <Trash2
                size={18}
                className="text-red-300 cursor-pointer hover:text-red-700"
                onClick={() => openDeleteConfirm(row.original)}
                title="Delete"
              />
            )}
          </div>
        ),
        enableSorting: false,
        size: 110,
      },
    ],
    [canEdit, canDelete],
  );

  const table = useReactTable({
    data: filteredUnits,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Raw Material Unit Master" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        <PageHeader
          title="Raw Material Unit Master"
          description=""  
          actions={
            <div className="flex items-center gap-3">
              {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
              {canAdd && (
                <HeaderActionButton onClick={handleAddClick}>
                  Add Unit
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert
          error={error}
          onRetry={fetchUnits}
          className="my-3"
        />

        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 py-4 text-[#43474F]">
          {STATS.map((item) => (
            <div
              key={item.title}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs"
            >
              <div className={`w-9 h-9 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}>
                {item.icon}
              </div>
              <div className="flex flex-col items-end text-right">
                <span className="text-xs font-semibold text-[#00376C]">{item.title}</span>
                <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                  {item.value}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SearchBar
              placeholder="Search unit by name or symbol..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All Status">All Status</SelectItem>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Table */}
        <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
          {loading ? (
            <p className="p-4 text-sm text-gray-500">Loading units...</p>
          ) : error ? (
            <p className="p-4 text-sm text-red-600">{error}</p>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredUnits.length}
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

        <AddRawMaterialUnit
          isOpen={isUnitModalOpen}
          onClose={handleModalClose}
          onSaved={handleUnitSaved}
          initialData={editingUnit}
          isViewOnly={isViewOnly}
        />
      </div>
      <StatusConfirmModal
        isOpen={showStatusConfirm}
        onClose={closeStatusConfirm}
        onConfirm={confirmStatusChange}
        itemLabel={statusTarget?.itemLabel}
        nextStatusLabel={statusTarget?.nextStatusLabel}
        saving={statusLoading}
      />
      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.name}
        saving={deleteLoading}
      />
      <MasterExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        tableName="units"
        title="Export Raw Material Units Report"
      />
    </Container>
  );
};

export default RawMaterialUnit;
