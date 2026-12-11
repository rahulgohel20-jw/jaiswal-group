import {
    Blocks,
    ChevronRight,
    CircleCheck,
    CircleX,
    Download,
    Eye,
    Plus,
    Sparkles,
    SquarePen,
    Trash2,
    Upload,
} from 'lucide-react'
import { SearchBar } from '@/components/common/SearchBar';
import React, { useState, useEffect, useMemo } from 'react'
import { getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import AddSubCategoryModal from './AddSubCategoryModal';
import AssetSubCategoryDetailsModal from './AssetSubCategoryDetailsModal';
import { getSubCategories, getAssetCategories, deleteSubCategory } from '@/services/apiServices';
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
} from "@/components/ui/select";
import { useNavigate } from 'react-router';
import MasterExportModal from '../../../utils/MasterExportModal';
const StatusBadge = ({ status }) => {
    const color = status === "Active" ? "text-emerald-600" : "text-gray-500";
    return (
        <span className={`text-xs font-semibold whitespace-nowrap uppercase tracking-wide ${color}`}>
            {status || '—'}
        </span>
    );
};

// Single source of truth for mapping a raw sub-category API object to the table shape.
// Takes the just-fetched categories array explicitly so callers never rely on stale state.
const mapSubCategory = (c, cats) => ({
    id: c.id,
    categoryId: c.categoryId,
    parentCategory:
        c.categoryName || c.category?.name ||
        (Array.isArray(cats) ? cats.find((x) => x.id === c.categoryId)?.name : null) ||
        `Category #${c.categoryId}`,
    name: c.name,
    description: c.description,
    status: c.active ? "Active" : "Inactive",
    assetCount: c.assetCount,
    healthIndex: c.healthIndex,
    healthLabel: c.healthLabel,
});

const AssetSubCategory = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Sub Category Master');
    const navigate = useNavigate();
    const [subCategories, setSubCategories] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
    const [showAddSubCategory, setShowAddSubCategory] = useState(false);
    const [viewingSubCategory, setViewingSubCategory] = useState(null);
    const [editingSubCategory, setEditingSubCategory] = useState(null);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [categoryFilter, setCategoryFilter] = useState("All")
    const [appliedFilters, setAppliedFilters] = useState({
        search: "",
        status: "All",
        category: "All",
    });
