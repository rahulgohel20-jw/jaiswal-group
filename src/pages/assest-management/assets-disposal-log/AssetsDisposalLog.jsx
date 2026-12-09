import {
    BadgeDollarSign,
    CalendarDays,
    ClipboardList,
    Download,
    Eye,
    SquarePen,
    Trash2,
} from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { getCoreRowModel, getPaginationRowModel, useReactTable, getSortedRowModel } from "@tanstack/react-table";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { useNavigate } from "react-router";
import { Container } from "@/components/common/container";
import DeleteConfirmModal from "@/utils/DeleteConfirmModal";
import { usePagePermissions } from "@/utils/permissions";
import { AccessDenied } from "@/components/common/AccessDenied";
import { PageHeader } from "@/components/common/PageHeader";
import { HeaderActionButton } from "@/components/common/HeaderActionButton";
import { SearchBar } from "@/components/common/SearchBar";
import { getAllAssetsDisposal, deleteAssetDisposalById, getAssetDisposalById } from "../../../services/apiServices";
import ViewDisposalModal from "./ViewDisposalModal";
import MasterExportModal from "../../../utils/MasterExportModal";

const FETCH_ALL_PAGE_SIZE = 1000;

const unwrapList = (response) =>
    response?.data?.data?.content ?? response?.data?.content ?? response?.data?.data ?? response?.data ?? [];

const toDisplayDate = (apiDate) => {
    if (!apiDate) return "-";
    // Accepts dd/MM/yyyy from the API as-is; falls back to raw value otherwise.
    return apiDate;
};

