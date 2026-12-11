import {
    Blocks,
    CircleCheck,
    CircleX,
    Clock,
    Download,
    Eye,
    Plus,
    SquarePen,
    Trash2,
    Upload,
} from 'lucide-react'
import { SearchBar } from '@/components/common/SearchBar';
import React, { useState, useEffect, useMemo } from 'react'
import { getCoreRowModel, getPaginationRowModel, useReactTable, getSortedRowModel } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import AddRawMaterialTypeModal from './AddRawMaterialModal';
import RawMaterialTypeDetailsModal from './RawMaterialTypeDetailsModal';
import StatusConfirmModal from '@/utils/StatusConfirmModal';
import { Container } from "@/components/common/container";
import { notify } from "@/utils/toast";
import {
    getAllRawMaterialCategoryType,
    getRawMaterialCategoryTypeById,
    deleteRawMaterialCategoryTypeById,
    updateRawMaterialCategoryTypeStatus,
} from '@/services/apiServices';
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
} from "@/components/ui/select";
import { useNavigate } from 'react-router';
import MasterExportModal from '../../../utils/MasterExportModal';


const mapType = (t) => ({
    id: t.id,
    nameEnglish: t.nameEnglish || '',
    isActive: Boolean(t.isActive),
    status: t.isActive ? "Active" : "Inactive",
    createdAt: t.createdAt || null,
});

