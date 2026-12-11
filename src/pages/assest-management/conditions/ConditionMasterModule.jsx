import { ChevronRight, CircleCheck, CircleX, Download, Eye, Loader2, MoreVertical, Package, Plus, RotateCcw, SquarePen, Trash2 } from 'lucide-react'
import { SearchBar } from '@/components/common/SearchBar';
import React, { useEffect, useMemo, useState } from 'react'
import { getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import ConditionModal from "./ConditionModal";
import {
  getConditions,
  getConditionById,
  createCondition,
  updateCondition,
  deleteCondition,
} from "@/services/apiServices";
import { notify } from "@/utils/toast";
import { Container } from "@/components/common/container";
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useNavigate } from 'react-router';
import MasterExportModal from '../../../utils/MasterExportModal';


const STATUS_COLORS = {
  Active: "bg-[#22C55E]",
  Inactive: "bg-[#C3C6D1]",
};

const StatusBadge = ({ status }) => (
  <span
    className={`text-xs font-semibold whitespace-nowrap uppercase tracking-wide ${
      status === "Active" ? "text-emerald-600" : "text-gray-500"
    }`}
  >
    {status || "—"}
  </span>
);

const ConditionCell = ({ name }) => (
  <span className="font-medium text-xs text-gray-800 truncate block max-w-[200px]">{name}</span>
);

// Normalizes whatever shape the API returns into what the table/form expect.
const normalizeCondition = (raw = {}, index = 0) => ({
  id: raw.id,
  srNo: raw.srNo ?? String(index + 1).padStart(2, "0"),
  name: raw.name ?? raw.conditionName ?? "",
  status: raw.status ?? (raw.active ? "Active" : "Inactive"),
  color: STATUS_COLORS[raw.status ?? (raw.active ? "Active" : "Inactive")] || "bg-[#C3C6D1]",
});

const EMPTY_FORM = { id: null, name: "", status: "Active" };

