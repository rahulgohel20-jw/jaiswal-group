import React, { useEffect, useMemo, useState } from 'react'
import {
    CircleCheck,
    CircleX,
    RefreshCw,
    Download,
    Plus,
    ChevronRight,
    List,
    Trash2,
    SquarePen,
    Eye,
    Loader2,
} from "lucide-react";
import { SearchBar } from '@/components/common/SearchBar';
import { getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import StatusModal from "./StatusModal";
import {
    getStatuses,
    getStatusById,
    createStatus,
    updateStatus,
    deleteStatus,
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
// TODO: replace with the actual logged-in user id from your auth/session context
const CURRENT_USER_ID = 1;



const VisibilityBadge = ({ status }) => (
    <span
        className={`text-xs font-semibold whitespace-nowrap uppercase tracking-wide ${status === "Active" ? "text-emerald-600" : "text-gray-500"}`}
    >
        {status || "—"}
    </span>
);

// Normalizes the API record into what the table row needs to display.
const normalizeStatusRow = (raw = {}, index = 0) => ({
    id: raw.id,
    srNo: raw.srNo ?? String(index + 1).padStart(2, "0"),
    statusName: raw.name ?? "",
    description: raw.description ?? "",
    visibilityStatus: raw.active ? "Active" : "Inactive",
});

// Normalizes the API record into what the modal form needs.
const normalizeStatusForm = (raw = {}) => ({
    id: raw.id ?? null,
    name: raw.name ?? "",
    description: raw.description ?? "",
    active: raw.active ?? true,
});

const EMPTY_FORM = { id: null, name: "", description: "", active: true };

const StatusMasterModule = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Status Master');

    const [statusData, setStatusData] = useState([]);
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
    const [showExportModal, setShowExportModal] = useState(false);

    const [searchInput, setSearchInput] = useState("");
    const [statusInput, setStatusInput] = useState("All Status");
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteSaving, setDeleteSaving] = useState(false);
    const navigate = useNavigate();

    // -------------------------------------------------------------------
    // Load list
    // -------------------------------------------------------------------
    const loadStatus = async () => {
        setListLoading(true);
        setListError(null);
        try {
            const res = await getStatuses();
            const list = res?.data?.data ?? [];
            setStatusData(list.map(normalizeStatusRow));
        } catch (err) {
            setListError(err?.message || "Failed to load Status");
            notify.error(err, "Failed to load status");
        } finally {
            setListLoading(false);
        }
    };

    useEffect(() => {
        loadStatus();
    }, []);
    const STATS = [
        {
            title: "Total Status",
            value: `${statusData.length}`,
            icon: List,
            iconBg: "bg-[#D5E3FF]",
            iconColor: "text-[#00376C]",
            color: "text-[#1B1B1F]",
        },
        {
            title: "Active Status",
            value: `${statusData.filter((c) => c.visibilityStatus == 'Active').length}`,
            icon: CircleCheck,
            iconBg: "bg-[#DCFCE7]",
            iconColor: "text-[#15803D]",
            color: "text-[#15803D]",
        },
        {
            title: "Inactive Status",
            value: `${statusData.filter((c) => c.visibilityStatus == 'Inactive').length}`,
            icon: CircleX,
            iconBg: "bg-[#FEE2E2]",
            iconColor: "text-[#DC2626]",
            color: "text-[#DC2626]",
        },
    ];
    // -------------------------------------------------------------------
    // Modal open handlers — View and Edit both call getStatusById first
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
            const res = await getStatusById(id);
            const record = res?.data?.data ?? res?.data ?? res;
            setFormData(normalizeStatusForm(record));
        } catch (err) {
            setModalError(err?.message || "Failed to load status");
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
            setModalError("Status name is required");
            return;
        }

        setSaving(true);
        setModalError(null);
        try {
            if (modalMode === "edit") {
                const payload = {
                    name: formData.name.trim(),
                    description: formData.description?.trim() || undefined,
                    active: formData.active,
                };
                await updateStatus({ id: formData.id, ...payload });
            } else {
                // create body: { active, createdBy, description, name } — description is optional
                const payload = {
                    active: formData.active,
                    createdBy: CURRENT_USER_ID,
                    name: formData.name.trim(),
                    ...(formData.description?.trim() ? { description: formData.description.trim() } : {}),
                };
                await createStatus(payload);
            }

            await loadStatus();
            closeModal();
        } catch (err) {
            setModalError(err?.message || "Failed to save status");
            notify.error(err, "Failed to save status");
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
            await deleteStatus(deleteTarget.id);
            closeDeleteConfirm();
            await loadStatus();
        } catch (err) {
            console.error(err);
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
                <span className="text-gray-500 py-2 text-xs">{row.original.srNo}</span>
            ),
            enableSorting: false,
            size: 36,
        },

        {
            accessorKey: "statusName",
            header: ({ column }) => (
                <DataGridColumnHeader
                    title="STATUS NAME"
                    column={column}
                    className="font-semibold text-[#43474F]"
                />
            ),
            cell: ({ row }) => (
                <span className="font-medium text-xs text-gray-800 truncate block max-w-[200px]">
                    {row.original.statusName}
                </span>
            ),
            enableSorting: false,
            size: 200,
        },

        {
            accessorKey: "visibilityStatus",
            header: ({ column }) => (
                <DataGridColumnHeader
                    title="VISIBILITY STATUS"
                    column={column}
                    className="font-semibold text-[#43474F]"
                />
            ),
            cell: ({ row }) => (
                <VisibilityBadge
                    status={row.original.visibilityStatus}
                />
            ),
            enableSorting: false,
            size: 90,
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
                        title="View Status"
                    />

                    {canEdit && (
                        <SquarePen
                            size={18}
                            className="text-gray-500 hover:text-blue-600 cursor-pointer"
                            onClick={() => openEditModal(row.original.id)}
                            title="Edit Status"
                        />
                    )}

                    {canDelete && (
                        deletingId === row.original.id ? (
                            <Loader2 size={16} className="animate-spin text-red-500" />
                        ) : (
                            <Trash2
                                size={18}
                                className="text-red-300 hover:text-red-600 cursor-pointer"
                                onClick={() => openDeleteConfirm(row.original)}
                                title="Delete Status"
                            />
                        )
                    )}
                </div>
            ),

            enableSorting: false,
            size: 80,
        },
    ], [canEdit, canDelete, deletingId]);

    const filteredStatusData = useMemo(() => {
        return statusData.filter((status) => {
            const matchesSearch =
                searchInput === "" ||
                status.statusName
                    .toLowerCase()
                    .includes(searchInput.toLowerCase());

            const matchesStatus =
                statusInput === "All Status" ||
                status.visibilityStatus === statusInput;

            return matchesSearch && matchesStatus;
        });
    }, [statusData, searchInput, statusInput]);

    useEffect(() => {
        setPagination((prev) => ({
            ...prev,
            pageIndex: 0,
        }));
    }, [searchInput, statusInput]);
    const table = useReactTable({
        data: filteredStatusData,
        columns,
        state: { pagination },
        onPaginationChange: setPagination,
        getCoreRowModel: getCoreRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
    });

    if (!canView) {
        return <AccessDenied pageTitle="Status Master" />;
    }

    return (
        <Container>
            <div className='pt-2 pb-6 mx-auto space-y-4'>
                <PageHeader
                    title="Status Master"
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
                                    Add Status
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />

                <PageErrorAlert error={listError} onRetry={loadStatus} className="my-3" />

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


                <div>
                    <div className="grid md:grid-cols-3 gap-4 items-center">
                        <SearchBar
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Search by name..."
                            wrapperClassName="md:col-span-2 col-span-1"
                        />

                        <div className='my-auto'>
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
                </div>

                {/* Table */}
                <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
                    {listLoading ? (
                        <div className="flex items-center justify-center gap-2 py-16 text-[#5F6368]">
                            <Loader2 size={18} className="animate-spin" />
                            Loading Status...
                        </div>
                    ) : (
                        <DataGrid
                            table={table}
                            recordCount={filteredStatusData.length}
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

                <StatusModal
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
                    tableName="assets_status"
                    title="Export Asset Status Report"
                />
            </div>
        </Container>
    )
}

export default StatusMasterModule