const RawMaterialTypeListing = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Types');
    const navigate = useNavigate();
    const [types, setTypes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 5 });
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('All Status');
    const [showAddType, setShowAddType] = useState(false);
    const [editingType, setEditingType] = useState(null);

    // View-only modal state
    const [showViewModal, setShowViewModal] = useState(false);
    const [viewingType, setViewingType] = useState(null);
    const [viewLoading, setViewLoading] = useState(false);

    // Status toggle confirm modal state
    const [showStatusConfirm, setShowStatusConfirm] = useState(false);
    const [statusTarget, setStatusTarget] = useState(null); // { id, name, nextActive, nextStatusLabel }
    const [statusSaving, setStatusSaving] = useState(false);

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [sorting, setSorting] = useState([]);
    const [showExportModal, setShowExportModal] = useState(false);

    const openEditModal = (row) => {
        setEditingType(row);
        setShowAddType(true);
    };

    const openCreateModal = () => {
        setEditingType(null);
        setShowAddType(true);
    };

    const closeModal = () => {
        setShowAddType(false);
        setEditingType(null);
    };

    // Eye button — fetches fresh data by id and shows it read-only
    const openViewModal = async (row) => {
        setShowViewModal(true);
        setViewLoading(true);
        setViewingType(null);
        try {
            const res = await getRawMaterialCategoryTypeById(row.id);
            const detail = res.data?.data?.["Raw Material Category Type Details"]?.[0]
                ?? res.data?.data
                ?? null;
            setViewingType(detail);
        } catch (err) {
            console.error(err);
            setViewingType(null);
        } finally {
            setViewLoading(false);
        }
    };

    const closeViewModal = () => {
        setShowViewModal(false);
        setViewingType(null);
    };

    const closeStatusConfirm = () => {
        if (statusSaving) return;
        setShowStatusConfirm(false);
        setStatusTarget(null);
    };

    const confirmStatusChange = async () => {
        if (!statusTarget) return;
        setStatusSaving(true);
        try {
            await updateRawMaterialCategoryTypeStatus(statusTarget.id, statusTarget.nextActive);
            setShowStatusConfirm(false);
            setStatusTarget(null);
            fetchTypes();
        } catch (err) {
            console.error(err);
            alert('Failed to update status.');
        } finally {
            setStatusSaving(false);
        }
    };

    const openDeleteConfirm = (row) => {
        setDeleteTarget({ id: row.id, name: row.nameEnglish });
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
            await deleteRawMaterialCategoryTypeById(deleteTarget.id);
            setShowDeleteConfirm(false);
            setDeleteTarget(null);
            fetchTypes();
        } catch (err) {
            console.error(err);
            notify.error(err, 'Failed to delete material type.');
        } finally {
            setDeleteLoading(false);
        }
    };

    const fetchTypes = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await getAllRawMaterialCategoryType();
            const raw = res.data?.data?.["Raw Material Category Type Details"] ?? [];
            setTypes(Array.isArray(raw) ? raw.map(mapType) : []);
        } catch (err) {
            console.error(err);
            setError('Failed to load raw material types');
            notify.error(err, 'Failed to load raw material type');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTypes();
    }, []);

    const filteredTypes = useMemo(() => {
        return types.filter((t) => {
            const matchesSearch = (t.nameEnglish || '').toLowerCase().includes(searchTerm.trim().toLowerCase());
            const matchesStatus = statusFilter === 'All Status' || t.status === statusFilter;
            return matchesSearch && matchesStatus;
        });
    }, [types, searchTerm, statusFilter]);

    // Single source of truth for stats — derived from `types`, not duplicated in state
    const stats = useMemo(() => {
        const total = types.length;
        const active = types.filter((t) => t.status === 'Active').length;
        const inactive = total - active;
        return { total, active, inactive };
    }, [types]);

    const columns = useMemo(
        () => [
            {
                id: "sno",
                header: ({ column }) => (
                    <DataGridColumnHeader title="S.NO" column={column} className="py-4" />
                ),
                cell: ({ row }) => (
                    <span className="text-gray-500 py-4 text-xs">{String(row.index + 1).padStart(2, '0')}</span>
                ),
                enableSorting: false,
                size: 70,
            },
            {
                id: "name",
                accessorFn: (row) => row.nameEnglish,
                header: ({ column }) => (
                    <DataGridColumnHeader title="TYPE NAME" column={column} />
                ),
                cell: ({ row }) => (
                    <div className="font-medium text-xs text-gray-800 py-2 capitalize">{row.original.nameEnglish}</div>
                ),
                size: 260,
                enableSorting: true,
            },
            {
                id: "status",
                accessorFn: (row) => row.status,
                header: ({ column }) => (
                    <DataGridColumnHeader title="VISIBILITY STATUS" column={column} />
                ),
                cell: ({ row }) => (
                    <label className={`relative inline-flex ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                        <input
                            type="checkbox"
                            checked={row.original.status === "Active"}
                            disabled={!canEdit}
                            className="sr-only peer"
                            onChange={() => {
                                if (!canEdit) return;
                                setStatusTarget({
                                    id: row.original.id,
                                    name: row.original.nameEnglish,
                                    nextActive: row.original.status !== "Active",
                                    nextStatusLabel:
                                        row.original.status === "Active" ? "Inactive" : "Active",
                                });
                                setShowStatusConfirm(true);
                            }}
                        />

                        <div className=" w-11 h-6  bg-gray-300 rounded-full peer peer-checked:bg-[#084E92] after:absolute after:top-0.5 after:left-0.5
                  after:h-5 after:w-5  after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-full " />
                    </label>
                ),
                size: 160,
                enableSorting: false,
            },
            {
                id: "actions",
                header: ({ column }) => (
                    <DataGridColumnHeader title="ACTIONS" column={column} className="text-[#43474F] font-semibold" />
                ),
                cell: ({ row }) => (
                    <div className="flex items-center gap-3 py-1">
                        <button type="button" onClick={() => openViewModal(row.original)} title="View Details">
                            <Eye size={18} className="text-gray-500 hover:text-blue-600 cursor-pointer" />
                        </button>
                        {canEdit && (
                            <button type="button" onClick={() => openEditModal(row.original)} title="Edit">
                                <SquarePen size={18} className="text-gray-500 hover:text-green-600 cursor-pointer" />
                            </button>
                        )}
                        {canDelete && (
                            <button type="button" onClick={() => openDeleteConfirm(row.original)} title="Delete">
                                <Trash2 size={18} className="text-red-300 hover:text-red-600 cursor-pointer" />
                            </button>
                        )}
                    </div>
                ),
                size: 110,
            },
        ],
        [canEdit, canDelete],
    );

    const table = useReactTable({
        data: filteredTypes,
        columns,
        state: { pagination, sorting },
        onPaginationChange: setPagination,
        onSortingChange: setSorting,
        getSortedRowModel: getSortedRowModel(),
        getCoreRowModel: getCoreRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
    });

    const lastUpdatedLabel = useMemo(() => {
        const withDates = types.filter((t) => t.createdAt);
        if (!withDates.length) return '—';
        const parse = (s) => {
            const [d, m, y] = s.split('/').map(Number);
            return new Date(y, m - 1, d);
        };
        const latest = withDates.reduce((a, b) => (parse(a.createdAt) > parse(b.createdAt) ? a : b));
        return latest.createdAt;
    }, [types]);

    const STATS = [
        {
            title: "Total Types",
            value: String(stats.total),
            icon: <Blocks size={18} />,
            iconBg: 'bg-[#D5E3FF]',
            iconColor: 'text-[#00376C]',
            color: "text-[#1B1B1F]",
        },
        {
            title: "Active Types",
            value: String(stats.active).padStart(2, '0'),
            icon: <CircleCheck size={18} />,
            iconBg: 'bg-[#DCFCE7]',
            iconColor: 'text-[#15803D]',
            color: "text-[#15803D]",
        },
        {
            title: "Inactive Types",
            value: String(stats.inactive).padStart(2, '0'),
            icon: <CircleX size={18} />,
            iconBg: 'bg-[#FEE2E2]',
            iconColor: 'text-[#DC2626]',
            color: "text-[#DC2626]",
        },
        {
            title: "Last Updated",
            value: lastUpdatedLabel,
            icon: <Clock size={18} />,
            iconBg: 'bg-[#EDE9FE]',
            iconColor: 'text-[#7C3AED]',
            color: "text-[#1B1B1F]",
        },
    ];

    if (!canView) {
        return <AccessDenied pageTitle="Types" />;
    }

    return (
        <Container>
            <div className="pt-2 pb-6 mx-auto space-y-4">
                <PageHeader
                    title="Raw Material Type Master"
                    actions={
                        <div className="flex items-center gap-3">
                            {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
                            {canAdd && (
                                <HeaderActionButton onClick={openCreateModal}>
                                    Add Type
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />

                <PageErrorAlert error={error} onRetry={fetchTypes} className="my-3" />

                {/* Stat cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 text-[#43474F]">
                    {STATS.map((item) => (
                        <div key={item.title} className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
                            <div className={`w-9 h-9 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}>
                                {item.icon}
                            </div>
                            <div className="flex flex-col items-end text-right">
                                <span className="text-xs font-semibold text-[#00376C]">{item.title}</span>
                                <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">{item.value}</span>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Filters */}
                <div className="bg-white flex flex-col gap-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                        <SearchBar
                            placeholder="Search by type name..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                        <Select
                            value={statusFilter}
                            onValueChange={(value) => setStatusFilter(value)}
                        >
                            <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl">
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
                    {loading && <p className="p-4 text-sm text-gray-500">Loading raw material types...</p>}
                    <DataGrid
                        table={table}
                        recordCount={filteredTypes.length}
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
                </div>

                <AddRawMaterialTypeModal
                    isOpen={showAddType}
                    onClose={closeModal}
                    onSaved={fetchTypes}
                    initialData={editingType}
                />

                <RawMaterialTypeDetailsModal
                    isOpen={showViewModal}
                    onClose={closeViewModal}
                    type={viewingType}
                    loading={viewLoading}
                />

                <StatusConfirmModal
                    isOpen={showStatusConfirm}
                    onClose={closeStatusConfirm}
                    onConfirm={confirmStatusChange}
                    itemLabel={statusTarget?.name}
                    nextStatusLabel={statusTarget?.nextActive ? "Active" : "Inactive"}
                    saving={statusSaving}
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
                    tableName="raw_material_category_type"
                    title="Export Raw Material Type Report"
                />
            </div>
        </Container>
    );
};

export default RawMaterialTypeListing;