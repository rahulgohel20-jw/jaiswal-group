import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  Plus,
  SquarePen,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router";
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel,
} from "@tanstack/react-table";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { Container } from "@/components/common/container";
import { usePagePermissions } from "@/utils/permissions";
import { AccessDenied } from "@/components/common/AccessDenied";
import { HeaderActionButton } from "@/components/common/HeaderActionButton";
import { PageHeader } from "@/components/common/PageHeader";
import SearchableSelect from "../../../utils/SearchableSelect";
import { PageErrorAlert } from "@/components/common/PageErrorAlert";
import { SearchBar } from "@/components/common/SearchBar";
import DeleteConfirmModal from "@/utils/DeleteConfirmModal";
import AssetPreviewDetail from "../assest-registry/AssetPreviewDetail";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { deleteAsset, getAssetCategories, getStatuses, getUnassignedAssets } from "../../../services/apiServices";

const STATUS_COLORS = {
  "IN USE": "text-blue-700",
  AVAILABLE: "text-emerald-700",
  MAINTENANCE: "text-amber-600",
  SCRAP: "text-red-600",
  DAMAGED: "text-rose-600",
};

const CONDITION_COLORS = {
  NEW: "text-emerald-600",
  GOOD: "text-blue-600",
  FAIR: "text-amber-600",
  POOR: "text-red-600",
};

const TruncatedCell = ({
  value,
  widthClass = "max-w-full",
  className = "text-gray-800 font-medium",
}) => (
  <span
    title={value || "—"}
    className={`block truncate text-xs ${className} ${widthClass}`}
  >
    {value || "—"}
  </span>
);

const extractAssetsArray = (res) => {
  if (!res) return [];
  const raw =
    res?.data?.data?.content ??
    res?.data?.content ??
    res?.data?.data ??
    res?.data ??
    res ??
    [];
  if (Array.isArray(raw)) return raw;
  return [];
};

