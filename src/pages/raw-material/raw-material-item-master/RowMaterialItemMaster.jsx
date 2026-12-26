import { CircleCheck, CircleX, ClipboardList, Download, Eye, SquarePen, Trash2 } from 'lucide-react'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SearchBar } from '@/components/common/SearchBar';
import { getCoreRowModel, getPaginationRowModel, useReactTable, getSortedRowModel } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Container } from "@/components/common/container";
import StatusConfirmModal from "@/utils/StatusConfirmModal";
import { updateRawMaterialItemStatusById } from "@/services/apiServices";
import { deleteRawMaterialItemById, getAllRawMaterialCategory, getAllRawMaterialItems } from '../../../services/apiServices';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';

import { useNavigate } from 'react-router';
import HeaderActionButton from '../../../components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import MasterExportModal from '../../../utils/MasterExportModal';

const RowMaterialItemMaster = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Raw Material Items');
    const navigate = useNavigate();
    const [itemData, setItemData] = useState([]);
    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const debouncedSearchRef = useRef("");
    const [statusFilter, setStatusFilter] = useState("Active");
    const [categoryList, setCategoryList] = useState([]);
    const [typeFilter, setTypeFilter] = useState("");
    const [showStatusConfirm, setShowStatusConfirm] = useState(false);
    const [statusTarget, setStatusTarget] = useState(null);
    const [statusSaving, setStatusSaving] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [stats, setStats] = useState({
        total: 0,
        active: 0,
        inactive: 0,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [showExportModal, setShowExportModal] = useState(false);
    const [sorting, setSorting] = useState([]);

    const fetchCategories = useCallback(async () => {
        try {
            const res = await getAllRawMaterialCategory(0);

            const list =
                res?.data?.data?.["Raw Material Category Details"] || [];

            setCategoryList(list);
        } catch (err) {
            console.error("Category API Error:", err);
        }
    }, []);

    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    useEffect(() => {
        const trimmed = searchTerm.trim();
        if (trimmed === debouncedSearchRef.current) return;
        const timer = setTimeout(() => {
            debouncedSearchRef.current = trimmed;
            setDebouncedSearch(trimmed);
            setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const fetchRawMaterialList = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);

            let isActive = "";

            if (statusFilter === "Active") {
                isActive = true;
            } else if (statusFilter === "Inactive") {
                isActive = false;
            }

            const res = await getAllRawMaterialItems(
                typeFilter || 0,
                0,
                isActive,
                debouncedSearch,
                pagination.pageIndex + 1,
                pagination.pageSize
            );
            const responseData = res?.data?.data || {};

            const list = responseData["Raw Material Details"] || [];

            const mapped = list.map((item) => {
                const latestImage = [...(item.images || [])]
                    .filter(img => img.path)
                    .sort((a, b) => b.id - a.id)[0];

                return {
                    id: item.id,
                    image: latestImage?.path || "",
                    name: item.nameEnglish,
                    nameEnglish: item.nameEnglish,
                    category:
                        item.rawMaterialCat?.nameEnglish ||
                        item.rawMaterialCategoryName ||
                        "",
                    unit:
                        item.unit?.nameEnglish ||
                        item.unitName ||
                        "",
                    rate: item.supplierRate,
                    status: item.isActive ? "Active" : "Inactive",

                    rawMaterialCatId:
                        item.rawMaterialCatId ??
                        item.rawMaterialCategory?.id,

                    unitId:
                        item.unitId ??
                        item.unit?.id,

                    supplierRate: item.supplierRate,
                    dailyConsumption: item.dailyConsumption,
                    expiryDate: item.expiryDate,
                    opbStock: item.opbStock,
                    minStock: item.minStock,
                    minOrder: item.minOrder,
                    sequence: item.sequence,
                    weightPer100Pax: item.weightPer100Pax,
                    hsnCode: item.hsnCode,
                    tax: item.tax,
                    cess: item.cess,
                    isGeneralFix: item.isGeneralFix ?? false,
                    isApplyCal: item.isApplyCal ?? false,
                };
            });

            const serverTotal = Number(responseData.totalItems || 0);
            setItemData(mapped);
            setTotalItems(serverTotal);

            const activeFromServer = responseData.activeCount ?? responseData.activeItems;
            const inactiveFromServer = responseData.inactiveCount ?? responseData.inactiveItems;
            const totalFromServer = responseData.totalAllItems ?? responseData.totalCount;

            if (statusFilter === "Active") {
                setStats({
                    total: totalFromServer ?? serverTotal,
                    active: activeFromServer ?? serverTotal,
                    inactive: inactiveFromServer ?? 0,
                });
            } else if (statusFilter === "Inactive") {
                setStats({
                    total: totalFromServer ?? serverTotal,
                    active: activeFromServer ?? 0,
                    inactive: inactiveFromServer ?? serverTotal,
                });
            } else {
                const pageActive = mapped.filter((i) => i.status === "Active").length;
                const pageInactive = mapped.length - pageActive;
                setStats({
                    total: totalFromServer ?? serverTotal,
                    active: activeFromServer ?? pageActive,
                    inactive: inactiveFromServer ?? pageInactive,
                });
            }

        } catch (err) {
            console.error("Failed to load raw materials:", err);
            setError("Failed to load raw materials");
        } finally {
            setLoading(false);
        }
    }, [
        debouncedSearch,
        statusFilter,
        typeFilter,
        pagination.pageIndex,
        pagination.pageSize
    ]);

    const handleEdit = async (id) => {
        navigate(`/material/items/edit/${id}`);
    };

    const handleView = async (id) => {
        navigate(`/material/items/view/${id}`);
    };

    useEffect(() => {
        fetchRawMaterialList();
    }, [fetchRawMaterialList]);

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
        setDeleteLoading(true);
        try {
            await deleteRawMaterialItemById(deleteTarget.id);
            closeDeleteConfirm();
            fetchRawMaterialList();
        } catch (err) {
            console.error(err);
        } finally {
            setDeleteLoading(false);
        }
    };

    const openStatusConfirm = (row) => {
        setStatusTarget({
            id: row.id,
            itemLabel: row.name,
            status: row.status,
            nextActive: row.status !== "Active",
            nextStatusLabel: row.status === "Active" ? "Inactive" : "Active",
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
        setStatusSaving(true);
        try {
            await updateRawMaterialItemStatusById(statusTarget.id, statusTarget.nextActive);
            closeStatusConfirm();
            fetchRawMaterialList();
        } catch (err) {
            console.error(err);
        } finally {
            setStatusSaving(false);
        }
    };

    const columns = useMemo(
        () => [
            {
                id: "sno",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="S.NO"
                        column={column}
                        className="text-[#43474F] font-semibold"
                    />
                ),
                cell: ({ row }) => (
                    <span className="text-gray-500 py-2 text-xs">
                        {String(
                            pagination.pageIndex * pagination.pageSize + row.index + 1
                        ).padStart(2, "0")}
                    </span>
                ),
                enableSorting: false,
                size: 70,
            },

            {
                accessorKey: "image",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="IMAGE"
                        column={column}
                        className="text-[#43474F] font-semibold"
                    />
                ),
                cell: ({ row }) => (
                    row.original.image ? (
                        <img
                            src={row.original.image}
                            alt={row.original.name}
                            className="w-12 h-12 rounded-lg object-cover"
                        />
                    ) : (
                        <div className="w-12 h-12 bg-gray-100 rounded-lg" />
                    )
                ),
                size: 100,
                enableSorting: false,
            },

            {
                accessorKey: "name",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="RAW MATERIAL NAME"
                        column={column}
                        className="text-[#43474F] font-semibold py-4 text-sm"
                    />
                ),
                cell: ({ row }) => (
                    <button
                        type="button"
                        onClick={() => (canEdit ? handleEdit(row.original.id) : handleView(row.original.id))}
                        className="font-medium text-xs text-gray-800 py-2 capitalize truncate max-w-full w-full text-left hover:underline block"
                        title={row.original.name}
                    >
                        {row.original.name}
                    </button>
                ),
                size: 240,
                enableSorting: true,
            },

            {
                accessorKey: "category",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="RAW MATERIAL CATEGORY"
                        column={column}
                        className="text-[#43474F] font-semibold"
                    />
                ),
                cell: ({ row }) => (
                    <span className="font-medium text-xs text-gray-800 py-2 capitalize truncate max-w-full block" title={row.original.category}>
                        {row.original.category || '—'}
                    </span>
                ),
                size: 220,
                enableSorting: false,
            },

            {
                accessorKey: "unit",
                header: ({ column }) => (
                    <DataGridColumnHeader
                        title="UNIT"
                        column={column}
                        className="text-[#43474F] font-semibold"
                    />
                ),
                cell: ({ row }) => (
                    <span className="font-medium text-xs text-gray-800 py-2 uppercase truncate max-w-full block" title={row.original.unit}>
                        {row.original.unit || '—'}
                    </span>
                ),
                size: 110,
                enableSorting: false,
            },
            {
                accessorKey: "status",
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
                            checked={row.original.status === "Active"}
                            disabled={!canEdit}
                            onChange={() => canEdit && openStatusConfirm(row.original)}
                            className="sr-only peer"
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
                size: 100,
                enableSorting: false,
            },

            {
                id: "actions",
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
                            size={17}
                            onClick={() => handleView(row.original.id)}
                            className="text-gray-500 hover:text-green-600 cursor-pointer"
                            title="View Details"
                        />

                        {canEdit && (
                            <SquarePen
                                size={17}
                                onClick={() => handleEdit(row.original.id)}
                                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                                title="Edit"
                            />
                        )}

                        {canDelete && (
                            <Trash2
                                size={17}
                                onClick={() => openDeleteConfirm(row.original)}
                                className="text-red-300 cursor-pointer hover:text-red-700"
                                title="Delete"
                            />
                        )}
                    </div>
                ),
            },
        ],
        [canEdit, canDelete, pagination],
    );

    const STATS = [
        {
            title: "Total item",
            value: `${stats.total}`,
            icon: <ClipboardList size={18} />,
            iconBg: 'bg-[#D5E3FF]',
            iconColor: 'text-[#00376C]',
            color: 'text-[#1B1B1F]'
        },
        {
            title: "Active item",
            value: `${stats.active}`,
            icon: <CircleCheck size={18} />,
            iconBg: 'bg-[#DCFCE7]',
            iconColor: 'text-[#16A34A]',
            color: 'text-[#16A34A]'
        },
        {
            title: "Inactive item",
            value: `${stats.inactive}`,
            icon: <CircleX size={18} />,
            iconBg: 'bg-[#FEE2E2]',
            iconColor: 'text-[#DC2626]',
            color: 'text-[#DC2626]'
        },
    ];

    const table = useReactTable({
        data: itemData,
        columns,
        state: {
            pagination, sorting
        },
        onPaginationChange: setPagination,
        getSortedRowModel: getSortedRowModel(),
        onSortingChange: setSorting,
        manualPagination: true,
        pageCount: Math.ceil(totalItems / pagination.pageSize),
        getCoreRowModel: getCoreRowModel(),
    });

    if (!canView) {
        return <AccessDenied pageTitle="Raw Material Items" />;
    }

    return (
        <Container>
            <div className='pt-2 pb-6 mx-auto space-y-4'>
                <PageHeader
                    title="Raw Material Items"
                    actions={
                        <div className="flex items-center gap-3">
                            {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
                            {canAdd && (
                                <HeaderActionButton
                                    onClick={() => navigate('/material/items/add')}
                                >
                                    Add New Item
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />

                <PageErrorAlert error={error} onRetry={fetchRawMaterialList} className="my-3" />

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 mt-4">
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

                <div className="flex flex-col gap-4 mt-6">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        {/* Search */}
                        <SearchBar
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search by item name..."
                            wrapperClassName="md:col-span-2"
                        />

                        {/* Status */}
                        <Select
                            value={statusFilter}
                            onValueChange={(value) => {
                                setStatusFilter(value);
                                setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
                            }}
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


                        {/* Category Type */}
                        <Select
                            value={typeFilter || "all"}
                            onValueChange={(value) => {
                                setTypeFilter(value === "all" ? "" : value);
                                setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
                            }}
                        >
                            <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl">
                                <SelectValue placeholder="All Categories" />
                            </SelectTrigger>

                            <SelectContent>
                                <SelectItem value="all">
                                    All Categories
                                </SelectItem>

                                {categoryList.map((category) => (
                                    <SelectItem
                                        key={category.id}
                                        value={String(category.id)}
                                    >
                                        {category.nameEnglish}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Table */}
                <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
                    {loading && <p className="p-4 text-sm text-gray-500">Loading raw material types...</p>}
                    <DataGrid
                        table={table}
                        recordCount={totalItems}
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
            </div>
            <StatusConfirmModal
                isOpen={showStatusConfirm}
                onClose={closeStatusConfirm}
                onConfirm={confirmStatusChange}
                itemLabel={statusTarget?.itemLabel}
                nextStatusLabel={statusTarget?.nextStatusLabel}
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
                tableName="rawmaterial"
                title="Export Raw Material Report"
            />
        </Container>
    )
}

export default RowMaterialItemMaster