const toCurrency = (value) => {
    const num = Number(value) || 0;
    return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const mapDisposalToRow = (record) => ({
    id: record.id,
    assetId: record.asset?.assetCode ?? record.assetCode ?? `AST-${record.assetId}`,
    assetName: record.asset?.itemName ?? record.assetName ?? "-",
    model: record.asset?.model ?? record.model ?? "",
    orgName: record.orgName ?? record.org?.orgName ?? `Org #${record.orgId}`,
    subOutletName:
        record.subOutletName ??
        record.subOutlet?.subOutletName ??
        "-",
    date: toDisplayDate(record.disposalDate),
    method: record.disposableMethod ?? "-",
    saleValue: toCurrency(record.saleValue),
    approvedBy: record.approvedByName ?? record.approvedBy?.name ?? (record.approvedById ? `User #${record.approvedById}` : "-"),
});

const DISPOSAL_TEXT_COLORS = {
    SALE: "text-emerald-600",
    SCRAP: "text-rose-600",
    DONATION: "text-blue-600",
    RECYCLED: "text-amber-600",
};
const parseDateToTimestamp = (dateStr) => {
    if (!dateStr || dateStr === "-") return 0;
    const [day, month, year] = dateStr.split("/").map(Number);
    if (!day || !month || !year) return 0;
    return new Date(year, month - 1, day).getTime();
};

const DisposalBadge = ({ type }) => {
    const color = DISPOSAL_TEXT_COLORS[type] ?? "text-gray-600";
    return (
        <span className={`text-xs font-semibold whitespace-nowrap uppercase tracking-wide ${color}`}>
            {type || "—"}
        </span>
    );
};

const AssetsDisposalLog = () => {
    const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions("Asset Disposal");
    const navigate = useNavigate();

    const [disposalData, setDisposalData] = useState([]);
    const [loading, setLoading] = useState(false);

    const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
    const [searchText, setSearchText] = useState("");
    const [dateFilter, setDateFilter] = useState("");

    const [showViewDisposal, setShowViewDisposal] = useState(false);
    const [viewLoading, setViewLoading] = useState(false);
    const [viewDisposalData, setViewDisposalData] = useState(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteSaving, setDeleteSaving] = useState(false);
     const [sorting, setSorting] = useState([]);
     const [showExportModal, setShowExportModal] = useState(false);

    const loadDisposals = async () => {
        setLoading(true);

        try {
            const response = await getAllAssetsDisposal(0, FETCH_ALL_PAGE_SIZE);
            const records = unwrapList(response);
            setDisposalData((records ?? []).map(mapDisposalToRow));
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadDisposals();
    }, []);

    const handleViewDisposal = async (id) => {
        try {
            setViewLoading(true);

            const res = await getAssetDisposalById(id);

            const data = res?.data?.data ?? res?.data ?? null;

            setViewDisposalData(data);
            setShowViewDisposal(true);
        } catch (error) {
            console.error("Failed to fetch disposal details:", error);
        } finally {
            setViewLoading(false);
        }
    };
    const openDeleteConfirm = (row) => {
        setDeleteTarget({
            id: row.id,
            itemLabel: `${row.assetName} (${row.assetId})`,
        });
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
            await deleteAssetDisposalById(deleteTarget.id);
            closeDeleteConfirm();
            await loadDisposals();
        } catch (err) {
            console.error(err);
        } finally {
            setDeleteSaving(false);
        }
    };

    const columns = useMemo(
        () => [
            {
                id: "sno",
                header: ({ column }) => <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => (
                    <span className="text-gray-500 py-2 text-xs">{String(row.index + 1).padStart(2, '0')}</span>
                ),
                enableSorting: false,
                size: 36,
            },
            {
                accessorKey: "assetId",
                header: ({ column }) => <DataGridColumnHeader title="ASSET ID" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => (
                    <button
                        type="button"
                        onClick={() => handleViewDisposal(row.original.id)}
                        className="font-semibold text-[#084E92] text-xs hover:underline cursor-pointer text-left"
                    >
                        {row.original.assetId}
                    </button>
                ),
                enableSorting: true,
                size: 100,
            },

            {
                accessorKey: "assetName",
                header: ({ column }) => <DataGridColumnHeader title="ASSET NAME" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => (
                    <span title={row.original.assetName} className="font-medium text-xs text-gray-800 truncate max-w-[130px] block">
                        {row.original.assetName}
                    </span>
                ),
                enableSorting: true,
                size: 130,
            },
            {
                accessorKey: "Unit",
                header: ({ column }) => <DataGridColumnHeader title="UNIT" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => <span title={row.original.orgName} className="font-medium text-xs text-gray-800 truncate max-w-[110px] block">{row.original.orgName}</span>,
                enableSorting: false,
                size: 110,
            },

            {
                accessorKey: "SubUnit",
                header: ({ column }) => <DataGridColumnHeader title="SUB UNIT" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => <span title={row.original.subOutletName} className="font-medium text-xs text-gray-800 truncate max-w-[110px] block">{row.original.subOutletName || '-'}</span>,
                enableSorting: false,
                size: 110,
            },

            {
                accessorKey: "date",
                header: ({ column }) => <DataGridColumnHeader title="DATE" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => <span className="text-gray-600 font-medium text-xs whitespace-nowrap">{row.original.date}</span>,
                enableSorting: true,
                sortingFn: (rowA, rowB, columnId) => {
                    const timeA = parseDateToTimestamp(rowA.getValue(columnId));
                    const timeB = parseDateToTimestamp(rowB.getValue(columnId));
                    return timeA - timeB;
                },
                size: 85,
            },

            {
                accessorKey: "method",
                header: ({ column }) => <DataGridColumnHeader title="METHOD" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => <DisposalBadge type={row.original.method} />,
                enableSorting: false,
                size: 75,
            },

            {
                accessorKey: "saleValue",
                header: ({ column }) => <DataGridColumnHeader title="SALE VALUE" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => <span className="font-medium text-xs text-gray-800">{row.original.saleValue}</span>,
                enableSorting: true,
                size: 85,
            },

            {
                accessorKey: "approvedBy",
                header: ({ column }) => <DataGridColumnHeader title="APPROVED BY" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => (
                    <span title={row.original.approvedBy} className="font-medium text-xs text-gray-800 truncate max-w-[110px] block">
                        {row.original.approvedBy}
                    </span>
                ),
                enableSorting: false,
                size: 110,
            },

            {
                id: "actions",
                header: ({ column }) => <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />,
                cell: ({ row }) => (
                    <div className="flex items-center gap-2 whitespace-nowrap">
                        <button
                            onClick={() => handleViewDisposal(row.original.id)}
                            className="text-gray-500 hover:text-green-600 cursor-pointer"
                            title="View Disposal"
                        >
                            <Eye size={18} />
                        </button>

                        {canEdit && (
                            <button
                                onClick={() => navigate(`/assets/edit-disposal/${row.original.id}`)}
                                className="text-gray-500 hover:text-blue-600 cursor-pointer"
                                title="Edit Disposal"
                            >
                                <SquarePen size={18} />
                            </button>
                        )}

                        {canDelete && (
                            <button
                                onClick={() => openDeleteConfirm(row.original)}
                                className="text-red-300 hover:text-red-600 cursor-pointer"
                                title="Delete Disposal"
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
        [canEdit, canDelete, navigate],
    );

    const filteredDisposalData = useMemo(() => {
        return disposalData.filter((item) => {
            const keyword = searchText.toLowerCase();

            const matchesSearch =
                !keyword ||
                item.assetId.toLowerCase().includes(keyword) ||
                item.assetName.toLowerCase().includes(keyword) ||
                item.approvedBy.toLowerCase().includes(keyword) ||
                item.subOutletName.toLowerCase().includes(keyword);

            const matchesDate = !dateFilter || item.date.toLowerCase().includes(dateFilter.toLowerCase());

            return matchesSearch && matchesDate;
        });
    }, [disposalData, searchText, dateFilter]);

    const stats = useMemo(() => {
        const total = disposalData.length;

        const soldRecords = disposalData.filter((item) =>
            /sale/i.test(item.method)
        );

        const soldRevenue = soldRecords.reduce(
            (sum, item) => {
                const numeric =
                    Number(
                        String(item.saleValue).replace(
                            /[^0-9.]/g,
                            ""
                        )
                    ) || 0;

                return sum + numeric;
            },
            0
        );

        const scrapped = disposalData.filter((item) =>
            /scrap/i.test(item.method)
        ).length;

        // API date format: dd/MM/yyyy
        const now = new Date();

        const thisMonth = disposalData.filter((item) => {
            const dateString = String(
                item.date ?? ""
            );

            const [day, month, year] =
                dateString.split("/");

            if (!day || !month || !year) {
                return false;
            }
            return (
                Number(month) - 1 ===
                now.getMonth() &&
                Number(year) ===
                now.getFullYear()
            );
        }).length;

        return [
            {
                title: "Total Records",
                value: String(total),
                icon: ClipboardList,
                iconBg: "bg-[#D5E3FF]",
                iconColor: "text-[#00376C]",
                color: "text-[#1B1B1F]",
            },
            {
                title: "Assets Sold",
                value: String(
                    soldRecords.length
                ),
                icon: BadgeDollarSign,
                iconBg: "bg-[#DCFCE7]",
                iconColor: "text-[#15803D]",
                color: "text-[#15803D]",
            },
            {
                title: "Scrapped",
                value: String(scrapped),
                icon: Trash2,
                iconBg: "bg-[#FEE2E2]",
                iconColor: "text-[#DC2626]",
                color: "text-[#DC2626]",
            },
            {
                title: "This Month",
                value: String(thisMonth),
                icon: CalendarDays,
                iconBg: "bg-[#FEF3C7]",
                iconColor: "text-[#B45309]",
                color: "text-[#1B1B1F]",
            },
        ];
    }, [disposalData]);

    const table = useReactTable({
        data: filteredDisposalData,
        columns,
        state: { pagination, sorting },
        onPaginationChange: setPagination,
        onSortingChange: setSorting,
        getSortedRowModel: getSortedRowModel(),
        getCoreRowModel: getCoreRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
    });

    if (!canView) {
        return <AccessDenied pageTitle="Asset Disposal" />;
    }

    return (
        <Container>
            <div className='pt-2 pb-6 mx-auto space-y-3.5'>
                <PageHeader
                    title="Asset Disposal Log"
                    actions={
                        <div className="flex items-center gap-3">
                            {canExport && <HeaderActionButton
                                variant="outline"
                                onClick={() => setShowExportModal(true)}
                                icon={<Download className={`w-3.5 h-3.5`} />}
                                label="Export"
                            />}
                            {canAdd && (
                                <HeaderActionButton to="/assets/add-disposal">
                                    New Disposal Entry
                                </HeaderActionButton>
                            )}
                        </div>
                    }
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    {stats.map((item, index) => {
                        const Icon = item.icon;

                        return (
                            <div key={index} className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
                                <div className={`w-9 h-9 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}>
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
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div className="md:col-span-3">
                            <SearchBar
                                value={searchText}
                                onChange={(e) => {
                                    setSearchText(e.target.value);
                                    setPagination({ pageIndex: 0, pageSize: 10 });
                                }}
                                onClear={() => {
                                    setSearchText('');
                                    setPagination({ pageIndex: 0, pageSize: 10 });
                                }}
                                placeholder="Search Asset ID, Name, or Approved By..."
                            />
                        </div>

                        <div className="col-span-1">
                            <div className="relative rounded-xl">
                                <input
                                    value={dateFilter}
                                    onChange={(e) => {
                                        setDateFilter(e.target.value);
                                        setPagination({ pageIndex: 0, pageSize: 10 });
                                    }}
                                    placeholder="Select timeframe"
                                    className="w-full h-10 border border-[#C3C6D1] rounded-xl pl-4 pr-4 outline-none text-sm"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Table */}
                <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
                    {loading && (
                        <div className="px-6 py-4 text-sm text-gray-500 bg-white">Loading disposal records...</div>
                    )}

                    <DataGrid
                        table={table}
                        recordCount={filteredDisposalData.length}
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
                    {showViewDisposal && (
                        <div className="fixed inset-0 z-50 flex justify-end">
                            <div
                                className="absolute inset-0 bg-black/20 backdrop-blur-[2px]"
                                onClick={() => { setShowViewDisposal(false); setViewDisposalData(null); }}
                            />
                            <div className="relative z-10 h-full w-full max-w-md bg-white shadow-xl">
                                <ViewDisposalModal
                                    disposal={viewDisposalData}
                                    loading={viewLoading}
                                    onClose={() => {
                                        setShowViewDisposal(false);
                                        setViewDisposalData(null);
                                    }}
                                />
                            </div>

                        </div>
                    )}
                </div>
            </div>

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
                tableName="asset_disposal"
                title="Export Asset Disposal Report"
            />
        </Container>
    );
};

export default AssetsDisposalLog;