const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
const [deleteTarget, setDeleteTarget] = useState(null);
const [deleteSaving, setDeleteSaving] = useState(false);
const [showExportModal, setShowExportModal] = useState(false);
    const handleApplyFilter = () => {
        setAppliedFilters({
            search,
            status: statusFilter,
            category: categoryFilter,
        });
    };

    const categoryNameById = (id) =>
        categories.find((c) => c.id === id)?.name || `Category #${id}`;

    const mapSubCategory = (c) => ({
        id: c.id,
        categoryId: c.categoryId,
        // prefer a name the backend may already embed; fall back to local lookup
        parentCategory: c.categoryName || c.category?.name || categoryNameById(c.categoryId),
        name: c.name,
        description: c.description,
        status: c.active ? "Active" : "Inactive",
        assetCount: c.assetCount,
        healthIndex: c.healthIndex,
        healthLabel: c.healthLabel,
    });

    const fetchAll = async () => {
        setLoading(true);
        setError(null);
        try {
            const [catRes, subRes] = await Promise.all([
                getAssetCategories(),
                getSubCategories(),
            ]);
            const cats = catRes.data?.data ?? catRes.data?.content ?? catRes.data ?? [];
            setCategories(Array.isArray(cats) ? cats : []);

            const raw = subRes.data?.data ?? subRes.data?.content ?? subRes.data ?? [];
            const list = Array.isArray(raw) ? raw : [];
            // map using the just-fetched categories (not stale state)
            setSubCategories(list.map((c) => mapSubCategory(c, cats)));
        } catch (err) {
            console.error(err);
            setError('Failed to load sub categories');
            notify.error(err, 'Failed to load sub category.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll();
    }, []);

    const filteredSubCategories = useMemo(() => {
        const keyword = search.toLowerCase().trim();
        return subCategories.filter((item) => {


            const matchesSearch =
                item.name?.toLowerCase().includes(keyword) ||
                item.description?.toLowerCase().includes(keyword) ||
                item.parentCategory?.toLowerCase().includes(keyword);

            const matchesStatus =
                statusFilter === "All" ||
                item.status === statusFilter;

            const matchesCategory =
                categoryFilter === "All" ||
                item.parentCategory === categoryFilter;

            return matchesSearch && matchesStatus && matchesCategory;
        });
    }, [subCategories, search, statusFilter, categoryFilter])

    const STATS = [
        {
            title: "Total Sub Categories",
            value: `${subCategories.length}`,
            icon: <Blocks size={18} />,
            iconBg: "bg-[#D5E3FF]",
            iconColor: "text-[#00376C]",
            color: "text-[#1B1B1F]",
        },
        {
            title: "Active Sub Categories",
            value: `${subCategories.filter((c) => c.status == 'Active').length}`,
            icon: <CircleCheck size={18} />,
            iconBg: "bg-[#DCFCE7]",
            iconColor: "text-[#15803D]",
            color: "text-[#15803D]",
        },
        {
            title: "Inactive Sub Categories",
            value: `${subCategories.filter((c) => c.status == 'Inactive').length}`,
            icon: <CircleX size={18} />,
            iconBg: "bg-[#FEE2E2]",
            iconColor: "text-[#DC2626]",
            color: "text-[#DC2626]",
        },
    ];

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
        await deleteSubCategory(deleteTarget.id);
        closeDeleteConfirm();
        fetchAll();
    } catch (err) {
        console.error(err);
    } finally {
        setDeleteSaving(false);
    }
};

    const openEditModal = (row) => {
        setEditingSubCategory(row);
        setShowAddSubCategory(true);
    };

    const openCreateModal = () => {
        setEditingSubCategory(null);
        setShowAddSubCategory(true);
    };

    const closeModal = () => {
        setShowAddSubCategory(false);
        setEditingSubCategory(null);
    };

    const handleSaveSubCategory = (data) => {
        setSubCategories((prev) => [
            ...prev,
            {
                id: prev.length ? Math.max(...prev.map((c) => c.id)) + 1 : 1,
                parentCategory: data.parentCategory,
                name: data.name,
                description: data.description,
                status: data.status,
            },
        ]);
    };

    const columns = useMemo(() => [
        {
            id: "sno",
            header: ({ column }) => (
                <DataGridColumnHeader title="S.NO" column={column} className="text-[#43474F] font-semibold" />
            ),
            cell: ({ row }) => (
                <span className="text-gray-500 py-2 text-xs">{String(row.index + 1).padStart(2, '0')}</span>
            ),
            enableSorting: false,
            size: 36,
        },
        {
            id: "parentCategory",
            accessorFn: (row) => row.parentCategory,
            header: ({ column }) => (
                <DataGridColumnHeader title="PARENT CATEGORY" column={column} className="text-[#43474F] font-semibold" />
            ),
            cell: ({ row }) => (
                <div
                    className="font-medium text-xs text-gray-800 py-2 truncate block max-w-[150px]"
                    title={row.original.parentCategory}
                >
                    {row.original.parentCategory || '—'}
                </div>
            ),
            enableSorting: false,
            size: 150,
        },
        {
            id: "name",
            accessorFn: (row) => row.name,
            header: ({ column }) => (
                <DataGridColumnHeader title="SUB CATEGORY NAME" column={column} className="text-[#43474F] font-semibold" />
            ),
            cell: ({ row }) => (
                <div
                    className="font-medium text-xs text-gray-800 py-2 truncate block max-w-[180px]"
                    title={row.original.name}
                >
                    {row.original.name}
                </div>
            ),
            enableSorting: false,
            size: 180,
        },

        {
            id: "status",
            accessorFn: (row) => row.status,
            header: ({ column }) => (
                <DataGridColumnHeader title="STATUS" column={column} className="text-[#43474F] font-semibold" />
            ),
            cell: ({ row }) => <StatusBadge status={row.original.status} />,
            enableSorting: false,
            size: 80,
        },
        {
            id: "actions",
            header: ({ column }) => (
                <DataGridColumnHeader title="ACTIONS" column={column} className="text-[#43474F] font-semibold py-4" />
            ),
            cell: ({ row }) => (
                <div className="flex items-center gap-3 py-1 whitespace-nowrap">
                    <button type="button" onClick={() => setViewingSubCategory(row.original)} title="View Sub Category">
                        <Eye size={18} className="text-gray-500 hover:text-blue-600 cursor-pointer" />
                    </button>
                    {canEdit && (
                        <button type="button" onClick={() => openEditModal(row.original)} title="Edit Sub Category">
                            <SquarePen size={18} className="text-gray-500 hover:text-green-600 cursor-pointer" />
                        </button>
                    )}
                    {canDelete && (
                        <button type="button" onClick={() => openDeleteConfirm(row.original)} title="Delete Sub Category">
                            <Trash2 size={18} className="text-red-300 hover:text-red-600 cursor-pointer" />
                        </button>
                    )}
                </div>
            ),
            enableSorting: false,
            size: 80,
        },
    ], [canEdit, canDelete]
    )
    const table = useReactTable({
        data: filteredSubCategories,
        columns,
        state: { pagination },
        onPaginationChange: setPagination,
        getCoreRowModel: getCoreRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
    });

    if (!canView) {
        return <AccessDenied pageTitle="Sub Category Master" />;
    }

    return (
        <Container>
            <div className="pt-2 pb-6 mx-auto space-y-4">
                <PageHeader
                    title="Asset Sub Categories"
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
                                    Add Sub Category
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />

            <PageErrorAlert error={error} onRetry={fetchAll} className="my-3" />

            {/* Stat cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 text-[#43474F]">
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
            <div className="flex flex-col gap-4">

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-center">
                    <SearchBar
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleApplyFilter()}
                        placeholder="Search by name, code or description..."
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                            {/* Category */}
                            <Select
                                value={categoryFilter}
                                onValueChange={(value) => setCategoryFilter(value)}
                            >
                                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl text-sm text-gray-600">
                                    <SelectValue placeholder="All Categories" />
                                </SelectTrigger>

                                <SelectContent>
                                    <SelectItem value="All">
                                        All Categories
                                    </SelectItem>

                                    {[...new Set(
                                        subCategories
                                             .map(item => item.parentCategory)
                                            .filter(Boolean)
                                    )].map((category) => (
                                        <SelectItem
                                            key={category}
                                            value={category}
                                        >
                                            {category}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>


                            {/* Status */}
                            <Select
                                value={statusFilter}
                                onValueChange={(value) => setStatusFilter(value)}
                            >
                                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl text-sm text-gray-600">
                                    <SelectValue placeholder="All Status" />
                                </SelectTrigger>

                                <SelectContent>
                                    <SelectItem value="All">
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
                <DataGrid
                    table={table}
                    recordCount={filteredSubCategories.length}
                    className="rounded-2xl"
                    tableLayout={{
                        dense: true,
                        width: 'fixed',
                        cellBorder: true,
                        headerBorder: true,
                        rowBorder: true,
                    }}
                >
                    {loading && <p className="p-4 text-sm text-gray-500">Loading sub categories...</p>}
                    <Card className="rounded-t-none border-t-0 rounded-2xl">
                        <CardTable className="w-full overflow-x-hidden">
                            <DataGridTable />
                        </CardTable>
                        <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                            <DataGridPagination />
                        </CardFooter>
                    </Card>
                </DataGrid>
            </div>

            <AddSubCategoryModal
                isOpen={showAddSubCategory}
                onClose={closeModal}
                onSaved={fetchAll}
                initialData={editingSubCategory}
            />

            <AssetSubCategoryDetailsModal
                isOpen={!!viewingSubCategory}
                onClose={() => setViewingSubCategory(null)}
                subCategory={viewingSubCategory}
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
                    tableName="assets_subcategory"
                    title="Export Asset Sub Category Report"
                />
            </div>
        </Container>
    );
};

export default AssetSubCategory;