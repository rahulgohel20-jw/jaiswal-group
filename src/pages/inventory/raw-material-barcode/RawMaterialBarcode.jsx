import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  Barcode,
  Loader2,
  AlertCircle,
  X,
  ListFilter,
  Printer,
} from "lucide-react";
import {
  getCoreRowModel,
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
import { PageErrorAlert } from "@/components/common/PageErrorAlert";
import { SearchBar } from "@/components/common/SearchBar";
import { MultiSelectFilter } from "@/components/common/MultiSelectFilter";
import SearchableSelect from "../../../utils/SearchableSelect";
import { BrandFilterSelect, toBrandFilterParam } from "@/components/common/BrandDropdown";
import { useOrgScope } from "@/hooks/useOrgScope";
import { notify } from "@/utils/toast";
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from "@/utils/rawMaterialPagination";
import {
  getAllSubOutletsByOrganization,
  getAllSubLocationsByOrganizationId,
  getAllRawMaterialCategory,
  getAllSubCategoryByCategoryId,
  getAllRawMaterialItems,
  listBatchesForBarcode,
  generateBarcodeForBatch,
} from "../../../services/apiServices";
import { useExportReport } from "@/hooks/useExportReport";

const extractArray = (res) => {
  if (!res) return [];
  const raw = res?.data?.data ?? res?.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.content)) return raw.content;
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const TruncatedCell = ({
  value,
  widthClass = "max-w-[160px]",
  className = "text-gray-700",
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value || "-"}
  </span>
);

/* -----------------------------------------------------------------------
 * Main RawMaterialBarcode Screen
 * -------------------------------------------------------------------- */