const formatCurrency = (val) => {
  if (val === null || val === undefined || isNaN(val)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(val);
};

const UnassignedAssets = () => {
  const navigate = useNavigate();
  const { canView, canAdd, canEdit, canDelete } = usePagePermissions("Unassigned Assets");

  const [assets, setAssets] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [allStatuses, setAllStatuses] = useState([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [rowSelection, setRowSelection] = useState({});

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const normalizeAsset = useCallback((item) => ({
    id: item.id,
    assetCode: item.assetCode || `AST-${item.id}`,
    itemName: item.itemName || "—",
    categoryName: item.categoryName || "—",
    subCategoryName: item.subCategoryName || "",
    statusName: item.statusName ? item.statusName.toUpperCase() : "UNASSIGNED",
    conditionName: item.conditionName ? item.conditionName.toUpperCase() : "FAIR",
    purchaseCost: item.purchaseCost,
    currentValue: item.currentValue ?? item.purchaseCost,
    assetType: item.assetTypeName ?? "-",
    totalQuantity: item.totalQuantity ?? 0,
    availableQuantity: item.availableQuantity ?? 0,
    images: item.images || [],
    originalData: item,
  }), []);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getUnassignedAssets();
      const rawList = extractAssetsArray(res);
      setAssets(rawList.map(normalizeAsset));
      setRowSelection({});
    } catch (err) {
      console.error("Failed to fetch unassigned assets:", err);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          "Failed to load unassigned assets"
      );
    } finally {
      setLoading(false);
    }
  }, [normalizeAsset]);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  useEffect(() => {
    let cancelled = false;
    const fetchFilterOptions = async () => {
      const [catRes, statusRes] = await Promise.allSettled([
        getAssetCategories(),
        getStatuses(),
      ]);
      if (cancelled) return;
      if (catRes.status === "fulfilled") {
        setAllCategories(extractAssetsArray(catRes.value));
      } else {
        console.error("Failed to fetch asset categories:", catRes.reason);
      }
      if (statusRes.status === "fulfilled") {
        setAllStatuses(extractAssetsArray(statusRes.value));
      } else {
        console.error("Failed to fetch asset statuses:", statusRes.reason);
      }
    };
    fetchFilterOptions();
    return () => {
      cancelled = true;
    };
  }, []);

  const categoryOptions = useMemo(() => {
    const namesFromApi = allCategories
      .map((c) => c?.categoryName ?? c?.name)
      .filter((c) => c && String(c).trim() && String(c).trim() !== "—");
    const namesFromAssets = assets
      .map((a) => a.categoryName)
      .filter((c) => c && String(c).trim() && String(c).trim() !== "—");
    const unique = Array.from(
      new Set([...namesFromApi, ...namesFromAssets].map((c) => String(c).trim()))
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "all", label: "All Categories" },
      ...unique.map((cat) => ({ value: cat, label: cat })),
    ];
  }, [allCategories, assets]);

  const statusOptions = useMemo(() => {
    const namesFromApi = allStatuses
      .map((s) => s?.statusName ?? s?.name)
      .filter((s) => s && String(s).trim() && String(s).trim() !== "—");
    const namesFromAssets = assets
      .map((a) => a.statusName)
      .filter((s) => s && String(s).trim() && String(s).trim() !== "—" && s !== "UNASSIGNED");
    const unique = Array.from(
      new Set([...namesFromApi, ...namesFromAssets].map((s) => String(s).trim().toUpperCase()))
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "all", label: "All Status" },
      ...unique.map((st) => ({ value: st, label: st })),
    ];
  }, [allStatuses, assets]);

  const filteredData = useMemo(() => {
    return assets.filter((item) => {
      const q = search.toLowerCase();
      const matchesSearch =
        item.assetCode.toLowerCase().includes(q) ||
        item.itemName.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q);

      const matchesCategory =
        !categoryFilter ||
        categoryFilter === "all" ||
        item.categoryName.trim().toLowerCase() === categoryFilter.trim().toLowerCase();

      const matchesStatus =
        !statusFilter ||
        statusFilter === "all" ||
        item.statusName.trim().toUpperCase() === statusFilter.trim().toUpperCase();

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [assets, search, categoryFilter, statusFilter]);

  useEffect(() => {
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }, [search, categoryFilter, statusFilter]);

  const openDeleteConfirm = useCallback((row) => {
    setDeleteTarget({ id: row.id, itemLabel: row.itemName });
    setShowDeleteConfirm(true);
  }, []);

  const closeDeleteConfirm = useCallback(() => {
    if (deleteSaving) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  }, [deleteSaving]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSaving(true);
    try {
      await deleteAsset(deleteTarget.id);
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      await fetchAssets();
    } catch (err) {
      console.error("Failed to delete asset:", err);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          "Failed to delete asset"
      );
    } finally {
      setDeleteSaving(false);
    }
  };

  // Column definitions with checkbox column
  const columns = useMemo(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <div className="flex items-center justify-center">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer"
              checked={table.getIsAllPageRowsSelected()}
              ref={(el) => {
                if (el) el.indeterminate = table.getIsSomePageRowsSelected();
              }}
              onChange={table.getToggleAllPageRowsSelectedHandler()}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center py-2">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer"
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onChange={row.getToggleSelectedHandler()}
            />
          </div>
        ),
        enableSorting: false,
        size: 36,
      },
      {
        id: "sno",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="my-1.5 text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs font-medium">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, "0")}
          </span>
        ),
        enableSorting: false,
        size: 44,
      },
      {
        id: "assetCode",
        accessorFn: (row) => row.assetCode,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ASSET ID"
            column={column}
            className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-xs text-[#084E92] whitespace-nowrap">
            {row.original.assetCode}
          </span>
        ),
        enableSorting: true,
        size: 95,
      },
      {
        id: "itemName",
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ITEM NAME"
            column={column}
            className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <div className="flex flex-col py-1 max-w-[140px]">
            <TruncatedCell
              value={row.original.itemName}
              className="font-medium text-gray-900 text-xs"
            />
            {row.original.subCategoryName && (
              <span className="text-[11px] text-gray-400 truncate" title={row.original.subCategoryName}>
                {row.original.subCategoryName}
              </span>
            )}
          </div>
        ),
        enableSorting: true,
        size: 160,
      },
      {
        id: "categoryName",
        accessorFn: (row) => row.categoryName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="CATEGORY"
            column={column}
            className="my-1.5 text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.categoryName}
            widthClass="max-w-[110px]"
            className="text-gray-700 text-xs"
          />
        ),
        enableSorting: false,
        size: 120,
      },
      {
        id: "statusName",
        accessorFn: (row) => row.statusName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="STATUS"
            column={column}
            className="my-1.5 text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => {
          const status = row.original.statusName;
          const style = STATUS_COLORS[status] || "text-gray-600";
          return (
            <span className={`text-xs font-semibold whitespace-nowrap ${style}`}>
              {status}
            </span>
          );
        },
        enableSorting: false,
        size: 80,
      },
      {
        id: "conditionName",
        accessorFn: (row) => row.conditionName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="CONDITION"
            column={column}
            className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => {
          const cond = row.original.conditionName;
          const style = CONDITION_COLORS[cond] || "text-gray-600";
          return (
            <span className={`text-xs font-semibold whitespace-nowrap ${style}`}>
              {cond}
            </span>
          );
        },
        enableSorting: true,
        size: 95,
      },
      {
        id: "currentValue",
        accessorFn: (row) => row.currentValue ?? row.purchaseCost ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="VALUE"
            column={column}
            className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-xs text-gray-800 whitespace-nowrap">
            {formatCurrency(row.original.currentValue ?? row.original.purchaseCost)}
          </span>
        ),
        enableSorting: true,
        size: 80,
      },
      {
        id: "assetType",
        accessorFn: (row) => row.assetType,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ASSET TYPE"
            column={column}
            className="my-1.5 text-[11px]! whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.assetType}
            widthClass="max-w-[90px]"
            className="text-gray-500 text-xs"
          />
        ),
        enableSorting: false,
        size: 100,
      },
      {
        id: "actions",
        header: () => (
          <span className="text-[11px] font-bold text-[#43474F] uppercase whitespace-nowrap">
            Actions
          </span>
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              onClick={() => {
                setSelectedAsset(row.original.originalData || row.original);
                setShowDetails(true);
              }}
              className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5"
              title="View asset"
            >
              <Eye size={16} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/assets/edit-asset/${row.original.id}`, {
                    state: { fromUnassigned: true },
                  })
                }
                className="text-gray-500 hover:text-blue-600 cursor-pointer p-0.5"
                title="Edit asset"
              >
                <SquarePen size={16} />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                className="text-red-300 hover:text-red-600 cursor-pointer p-0.5"
                title="Delete asset"
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 95,
      },
    ],
    [canEdit, canDelete, navigate, openDeleteConfirm, pagination.pageIndex, pagination.pageSize]
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    getRowId: (row) => String(row.id),
    state: { pagination, sorting, rowSelection },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const selectedAssetIds = useMemo(() => {
    return Object.keys(rowSelection).filter((id) => rowSelection[id]);
  }, [rowSelection]);

  const selectedAssetRows = useMemo(() => {
    const idSet = new Set(selectedAssetIds.map(String));
    return assets.filter((a) => idSet.has(String(a.id)));
  }, [assets, selectedAssetIds]);

  const handleAssignAssetClick = () => {
    navigate('/assets/assign-asset', {
      state: {
        preSelectedAssetIds: selectedAssetIds,
        preSelectedAssets: selectedAssetRows.map((a) => a.originalData || a),
      },
    });
  };

  if (!canView) {
    return <AccessDenied pageTitle="Unassigned Assets" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Unassigned Assets"
          actions={
            <div className="flex items-center gap-3 flex-wrap">
              <HeaderActionButton
                variant="outline"
                onClick={fetchAssets}
                icon={
                  <RefreshCw
                    size={14}
                    className={loading ? "animate-spin" : ""}
                  />
                }
                label="Refresh"
              />

              {/* Assign Asset Button: Enabled only when checkboxes are selected */}
              {canAdd && (
                <button
                  type="button"
                  onClick={handleAssignAssetClick}
                  disabled={selectedAssetIds.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063b6f] transition cursor-pointer border-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus size={14} />
                  Assign Asset {selectedAssetIds.length > 0 && `(${selectedAssetIds.length})`}
                </button>
              )}
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchAssets} />

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-60">
            <SearchBar
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              placeholder="Search by ID, item name, or category..."
            />
          </div>

          <div className="w-52 shrink-0">
            <SearchableSelect
              name="categoryFilter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={categoryOptions}
              placeholder="All Categories"
            />
          </div>

          <div className="relative min-w-37.5 shrink-0">
            <Filter
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-10 w-full pl-9 pr-6 rounded-xl border border-[#C3C6D1] bg-white text-xs text-[#101828] font-medium focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading unassigned assets…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredData.length}
              className="rounded-2xl w-full"
              tableLayout={{
                dense: true,
                width: "auto",
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                headerRow: "[&>th]:px-1.5",
                bodyRow: "[&>td]:px-1.5",
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl w-full shadow-none">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      {showDetails && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40 backdrop-blur-sm"
            onClick={() => setShowDetails(false)}
          />
          <div className="fixed right-0 top-0 h-screen w-100 bg-white z-50">
            <AssetPreviewDetail
              asset={selectedAsset}
              onClose={() => setShowDetails(false)}
            />
          </div>
        </>
      )}

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteSaving}
        title="Delete Asset"
      />
    </Container>
  );
};

export default UnassignedAssets;