const ConditionMasterModule = () => {
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Conditions Master');

  const [conditions, setConditions] = useState([]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);

  // modal: mode is 'add' | 'edit' | 'view' | null
  const [modalMode, setModalMode] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const [deletingId, setDeletingId] = useState(null);
  const [searchInput, setSearchInput] = useState("");
  const [statusInput, setStatusInput] = useState("All Status");

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  const navigate = useNavigate();

  const loadConditions = async () => {
    setListLoading(true);
    setListError(null);
    try {
      const res = await getConditions();
      const list = res?.data?.data ?? [];
      setConditions(list.map(normalizeCondition));
    } catch (err) {
      setListError(err?.message || "Failed to load conditions");
      notify.error(err, "Failed to load conditions");
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    loadConditions();
  }, []);

  const STATS = [
    {
      title: "Total Conditions",
      value: `${conditions.length}`,
      icon: Package,
      iconBg: "bg-[#D5E3FF]",
      iconColor: "text-[#00376C]",
      color: "text-[#1B1B1F]",
    },
    {
      title: "Operational",
      value: `${conditions.filter((c) => c.status == 'Active').length}`,
      icon: CircleCheck,
      iconBg: "bg-[#DCFCE7]",
      iconColor: "text-[#15803D]",
      color: "text-[#15803D]",
    },
    {
      title: "Archived",
      value: `${conditions.filter((c) => c.status == 'Inactive').length}`,
      icon: CircleX,
      iconBg: "bg-[#FEE2E2]",
      iconColor: "text-[#DC2626]",
      color: "text-[#DC2626]",
    }
  ];
  // -------------------------------------------------------------------
  // Modal open handlers — View and Edit both call getConditionById first
  // so the modal always renders the freshest record from the server.
  // -------------------------------------------------------------------
  const openAddModal = () => {
    setFormData(EMPTY_FORM);
    setModalError(null);
    setModalMode("add");
  };

  const openWithFetchedRecord = async (id, mode) => {
    setModalMode(mode);
    setModalLoading(true);
    setModalError(null);
    setFormData(EMPTY_FORM);
    try {
      const res = await getConditionById(id);
      const record = res?.data?.data ?? res?.data ?? res;
      setFormData(normalizeCondition(record));
    } catch (err) {
      setModalError(err?.message || "Failed to load condition");
    } finally {
      setModalLoading(false);
    }
  };

  const openViewModal = (id) => openWithFetchedRecord(id, "view");
  const openEditModal = (id) => openWithFetchedRecord(id, "edit");

  const closeModal = () => {
    setModalMode(null);
    setModalError(null);
    setFormData(EMPTY_FORM);
  };

  // -------------------------------------------------------------------
  // Save (create or update depending on mode)
  // -------------------------------------------------------------------
  const handleSave = async () => {
    if (!formData.name.trim()) {
      setModalError("Condition name is required");
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      const payload = {
        name: formData.name.trim(),
        status: formData.status,
        active: formData.status === "Active",
      };

      if (modalMode === "edit") {
        await updateCondition({ id: formData.id, ...payload });
      } else {
        await createCondition(payload);
      }

      await loadConditions();
      closeModal();
    } catch (err) {
      setModalError(err?.message || "Failed to save condition");
      notify.error(err, "Failed to save conditions");
    } finally {
      setSaving(false);
    }
  };

  // -------------------------------------------------------------------
  // Delete
  // -------------------------------------------------------------------

  const openDeleteConfirm = (row) => {
    setDeleteTarget({ id: row.id, itemLabel: row.name });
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
      await deleteCondition(deleteTarget.id);
      closeDeleteConfirm();
      await loadConditions();
    } catch (err) {
      setListError(err?.message || "Failed to delete condition");
    } finally {
      setDeleteSaving(false);
    }
  };

  // -------------------------------------------------------------------
  // Table columns
  // -------------------------------------------------------------------
  const columns = useMemo(() => [
    {
      accessorKey: "srNo",
      header: ({ column }) => (
        <DataGridColumnHeader title="S.NO" column={column} className="font-semibold text-[#43474F]" />
      ),
      cell: ({ row }) => (
        <span className="text-gray-500 py-2 text-xs">
          {row.original.srNo}
        </span>
      ),
      enableSorting: false,
      size: 36,
    },

    {
      accessorKey: "name",
      header: ({ column }) => (
        <DataGridColumnHeader
          title="CONDITION NAME"
          column={column}
          className="font-semibold text-[#43474F]"
        />
      ),
      cell: ({ row }) => (
        <ConditionCell
          name={row.original.name}
          color={row.original.color}
        />
      ),
      enableSorting: false,
      size: 200,
    },

    {
      accessorKey: "status",
      header: ({ column }) => (
        <DataGridColumnHeader
          title="STATUS"
          column={column}
          className="font-semibold text-[#43474F]"
        />
      ),
      cell: ({ row }) => (
        <StatusBadge status={row.original.status} />
      ),
      enableSorting: false,
      size: 80,
    },

    {
      id: "actions",
      header: ({ column }) => (
        <DataGridColumnHeader
          title="ACTIONS"
          column={column}
          className="font-semibold text-[#43474F]"
        />
      ),

      cell: ({ row }) => (
        <div className="flex items-center gap-4 whitespace-nowrap">
          <Eye
            size={18}
            className="text-gray-500 hover:text-green-600 cursor-pointer"
            onClick={() => openViewModal(row.original.id)}
            title="View Condition"
          />

          {canEdit && (
            <SquarePen
              size={18}
              className="text-gray-500 hover:text-blue-600 cursor-pointer"
              onClick={() => openEditModal(row.original.id)}
              title="Edit Condition"
            />
          )}

          {canDelete && (
            deletingId === row.original.id ? (
              <Loader2 size={18} className="animate-spin text-red-500" />
            ) : (
              <Trash2
                size={18}
                className="text-red-300 hover:text-red-600 cursor-pointer"
                onClick={() => openDeleteConfirm(row.original)}
                title="Delete Condition"
              />
            )
          )}
        </div>
      ),

      enableSorting: false,
      size: 80,
    },
  ], [canEdit, canDelete, deletingId]);

  const filteredConditions = useMemo(() => {
    return conditions.filter((condition) => {
      const matchesSearch =
        searchInput === "" ||
        condition.name
          .toLowerCase()
          .includes(searchInput.toLowerCase());

      const matchesStatus =
        statusInput === "All Status" ||
        condition.status === statusInput;

      return matchesSearch && matchesStatus;
    });
  }, [conditions, searchInput, statusInput]);

  useEffect(() => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));
  }, [searchInput, statusInput]);


  const table = useReactTable({
    data: filteredConditions,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Conditions Master" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        <PageHeader
          title="Condition Master"
          actions={
            <div className="flex items-center gap-3">
              {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
              {canAdd && (
                <HeaderActionButton onClick={openAddModal}>
                  Add Condition
                </HeaderActionButton>
              )}
            </div>}
        />

        <PageErrorAlert error={listError} onRetry={loadConditions} className="my-3" />

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 mt-6">
          {STATS.map((item, index) => {
            const Icon = item.icon;

            return (
              <div
                key={index}
                className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs"
              >
                <div
                  className={`w-9 h-9 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}
                >
                  <Icon size={18} />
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
            );
          })}
        </div>

        <div className="bg-white">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Search  */}
            <SearchBar
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Type to search conditions..."
              wrapperClassName="col-span-1 md:col-span-2"
            />


            {/* Status */}
            <Select
              value={statusInput}
              onValueChange={(value) => setStatusInput(value)}
            >
              <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl text-sm text-gray-600">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="All Status">
                  All Status
                </SelectItem>

                <SelectItem value="Active">
                  Active
                </SelectItem>

                <SelectItem value="Inactive">
                  Inactive
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Table */}
        <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
          {listLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#5F6368]">
              <Loader2 size={18} className="animate-spin" />
              Loading conditions...
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredConditions.length}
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
                <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>

        <ConditionModal
          mode={modalMode}
          formData={formData}
          loading={modalLoading}
          error={modalError}
          saving={saving}
          onChange={setFormData}
          onClose={closeModal}
          onSave={handleSave}
        />

        <DeleteConfirmModal
          isOpen={showDeleteConfirm}
          onClose={closeDeleteConfirm}
          onConfirm={confirmDelete}
          itemLabel={deleteTarget?.itemLabel}
          saving={deleteSaving}
        />
        <MasterExportModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          tableName="assets_condition"
          title="Export Asset Condition Report"
        />
      </div>
    </Container>
  )
}

export default ConditionMasterModule