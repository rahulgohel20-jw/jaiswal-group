import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router';
import { getCoreRowModel, useReactTable,   getSortedRowModel } from '@tanstack/react-table';
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Container } from "@/components/common/container";
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { CircleCheck, CircleEllipsis, ClipboardList, Download, Eye, FileText, Plus, SquarePen, Trash2 } from 'lucide-react';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { deleteAssetMaintenanceById, getAllAssetsMaintenance, getAllAssetsMaintenancePaginated, getAssetMaintenanceById, getAssetsMaintenanceByStatus, getByMaintenanceDateRangeAndStatus } from '../../../services/apiServices';
import ViewMaintenanceModal from './ViewMaintenanceModal';
import MasterExportModal from '../../../utils/MasterExportModal';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';

const StatusBadge = ({ status }) => {
    return (
        <span className="text-xs font-semibold whitespace-nowrap text-gray-900 uppercase">
            {status || '—'}
        </span>
    );
};
const formatDateForComparison = (date) => {
    if (!date) return "";

    // API date: DD/MM/YYYY
    if (date.includes("/")) {
        const [day, month, year] = date.split("/");
        return `${year}-${month}-${day}`;
    }

    return date;
};
// Converts DD/MM/YYYY or YYYY-MM-DD date strings into numeric timestamps for sorting
const parseDateToTimestamp = (dateStr) => {
    if (!dateStr || dateStr === "-" || dateStr === "—") return 0;
    
    // DD/MM/YYYY
    if (dateStr.includes("/")) {
        const [day, month, year] = dateStr.split("/").map(Number);
        if (!day || !month || !year) return 0;
        return new Date(year, month - 1, day).getTime();
    }
    
    // YYYY-MM-DD or standard parseable format
    const parsed = new Date(dateStr).getTime();
    return isNaN(parsed) ? 0 : parsed;
};
const AssetsMaintenance = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Asset Maintenance');
    const [maintenanceData, setMaintenanceData] = useState([]);
    const [statsData, setStatsData] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
    const [searchText, setSearchText] = useState("");
    const [statusFilter, setStatusFilter] = useState("All Records");

    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteSaving, setDeleteSaving] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const [showViewMaintenance, setShowViewMaintenance] = useState(false);
    const [viewLoading, setViewLoading] = useState(false);
    const [viewMaintenanceData, setViewMaintenanceData] = useState(null);
     const [sorting, setSorting] = useState([]);
     const [showExportModal, setShowExportModal] = useState(false);

    const fetchStatsData = async () => {
        try {
            const res = await getAllAssetsMaintenance();

            const data = res?.data?.data ?? res?.data ?? [];

            setStatsData(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
        }
    };
    useEffect(() => {
        fetchStatsData();
    }, []);

    const STATS = useMemo(() => [
        {
            title: "Total Records",
            value: String(statsData.length || totalCount || 0),
            icon: ClipboardList,
            bg: "bg-[#D5E3FF]",
            iconColor: "text-[#00376C]",
            color: "text-[#1B1B1F]",
        },
        {
            title: "Completed",
            value: String(statsData.filter((i) => String(i.status).toUpperCase() === "COMPLETED").length),
            icon: CircleCheck,
            bg: "bg-[#DCFCE7]",
            iconColor: "text-[#15803D]",
            color: "text-[#15803D]",
        },
        {
            title: "In Progress",
            value: String(statsData.filter((i) => String(i.status).toUpperCase() === "IN_PROGRESS").length),
            icon: CircleEllipsis,
            bg: "bg-[#D5E3FF]",
            iconColor: "text-[#00376C]",
            color: "text-[#00376C]",
        },
        {
            title: "Pending",
            value: String(statsData.filter((i) => String(i.status).toUpperCase() === "PENDING").length),
            icon: FileText,
            bg: "bg-[#FEF3C7]",
            iconColor: "text-[#B45309]",
            color: "text-[#B45309]",
        },
    ], [statsData, totalCount]);

    const fetchMaintenanceData = async (pageIndex = pagination.pageIndex, pageSize = pagination.pageSize) => {
        setLoading(true);

        try {
            let res;
            if (fromDate && toDate) {
                // input[type="date"] gives yyyy-MM-dd
                // API expects dd/MM/yyyy

                const formatDateForApi = (date) => {
                    if (!date) return "";

                    const [year, month, day] = date.split("-");
                    return `${day}/${month}/${year}`;
                };

                const from = formatDateForApi(fromDate);
                const to = formatDateForApi(toDate);

                res = await getByMaintenanceDateRangeAndStatus(from, to, statusFilter);

                const data = res?.data?.data ?? [];

                setMaintenanceData(Array.isArray(data) ? data : []);
                setTotalCount(Array.isArray(data) ? data.length : 0);

                return;
            }
            if (statusFilter === "All Records") {
                // Get all records with pagination
                res = await getAllAssetsMaintenancePaginated(pageIndex, pageSize);
            } else {
                // Get records according to selected status
                res = await getAssetsMaintenanceByStatus(statusFilter);
            }

            const pageData = res?.data?.data ?? res?.data ?? {};

            // For paginated API
            const content = Array.isArray(pageData)
                ? pageData
                : pageData.content ?? [];

            const total = Array.isArray(pageData)
                ? pageData.length
                : pageData.totalElements ?? content.length;

            setMaintenanceData(content);
            setTotalCount(total);

        } catch (err) {
            console.error(err);
            setError(err);
            setMaintenanceData([]);
            setTotalCount(0);
        } finally {
            setLoading(false);
        }
    };
    // Refetch whenever the page or page size changes.
    useEffect(() => {
        fetchMaintenanceData(pagination.pageIndex, pagination.pageSize);
    }, [pagination.pageIndex, pagination.pageSize, statusFilter, fromDate, toDate]);

    const openDeleteConfirm = (row) => {
        setDeleteTarget({ id: row.id, itemLabel: row.itemName });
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
            await deleteAssetMaintenanceById(deleteTarget.id);
            closeDeleteConfirm();
            fetchMaintenanceData(); // refresh current page
            fetchStatsData(); //refresh stat data
        } catch (err) {
            console.error(err);
        } finally {
            setDeleteSaving(false);
        }
    };
    const handleViewMaintenance = async (id) => {
        try {
            setViewLoading(true);

            const res = await getAssetMaintenanceById(id);

            const data = res?.data?.data ?? res?.data ?? null;

            setViewMaintenanceData(data);
            setShowViewMaintenance(true);
        } catch (error) {
            console.error("Failed to fetch maintenance details:", error);
        } finally {
            setViewLoading(false);
        }
    };

    const columns = [
        {
            id: "sno",
            header: ({ column }) => <DataGridColumnHeader title="S.NO" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <span className="text-gray-500 py-2 text-xs">{String(row.index + 1).padStart(2, '0')}</span>
            ),
            enableSorting: false,
            size: 36,
        },
        {
            accessorKey: "assetId",
            header: ({ column }) => <DataGridColumnHeader title="ASSET IDENTITY" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <div>
                   <button
                     type="button"
                     onClick={() => handleViewMaintenance(row.original.id)}
                     className="text-[#084E92] font-semibold text-xs truncate max-w-[120px] hover:underline cursor-pointer text-left block"
                     title={row.original.assetCode}
                   >
                     {row.original.assetCode}
                   </button>
                   <span className="text-gray-500 text-[11px] truncate block max-w-[120px]">{row.original.itemName || '-'}</span>
                </div>
            ),
            enableSorting: true,
            size: 115,
        },
        {
            accessorKey: "orgName",
            header: ({ column }) => <DataGridColumnHeader title="UNIT" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => <span className="truncate block text-gray-800 font-medium text-xs max-w-[100px]" title={row.original.orgName}>{row.original.orgName ?? '-'}</span>,
            enableSorting: true,
            size: 95,
        },
        {
            accessorKey: "maintenanceDate",
            header: ({ column }) => <DataGridColumnHeader title="DATE" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => <span className="text-gray-600 font-medium text-xs whitespace-nowrap">{row.original.maintenanceDate ?? '-'}</span>,
            enableSorting: true,
            sortingFn: (rowA, rowB, columnId) => {
                const timeA = parseDateToTimestamp(rowA.getValue(columnId));
                const timeB = parseDateToTimestamp(rowB.getValue(columnId));
                return timeA - timeB;
            },
            size: 80,
        },
        {
            accessorKey: "nextServiceDate",
            header: ({ column }) => <DataGridColumnHeader title="NEXT DUE" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => <span className="text-gray-600 font-medium text-xs whitespace-nowrap">{row.original.nextServiceDate ?? '-'}</span>,
            enableSorting: true,
            sortingFn: (rowA, rowB, columnId) => {
                const timeA = parseDateToTimestamp(rowA.getValue(columnId));
                const timeB = parseDateToTimestamp(rowB.getValue(columnId));
                return timeA - timeB;
            },
            size: 80,
        },
        {
            accessorKey: "complaint",
            header: ({ column }) => <DataGridColumnHeader title="REPORTED ISSUE" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <span className="truncate block text-gray-800 font-medium text-xs max-w-[120px]" title={row.original.complaint}>{row.original.complaint || '-'}</span>
            ),
            enableSorting: false,
            size: 120,
        },
        {
            accessorKey: "engineerName",
            header: ({ column }) => <DataGridColumnHeader title="ENGINEER" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <span className="truncate block text-gray-800 font-medium text-xs max-w-[100px]" title={row.original.engineerName}>{row.original.engineerName || '-'}</span>
            ),
            enableSorting: false,
            size: 95,
        },
        {
            accessorKey: "cost",
            header: ({ column }) => <DataGridColumnHeader title="COST" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <span className="font-medium text-gray-800 text-xs whitespace-nowrap">₹{row.original.cost}</span>
            ),
            enableSorting: true,
            size: 80,
        },
        {
            accessorKey: "status",
            header: ({ column }) => <DataGridColumnHeader title="STATUS" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => <StatusBadge status={row.original.status} />,
            enableSorting: false,
            size: 80,
        },
        
        {
            id: "actions",
            header: ({ column }) => <DataGridColumnHeader title="ACTIONS" column={column} className="text-[#43474F] font-semibold whitespace-nowrap" />,
            cell: ({ row }) => (
                <div className="flex gap-2 my-1 items-center whitespace-nowrap">
                    <button onClick={() => handleViewMaintenance(row.original.id)} className="text-gray-500 hover:text-green-600 cursor-pointer">
                        <Eye size={18} />
                    </button>

                    {canEdit && <Link to={`/assets/edit-maintenance-log/${row.original.id}`}>
                        <button className="text-gray-500 hover:text-blue-600 cursor-pointer py-2">
                            <SquarePen size={18} />
                        </button>
                    </Link>}

                    {canDelete && <button onClick={() => openDeleteConfirm(row.original)} className="text-red-300 hover:text-red-600 cursor-pointer">
                        <Trash2 size={18} />
                    </button>}
                </div>
            ),
            enableSorting: false,
            size: 75
        },
    ];

    // Client-side filter over the CURRENT PAGE only (endpoint has no filter
    // params). Guarded with `?? ""` so missing fields never crash the filter.
    const filteredMaintenanceData = useMemo(() => {
        const q = searchText.toLowerCase();

        return maintenanceData.filter((item) => {
            const matchesSearch =
                q === "" ||
                (item.itemName ?? "").toLowerCase().includes(q) ||
                (item.assetCode ?? "").toLowerCase().includes(q) ||
                (item.engineerName ?? "").toLowerCase().includes(q) ||
                (item.orgName ?? "").toLowerCase().includes(q);

            return matchesSearch;
        });
    }, [maintenanceData, searchText]);

    const pageCount = pagination.pageSize > 0 ? Math.ceil(totalCount / pagination.pageSize) : 0;

    const table = useReactTable({
        data: filteredMaintenanceData,
        columns,
        state: { pagination, sorting },
        onPaginationChange: setPagination,
         getSortedRowModel: getSortedRowModel(),
         onSortingChange: setSorting,
        manualPagination: true,
        pageCount,
        getCoreRowModel: getCoreRowModel(),
    });
    if (!canView) {
        return <AccessDenied pageTitle="Asset Maintenance" />;
    }

    return (
        <Container>
            <div className='pt-2 pb-6 mx-auto space-y-3.5'>
                <PageHeader
                    title="Maintenance Log"
                    actions={
                        <div className="flex items-center gap-3">
                            {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
                            {canAdd && (
                                <HeaderActionButton to="/assets/add-maintenance-log">
                                    Add Maintenance Log
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />
                <PageErrorAlert error={error} onRetry={fetchMaintenanceData} className="my-3" />
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    {STATS.map((item, index) => {
                        const Icon = item.icon;
                        return (
                            <div key={index} className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.bg} ${item.iconColor}`}>
                                    <Icon size={18} />
                                </div>
                                <div className="flex flex-col items-end text-right">
                                    <span className="text-xs font-semibold text-[#00376C]">{item.title}</span>
                                    <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">{item.value}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div>
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
                        <div className="col-span-2">
                            <label className="text-xs text-gray-500 block mb-1">Search</label>
                            <SearchBar
                                placeholder="Asset ID, Name, Kitchen..."
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                            />
                        </div>

                        <div className="">
                            <div className="col-span-1">
                                <label className="text-xs text-gray-500 block mb-1">Status</label>
                            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value)}>
                                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl text-sm text-gray-600">
                                    <SelectValue placeholder="All Records" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="All Records">All Records</SelectItem>
                                    <SelectItem value="COMPLETED">Completed</SelectItem>
                                    <SelectItem value="PENDING">Pending</SelectItem>
                                    <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* <div className="col-span-1">
                            <label className="text-xs text-gray-500">From Date</label>
                            <input
                                type="date"
                                className="w-full border rounded-lg px-3 py-2 mt-1 outline-none"
                                value={fromDate}
                                onChange={(e) => {
                                    setFromDate(e.target.value);

                                    // Reset pagination when filter changes
                                    setPagination(prev => ({
                                        ...prev,
                                        pageIndex: 0,
                                    }));
                                }}
                                max={toDate || undefined}
                            />
                        </div> */}

                        {/* <div className="col-span-1">
                            <label className="text-xs text-gray-500">To Date</label>
                            <input
                                type="date"
                                className="w-full border rounded-lg px-3 py-2 mt-1 outline-none"
                                value={toDate}
                                onChange={(e) => {
                                    setToDate(e.target.value);

                                    // Reset pagination when filter changes
                                    setPagination(prev => ({
                                        ...prev,
                                        pageIndex: 0,
                                    }));
                                }}
                                min={fromDate || undefined}
                            />
                        </div> */}
                        </div>
                    </div>
                </div>

                <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden">
                    <DataGrid
                        table={table}
                        recordCount={totalCount}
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
                            <CardFooter className="bg-[#EFF4FF4D] border-t border-[#C3C6D1] rounded-b-2xl">
                                <DataGridPagination />
                            </CardFooter>
                        </Card>
                    </DataGrid>
                </div>

                {showViewMaintenance && (
                    <div className="fixed inset-0 z-50 flex justify-end">
                        <div
                            className="absolute inset-0 bg-black/20 backdrop-blur-[2px]"
                            onClick={() => { setShowViewMaintenance(false); setViewMaintenanceData(null); }}
                        />
                        <div className="relative z-10 h-full w-full max-w-md bg-white shadow-xl">
                            <ViewMaintenanceModal
                                maintenance={viewMaintenanceData}
                                loading={viewLoading}
                                onClose={() => {
                                    setShowViewMaintenance(false);
                                    setViewMaintenanceData(null);
                                }}
                            />
                        </div>

                    </div>
                )}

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
                    tableName="asset_maintenance_log"
                    title="Export Asset Maintenance Report"
                />
            </div>
        </Container>
    )
}

export default AssetsMaintenance;