const RawMaterialBarcode = () => {
  const { canView } = usePagePermissions("Raw Material Barcode");
  const { exporting, exportReport } = useExportReport();
  const [sorting, setSorting] = useState([]);

  const {
    loading: orgScopeLoading,
    showUnitDropdown,
    effectiveOutletId,
    isOutletUser,
    units: scopeUnits,
    selfOrg,
  } = useOrgScope();

  // Filter States
  const [outletId, setOutletId] = useState("");
  const [subOutletId, setSubOutletId] = useState("");
  const [subLocationId, setSubLocationId] = useState("");
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [selectedSubCategoryIds, setSelectedSubCategoryIds] = useState([]);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState([]);
  const [brandFilter, setBrandFilter] = useState("");

  // Option states
  const [subOutlets, setSubOutlets] = useState([]);
  const [subLocations, setSubLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subCategories, setSubCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [loadingSubCategories, setLoadingSubCategories] = useState(false);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [materialPage, setMaterialPage] = useState(1);
  const [hasMoreMaterials, setHasMoreMaterials] = useState(false);
  const [loadingMoreMaterials, setLoadingMoreMaterials] = useState(false);
  const [materialSearch, setMaterialSearch] = useState("");
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const rawMaterialsMapRef = useRef(new Map());
  const loadingMoreMaterialsRef = useRef(false);
  const materialCategoryKeyRef = useRef("");
  const materialSearchRef = useRef("");
  const materialSearchTimerRef = useRef(null);

  // Table & Data States
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [rowSelection, setRowSelection] = useState({});
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [totalRecords, setTotalRecords] = useState(0);
  // Print Configuration Modal States
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printByQuantity, setPrintByQuantity] = useState(true);
  const [batchCopiesMap, setBatchCopiesMap] = useState({});

  // Outlet options formatted from useOrgScope
  const outletOptions = useMemo(() => {
    let list = Array.isArray(scopeUnits) ? scopeUnits : [];
    list = list.filter((u) => u?.id != null && String(u.id).toUpperCase() !== "ALL");

    if (list.length === 0 && selfOrg?.id) {
      list = [selfOrg];
    }

    return list.map((unit) => {
      const name =
        unit.companyNameEnglish ||
        unit.companyName ||
        unit.name ||
        `Outlet #${unit.id}`;
      const code = unit.companyCode || unit.code || "";
      return {
        value: String(unit.id),
        label: code ? `${name} (${code})` : name,
      };
    });
  }, [scopeUnits, selfOrg]);

  // Auto-select ONLY for strict outlet users; keep empty for company/admin/main users
  useEffect(() => {
    if (orgScopeLoading) return;

    if (isOutletUser && !showUnitDropdown && effectiveOutletId) {
      setOutletId(String(effectiveOutletId));
    } else {
      setOutletId("");
      setSubOutletId("");
      setSubLocationId("");
    }
  }, [orgScopeLoading, isOutletUser, showUnitDropdown, effectiveOutletId]);

  // Load Sub Outlets ONLY when outletId is selected
  useEffect(() => {
    if (!outletId || outletId === "0" || (showUnitDropdown && !outletId)) {
      setSubOutlets([]);
      setSubOutletId("");
      return;
    }

    let isMounted = true;
    const fetchSubOutlets = async () => {
      try {
        const res = await getAllSubOutletsByOrganization(outletId);
        if (!isMounted) return;
        setSubOutlets(extractArray(res));
      } catch (err) {
        console.error("Failed to load sub outlets:", err);
        if (isMounted) setSubOutlets([]);
      }
    };
    fetchSubOutlets();

    return () => {
      isMounted = false;
    };
  }, [outletId, showUnitDropdown]);

  // Load Sub Locations ONLY when outletId is selected
  useEffect(() => {
    if (!outletId || outletId === "0" || (showUnitDropdown && !outletId)) {
      setSubLocations([]);
      setSubLocationId("");
      return;
    }

    let isMounted = true;
    const fetchSubLocations = async () => {
      try {
        const res = await getAllSubLocationsByOrganizationId(outletId);
        if (!isMounted) return;

        let list = extractArray(res);
        if (subOutletId) {
          list = list.filter(
            (loc) =>
              String(loc.subOutletId || loc.subUnitId) === String(subOutletId)
          );
        }
        setSubLocations(list);
      } catch (err) {
        console.error("Failed to load sub locations:", err);
        if (isMounted) setSubLocations([]);
      }
    };
    fetchSubLocations();

    return () => {
      isMounted = false;
    };
  }, [outletId, subOutletId, showUnitDropdown]);

  // Load Active Raw Material Categories
  useEffect(() => {
    let cancelled = false;
    const fetchCategories = async () => {
      try {
        setLoadingCategories(true);
        const res = await getAllRawMaterialCategory();
        if (cancelled) return;
        const catData =
          res?.data?.data?.["Raw Material Category Details"] ||
          res?.data?.data ||
          extractArray(res);
        setCategories(catData.filter((c) => c.isActive === true));
      } catch (err) {
        console.error("Failed to load raw material categories:", err);
      } finally {
        if (!cancelled) setLoadingCategories(false);
      }
    };
    fetchCategories();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load Sub Categories when Categories change
  useEffect(() => {
    if (selectedCategoryIds.length === 0) {
      setSubCategories([]);
      setSelectedSubCategoryIds([]);
      setLoadingSubCategories(false);
      return;
    }

    let cancelled = false;
    const fetchSubCategories = async () => {
      try {
        setLoadingSubCategories(true);
        const responses = await Promise.all(
          selectedCategoryIds.map((catId) =>
            getAllSubCategoryByCategoryId(catId).catch((err) => {
              console.error(`Failed to fetch subcategories for category ${catId}:`, err);
              return null;
            })
          )
        );
        if (cancelled) return;

        const subMap = new Map();
        responses.forEach((res) => {
          if (!res) return;
          const subData = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
          subData
            .filter((i) => i.isActive === true)
            .forEach((sub) => {
              if (sub.id == null) return;
              const key = String(sub.id);
              if (!subMap.has(key)) subMap.set(key, sub);
            });
        });

        const mergedSubs = Array.from(subMap.values());
        const validSubIds = new Set(mergedSubs.map((s) => String(s.id)));
        setSubCategories(mergedSubs);
        setSelectedSubCategoryIds((prev) => {
          const next = prev.filter((id) => validSubIds.has(String(id)));
          return next.length === prev.length ? prev : next;
        });
      } catch (err) {
        console.error("Failed to load subcategories:", err);
        if (!cancelled) {
          setSubCategories([]);
          setSelectedSubCategoryIds([]);
        }
      } finally {
        if (!cancelled) setLoadingSubCategories(false);
      }
    };
    fetchSubCategories();

    return () => {
      cancelled = true;
    };
  }, [selectedCategoryIds]);

  // Load Raw Materials (filtered by Category when chosen, paginated & searchable)
  useEffect(() => {
    let cancelled = false;

    const categoryKey = selectedCategoryIds.map(String).join(",");
    const searchTerm = materialSearch.trim();
    const requestKey = `${categoryKey}::${searchTerm}`;
    materialCategoryKeyRef.current = requestKey;
    loadingMoreMaterialsRef.current = false;
    setMaterialPage(1);
    setHasMoreMaterials(false);
    setLoadingMoreMaterials(false);

    const fetchMaterials = async () => {
      try {
        setLoadingMaterials(true);
        const catParam = selectedCategoryIds.length > 0 ? selectedCategoryIds : 0;
        const res = await getAllRawMaterialItems(
          catParam,
          0,
          true,
          searchTerm,
          1,
          RAW_MATERIAL_PAGE_SIZE
        );
        const { items: list, hasMore } = extractRawMaterialPage(
          res,
          1,
          RAW_MATERIAL_PAGE_SIZE
        );
        if (cancelled || materialCategoryKeyRef.current !== requestKey) return;

        list.forEach((m) => {
          if (m?.id != null) {
            rawMaterialsMapRef.current.set(String(m.id), m);
          }
        });

        setRawMaterials(mergePaginatedItems([], list, 1));
        setMaterialPage(1);
        setHasMoreMaterials(hasMore);
      } catch (err) {
        console.error("Failed to load raw materials:", err);
        if (!cancelled) {
          setRawMaterials([]);
          setHasMoreMaterials(false);
        }
      } finally {
        if (!cancelled) setLoadingMaterials(false);
      }
    };
    fetchMaterials();

    return () => {
      cancelled = true;
    };
  }, [selectedCategoryIds, materialSearch]);

  useEffect(() => {
    return () => {
      if (materialSearchTimerRef.current) {
        clearTimeout(materialSearchTimerRef.current);
      }
    };
  }, []);

  const handleMaterialSearch = useCallback((term) => {
    const trimmed = (term ?? "").trim();
    if (materialSearchTimerRef.current) {
      clearTimeout(materialSearchTimerRef.current);
    }
    if (trimmed === materialSearchRef.current) return;
    materialSearchTimerRef.current = setTimeout(() => {
      materialSearchRef.current = trimmed;
      setMaterialSearch(trimmed);
    }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
  }, []);

  const handleLoadMoreMaterials = useCallback(async () => {
    if (!hasMoreMaterials || loadingMoreMaterialsRef.current || loadingMaterials) {
      return;
    }

    const requestKey = materialCategoryKeyRef.current;
    const activeSearch = materialSearchRef.current;
    const nextPage = materialPage + 1;
    loadingMoreMaterialsRef.current = true;
    setLoadingMoreMaterials(true);

    try {
      const catParam = selectedCategoryIds.length > 0 ? selectedCategoryIds : 0;
      const res = await getAllRawMaterialItems(
        catParam,
        0,
        true,
        activeSearch,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE
      );
      if (materialCategoryKeyRef.current !== requestKey) return;

      const { items: list, hasMore } = extractRawMaterialPage(
        res,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE
      );
      list.forEach((m) => {
        if (m?.id != null) {
          rawMaterialsMapRef.current.set(String(m.id), m);
        }
      });

      setRawMaterials((prev) => mergePaginatedItems(prev, list, nextPage));
      setMaterialPage(nextPage);
      setHasMoreMaterials(hasMore);
    } catch (err) {
      console.error("Failed to load more raw materials:", err);
    } finally {
      loadingMoreMaterialsRef.current = false;
      setLoadingMoreMaterials(false);
    }
  }, [hasMoreMaterials, loadingMaterials, materialPage, selectedCategoryIds]);

  const filteredRawMaterials = useMemo(() => {
    if (selectedSubCategoryIds.length === 0) return rawMaterials;
    const subIdSet = new Set(selectedSubCategoryIds.map(String));
    return rawMaterials.filter((m) =>
      subIdSet.has(
        String(
          m.subCategoryId ||
          m.rawMaterialSubCatId ||
          m.rawMaterialSubCat?.id ||
          m.subCategory?.id ||
          ""
        )
      )
    );
  }, [rawMaterials, selectedSubCategoryIds]);

  // Fetch Barcode Batches
  const fetchBatches = useCallback(
    async (pageIndex = pagination.pageIndex, pageSize = pagination.pageSize) => {
      if (!outletId) {
        notify.warning("Please select a Unit first");
        return;
      }
      if (selectedMaterialIds.length === 0) {
        notify.warning("Please select at least one Raw Material");
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const payload = {
          batchCode: "",
          batchId: 0,
          batchNumber: "",
          itemIds: selectedMaterialIds,
          organizationId: Number(outletId) || 0,
          search: search.trim(),
          subLocationId: Number(subLocationId) || 0,
          subOutletId: Number(subOutletId) || 0,
        };
        const brandParam = toBrandFilterParam(brandFilter);
        if (brandParam !== undefined) payload.brandId = brandParam;

        const pageParams = {
          pageNo: pageIndex,
          pageSize: pageSize,
        };

        const res = await listBatchesForBarcode(payload, pageParams);
        const data = res?.data?.data ?? [];
        setBatches(Array.isArray(data) ? data : []);
        setTotalRecords(res?.data?.totalElements ?? res?.data?.totalRecords ?? 0);
        setHasQueried(true);
      } catch (err) {
        console.error("Failed to load barcode batches:", err);
        setError("Failed to fetch stock batches for barcode generation.");
        setBatches([]);
        setTotalRecords(0);
      } finally {
        setLoading(false);
      }
    },
    [outletId, subOutletId, subLocationId, selectedMaterialIds, brandFilter, search, pagination.pageIndex, pagination.pageSize]
  );

  const handleListClick = () => {
    setPagination((p) => ({ ...p, pageIndex: 0 }));
    setRowSelection({});
    fetchBatches(0, pagination.pageSize);
  };

  const handlePaginationChange = (updater) => {
    setPagination((old) => {
      const next = typeof updater === "function" ? updater(old) : updater;
      if (hasQueried) {
        fetchBatches(next.pageIndex, next.pageSize);
      }
      return next;
    });
  };

  const handleOutletChange = (val) => {
    setOutletId(val);
    setSubOutletId("");
    setSubLocationId("");
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});
  };

  const handleSubOutletChange = (val) => {
    setSubOutletId(val);
    setSubLocationId("");
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});
  };

  const handleSubLocationChange = (val) => {
    setSubLocationId(val);
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});
  };

  const handleRawMaterialChange = (ids) => {
    setSelectedMaterialIds((ids || []).map(Number));
    setBrandFilter("");
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});
  };

  const handleCategoryChange = (newCatIds) => {
    setSelectedCategoryIds(newCatIds);
    setBrandFilter("");
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});

    if (newCatIds.length > 0) {
      const catIdSet = new Set(newCatIds.map(String));
      setSelectedMaterialIds((prev) =>
        prev.filter((matId) => {
          const item = rawMaterialsMapRef.current.get(String(matId));
          if (!item) return true;
          const catId = String(
            item.rawMaterialCatId ??
            item.rawMaterialCat?.id ??
            item.rawMaterialCategory?.id ??
            item.categoryId ??
            ""
          );
          return !catId || catIdSet.has(catId);
        })
      );
    }
  };

  const handleSubCategoryChange = (newSubIds) => {
    setSelectedSubCategoryIds(newSubIds);
    setBrandFilter("");
    setBatches([]);
    setTotalRecords(0);
    setHasQueried(false);
    setRowSelection({});

    if (newSubIds.length > 0) {
      const subIdSet = new Set(newSubIds.map(String));
      setSelectedMaterialIds((prev) =>
        prev.filter((matId) => {
          const item = rawMaterialsMapRef.current.get(String(matId));
          if (!item) return true;
          const subId = String(
            item.subCategoryId ||
            item.rawMaterialSubCatId ||
            item.rawMaterialSubCat?.id ||
            item.subCategory?.id ||
            ""
          );
          return !subId || subIdSet.has(subId);
        })
      );
    }
  };

  const selectedRowsList = useMemo(() => {
    return Object.keys(rowSelection)
      .filter((k) => rowSelection[k])
      .map((idx) => batches[Number(idx)])
      .filter(Boolean);
  }, [rowSelection, batches]);

  const handleOpenPrintModal = () => {
    if (selectedRowsList.length === 0) {
      notify.warning("Please select at least one batch to generate barcodes");
      return;
    }

    // Prepopulate copies with remaining/available quantity of each batch
    const initialCopies = {};
    selectedRowsList.forEach((row) => {
      const id = Number(row.batchId ?? row.id ?? row.stockBatchId);
      if (id) {
        const remainingQty = Number(row.remainingQuantity ?? row.availableQuantity ?? 1);
        // Use remaining quantity if > 0, otherwise default to 1
        initialCopies[id] = remainingQty > 0 ? String(Math.floor(remainingQty)) : "1";
      }
    });

    setBatchCopiesMap(initialCopies);
    setPrintByQuantity(true);
    setIsPrintModalOpen(true);
  };
  const handleConfirmGenerateBarcode = async () => {
    const batchIds = selectedRowsList
      .map((row) => Number(row.batchId ?? row.id ?? row.stockBatchId))
      .filter(Boolean);

    let selectedBatches = [];

    // When unchecked: Validate every row's copy count
    if (!printByQuantity) {
      for (const bId of batchIds) {
        const rawVal = String(batchCopiesMap[bId] ?? "").trim();

        if (rawVal === "") {
          notify.warning("Please enter copies for all batches");
          return;
        }

        const numVal = Number(rawVal);
        if (isNaN(numVal) || numVal <= 0) {
          notify.warning("Each batch copy must be greater than 0");
          return;
        }

        selectedBatches.push({
          batchId: bId,
          copies: Math.floor(numVal),
        });
      }
    }

    const itemIds = Array.from(
      new Set(
        selectedRowsList
          .map((row) => Number(row.rawMaterialId ?? row.itemId ?? row.itemMasterId))
          .filter(Boolean)
      )
    );

    const payload = {
      batchIds: batchIds,
      copiesPerBatch: 0,
      itemIds: itemIds.length > 0 ? itemIds : selectedMaterialIds,
      organizationId: Number(outletId) || 0,
      printByQuantity: printByQuantity,
      selectedBatches: printByQuantity ? [] : selectedBatches,
      subLocationId: Number(subLocationId) || 0,
      subOutletId: Number(subOutletId) || 0,
    };

    try {
      await exportReport(payload, {
        apiCaller: generateBarcodeForBatch,
        fileName: `barcode_batch_${Date.now()}.pdf`,
        openInNewTab: true,
        errorMessage: "Failed to generate barcode.",
      });
      setIsPrintModalOpen(false);
    } catch (err) {
      console.error("Barcode export error:", err);
    }
  };

  const columns = useMemo(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <div className="flex items-center justify-center px-1">
            <input
              type="checkbox"
              checked={table.getIsAllPageRowsSelected()}
              ref={(el) => {
                if (el) el.indeterminate = table.getIsSomePageRowsSelected();
              }}
              onChange={table.getToggleAllPageRowsSelectedHandler()}
              className="accent-[#00376C] rounded cursor-pointer h-4 w-4"
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center px-1">
            <input
              type="checkbox"
              checked={row.getIsSelected()}
              disabled={!row.getCanSelect()}
              onChange={row.getToggleSelectedHandler()}
              className="accent-[#00376C] rounded cursor-pointer h-4 w-4"
            />
          </div>
        ),
        enableSorting: false,
        size: 40,
      },
      {
        id: "rawMaterialName",
        accessorFn: (row) =>
          row.rawMaterialNameEnglish || row.rawMaterialName || row.itemName || "",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="RAW MATERIAL NAME"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={
              row.original.rawMaterialNameEnglish ||
              row.original.rawMaterialName ||
              row.original.itemName
            }
            widthClass="max-w-[180px]"
            className="font-semibold text-[#084E92] text-xs"
          />
        ),
        size: 150,
        enableSorting: true,
      },
      {
        id: "batchCode",
        accessorFn: (row) => row.batchNumber || "",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="BATCH NUMBER"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-700 whitespace-nowrap">
            {row.original.batchNumber || "-"}
          </span>
        ),
        enableSorting: false,
        size: 180,
      },
      {
        id: "locationDetails",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="UNIT/LOCATION"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => {
          const unit = row.original.organizationName || row.original.locationName || "-";
          const subUnit = row.original.subOutletName || row.original.subUnitName;
          const subLocation = row.original.subLocationName;

          // Filter out empty/null values so no "-" or empty bullets appear
          const subDetails = [subUnit, subLocation].filter(Boolean).join(" • ");

          return (
            <div className="flex flex-col text-xs leading-relaxed max-w-55">
              <span className="font-medium text-gray-800 truncate" title={`Unit: ${unit}`}>
                {unit}
              </span>
              {subDetails ? (
                <span className="text-gray-500 text-[11px] truncate" title={subDetails}>
                  {subDetails}
                </span>
              ) : null}
            </div>
          );
        },
        enableSorting: false,
        size: 200,
      },
      {
        id: "quantity",
        accessorFn: (row) => row.remainingQuantity ?? row.availableQuantity ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="QTY"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-800">
            {row.original.remainingQuantity ?? row.original.availableQuantity ?? "0"}
          </span>
        ),
        enableSorting: true,
        sortingFn: "basic",
        size: 80,
      },
      {
        id: "expiryDate",
        accessorFn: (row) => row.expiryDate || row.expDate || "",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="EXPIRY DATE"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 whitespace-nowrap">
            {row.original.expiryDate || row.original.expDate || "-"}
          </span>
        ),
        enableSorting: true,
        sortingFn: (rowA, rowB, columnId) => {
          const parseDateToTime = (dateStr) => {
            if (!dateStr || dateStr === "-") return 0;

            // If it comes as DD/MM/YYYY or DD-MM-YYYY
            if (typeof dateStr === "string" && dateStr.includes("/")) {
              const parts = dateStr.split("/");
              if (parts.length === 3) {
                const [day, month, year] = parts.map(Number);
                return new Date(year, month - 1, day).getTime();
              }
            }

            // If it comes as YYYY-MM-DD or standard ISO
            const timestamp = new Date(dateStr).getTime();
            return isNaN(timestamp) ? 0 : timestamp;
          };

          const timeA = parseDateToTime(rowA.getValue(columnId));
          const timeB = parseDateToTime(rowB.getValue(columnId));

          // Handle empty/missing dates by pushing them to the end
          if (!timeA) return 1;
          if (!timeB) return -1;

          // Ascending: earliest/oldest first -> latest last
          return timeA - timeB;
        },
        size: 100,
      },
    ],
    []
  );

  const table = useReactTable({
    data: batches,
    columns,
    state: {
      pagination,
      rowSelection,
      sorting,
    },
    enableRowSelection: true,
    manualPagination: true,
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    pageCount: Math.ceil(totalRecords / pagination.pageSize),
    onRowSelectionChange: setRowSelection,
    onPaginationChange: handlePaginationChange,
    getCoreRowModel: getCoreRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Raw Material Barcode" />;
  }

  const isListButtonDisabled = !outletId || selectedMaterialIds.length === 0 || loading;

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-4">
        {/* Page Header */}
        <PageHeader
          title="Raw Material Barcode"
          description=''
          actions={
            <HeaderActionButton
              onClick={handleOpenPrintModal}
              disabled={selectedRowsList.length === 0 || exporting}
              icon={exporting ? Loader2 : Barcode}
              iconClassName={exporting ? "animate-spin" : ""}
              label={
                exporting
                  ? "Generating..."
                  : selectedRowsList.length > 0
                    ? `Generate Barcode (${selectedRowsList.length})`
                    : "Generate Barcode"
              }
              className="h-10 px-4 text-sm"
            />
          }
        />

        <PageErrorAlert error={error} onRetry={() => fetchBatches(pagination.pageIndex, pagination.pageSize)} />

        {/* Filter Controls */}
        <div className="space-y-3">
          {/* Row 1: Unit, Sub Unit, Sub Location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {/* 1. Unit (Required) */}
            <div className="lg:col-span-4">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Unit <span className="text-red-500">*</span>
              </label>
              <SearchableSelect
                name="outletId"
                value={outletId}
                disabled={!showUnitDropdown || orgScopeLoading}
                onChange={(e) => handleOutletChange(e.target.value)}
                options={outletOptions}
                placeholder="Select Unit *"
              />
            </div>

            {/* 2. Sub Unit */}
            <div className="lg:col-span-4">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Sub Unit
              </label>
              <SearchableSelect
                name="subOutletId"
                value={subOutletId}
                disabled={!outletId}
                onChange={(e) => handleSubOutletChange(e.target.value)}
                options={subOutlets.map((so) => ({
                  value: String(so.id),
                  label: so.subOutletName || so.name || `Sub Unit #${so.id}`,
                }))}
                placeholder="All Sub Units"
              />
            </div>

            {/* 3. Sub Location */}
            <div className="lg:col-span-4">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Sub Location
              </label>
              <SearchableSelect
                name="subLocationId"
                value={subLocationId}
                disabled={!outletId}
                onChange={(e) => handleSubLocationChange(e.target.value)}
                options={subLocations.map((sl) => ({
                  value: String(sl.id),
                  label: sl.locationName || sl.name || `Sub Location #${sl.id}`,
                }))}
                placeholder="All Sub Locations"
              />
            </div>
          </div>

          {/* Row 2: Category, Sub Category, Raw Material, Brand, List */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {/* Category Filter */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Category Filter
              </label>
              <MultiSelectFilter
                options={categories}
                selected={selectedCategoryIds}
                loading={loadingCategories}
                placeholder="All Categories"
                loadingPlaceholder="Loading categories..."
                allLabel="All Categories"
                allSelectedLabel={`All Categories (${categories.length})`}
                emptyText="No categories found."
                fallbackLabelPrefix="Category"
                onChange={handleCategoryChange}
              />
            </div>

            {/* Sub Category Filter */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Sub Category Filter
              </label>
              <MultiSelectFilter
                options={subCategories}
                selected={selectedSubCategoryIds}
                disabled={selectedCategoryIds.length === 0}
                loading={loadingSubCategories}
                placeholder={
                  selectedCategoryIds.length === 0
                    ? "Select Category first"
                    : "All Sub Categories"
                }
                loadingPlaceholder="Loading subcategories..."
                allLabel="All Sub Categories"
                allSelectedLabel={`All Sub Categories (${subCategories.length})`}
                emptyText="No subcategories found."
                fallbackLabelPrefix="Sub Category"
                onChange={handleSubCategoryChange}
              />
            </div>

            {/* Raw Material (Multi-select, Required) */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Raw Material <span className="text-red-500">*</span>
              </label>
              <MultiSelectFilter
                options={filteredRawMaterials}
                selected={selectedMaterialIds.map(String)}
                loading={loadingMaterials}
                hasMore={hasMoreMaterials}
                loadingMore={loadingMoreMaterials}
                onLoadMore={handleLoadMoreMaterials}
                onSearch={handleMaterialSearch}
                hasError={Boolean(outletId && selectedMaterialIds.length === 0)}
                placeholder="Select Raw Materials *"
                loadingPlaceholder="Loading materials..."
                allLabel="All Materials"
                allSelectedLabel={`All Materials (${filteredRawMaterials.length})`}
                emptyText={
                  selectedSubCategoryIds.length > 0
                    ? "No materials found for selected subcategories."
                    : "No raw materials found."
                }
                resolveFallbackName={(id) =>
                  rawMaterialsMapRef.current.get(String(id))?.nameEnglish || ""
                }
                fallbackLabelPrefix="Material"
                onChange={handleRawMaterialChange}
              />
            </div>

            {/* Brand filter */}
            <div className="lg:col-span-2">
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Brand
              </label>
              <BrandFilterSelect
                rawMaterialIds={selectedMaterialIds}
                outletId={outletId || undefined}
                subOutletId={subOutletId || undefined}
                value={brandFilter}
                onChange={(val) => {
                  setBrandFilter(val);
                  setBatches([]);
                  setTotalRecords(0);
                  setHasQueried(false);
                  setRowSelection({});
                }}
              />
            </div>

            {/* List Button */}
            <div className="lg:col-span-1">
              <button
                type="button"
                onClick={handleListClick}
                disabled={isListButtonDisabled}
                className={`h-10 w-full inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold rounded-xl transition cursor-pointer ${
                  isListButtonDisabled
                  ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                  : "bg-[#084E92] text-white hover:bg-[#00376C] shadow-xs"
                  }`}
                title={
                  !outletId
                    ? "Select a Unit"
                    : selectedMaterialIds.length === 0
                      ? "Select Raw Material"
                      : "Click to list stock batches"
                }
              >
                {loading ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <ListFilter size={15} />
                )}
                <span>List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Second Row: Search */}
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-55">
            <SearchBar
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              placeholder="Search batches by batch code or number..."
            />
          </div>
        </div>

        {/* Table Card */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={18} className="animate-spin text-[#084E92]" />
              Loading stock batches…
            </div>
          ) : !hasQueried ? (
            <div className="h-40 flex flex-col justify-center items-center p-4 text-center">
              <AlertCircle size={28} className="text-[#084E92] mb-2" />
              <h4 className="font-semibold text-sm text-[#00376C]">
                Ready to Fetch Batches
              </h4>
              <p className="text-xs text-gray-500 max-w-sm mt-0.5">
                Select a Unit and Raw Material(s), then click the <strong>List</strong> button to load stock batches.
              </p>
            </div>
          ) : batches.length === 0 ? (
            <div className="h-40 flex flex-col justify-center items-center p-4 text-center">
              <h4 className="font-semibold text-sm text-[#00376C]">
                No batches found
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                No active stock batches matched your current filters.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalRecords}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: "fixed",
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl">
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

      {/* Barcode Print Configuration Modal */}
      {isPrintModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={() => !exporting && setIsPrintModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-50 text-[#084E92]">
                  <Printer size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    Barcode Print Options
                  </h3>
                  <p className="text-xs text-gray-500">
                    Selected Batches: {selectedRowsList.length}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={() => setIsPrintModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 rounded-lg p-1 transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <label className="flex items-start gap-3 p-3 bg-gray-50 hover:bg-gray-100/80 rounded-xl cursor-pointer border border-gray-200/60 transition">
                <input
                  type="checkbox"
                  checked={printByQuantity}
                  onChange={(e) => setPrintByQuantity(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#084E92] cursor-pointer"
                />
                <div className="flex-1 text-xs">
                  <span className="font-semibold text-gray-800 block">
                    Print same as item quantity
                  </span>
                  <span className="text-gray-500 block mt-0.5">
                    Generate barcode labels equal to each batch's remaining stock quantity.
                  </span>
                </div>
              </label>

              {/* Individual Batch Copies Table */}
              {!printByQuantity && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gray-700 block">
                      Individual Batch Copies <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[11px] text-gray-400">
                      Set copies per selected batch
                    </span>
                  </div>

                  <div className="border border-[#E2E8F0] rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#EFF4FF] text-[#00376C] font-semibold uppercase text-[11px]">
                        <tr>
                          <th className="px-3 py-2.5">Raw Material</th>
                          <th className="px-3 py-2.5">Batch Number</th>
                          <th className="px-3 py-2.5 w-28 text-right">Copies *</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {selectedRowsList.map((row) => {
                          const bId = Number(row.batchId ?? row.id ?? row.stockBatchId);
                          const val = batchCopiesMap[bId] ?? "";
                          const isInvalid = val !== "" && Number(val) <= 0;

                          return (
                            <tr key={bId} className="hover:bg-slate-50/70 transition">
                              <td className="px-3 py-2 text-gray-800 font-medium max-w-37.5 truncate" title={row.rawMaterialNameEnglish || row.rawMaterialName || row.itemName}>
                                {row.rawMaterialNameEnglish || row.rawMaterialName || row.itemName || "-"}
                              </td>
                              <td className="px-3 py-2 text-gray-600 font-medium whitespace-nowrap truncate max-w-60" title={row.batchNumber || ''}>
                                {row.batchNumber || row.batchCode || "-"}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={val}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onKeyDown={(e) => {
                                    // Prevent typing '-', '+', 'e', 'E', and '.'
                                    if (["-", "+", "e", "E", "."].includes(e.key)) {
                                      e.preventDefault();
                                    }
                                  }}
                                  onChange={(e) => {
                                    let inputVal = e.target.value.replace(/[^0-9]/g, ""); // Strip any non-numeric characters

                                    // Remove leading zeros (e.g., "05" -> "5")
                                    if (/^0\d+/.test(inputVal)) {
                                      inputVal = inputVal.replace(/^0+/, "");
                                    }

                                    setBatchCopiesMap((prev) => ({
                                      ...prev,
                                      [bId]: inputVal,
                                    }));
                                  }}
                                  placeholder="Qty"
                                  className={`w-20 h-8 px-2 text-right border rounded-lg text-xs outline-none transition ${isInvalid
                                    ? "border-red-500 focus:border-red-500 focus:ring-1 focus:ring-red-500/20"
                                    : "border-[#C3C6D1] focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                                    }`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200/60 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleConfirmGenerateBarcode}
                className="px-4 py-2 text-xs font-semibold bg-[#084E92] text-white hover:bg-[#00376C] rounded-xl shadow-xs transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {exporting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Generating PDF...
                  </>
                ) : (
                  <>
                    <Barcode size={14} />
                    Generate Barcode
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
};

export default RawMaterialBarcode;