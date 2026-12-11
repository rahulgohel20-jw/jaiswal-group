import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Container } from "@/components/common/container";
import { SearchBar } from "@/components/common/SearchBar";
import {
  Download,
  Eye,
  SquarePen,
  Trash2,
} from "lucide-react";

import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel
} from "@tanstack/react-table";

import { Card, CardFooter, CardTable } from "@/components/ui/card";
import { DataGrid } from "@/components/ui/data-grid";
import { DataGridColumnHeader } from "@/components/ui/data-grid-column-header";
import { DataGridPagination } from "@/components/ui/data-grid-pagination";
import { DataGridTable } from "@/components/ui/data-grid-table";
import {
  ScrollArea,
  ScrollBar,
} from "@/components/ui/scroll-area";

import {
  getAllCities,
  getAllStates,
  deleteCityById,
} from "../../../services/apiServices";

import { usePagePermissions } from "@/utils/permissions";
import { AccessDenied } from "@/components/common/AccessDenied";
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { PageHeader } from '@/components/common/PageHeader';
import DeleteConfirmModal from "@/utils/DeleteConfirmModal";
import AddCityModel from "./AddCityModel";
import { useNavigate } from "react-router";
import MasterExportModal from "../../../utils/MasterExportModal";
import SearchableSelect from "../../../utils/SearchableSelect";


const CityMaster = () => {
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('City');

  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [cities, setCities] = useState([]);
  const [states, setStates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [rowSelection, setRowSelection] = useState({});

  // ---------------- MODAL ----------------
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editData, setEditData] = useState(null);
  const [isViewOnly, setIsViewOnly] = useState(false);

  // ---------------- DELETE ----------------
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [sorting, setSorting] = useState([]);
  const [showExportModal, setShowExportModal] = useState(false);

  // ---------------- FETCH CITIES ----------------
  const fetchCities = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await getAllCities();
      const payload = res.data;

      if (payload?.success) {
        const mapped = (payload.data['city Details'] || []).map((item) => ({
          id: item.id,
          name: item.name,
          state: item.state?.name ?? "",
          stateId: item.state?.id ?? "",
          createdAt: item.createdAt,
        }));
        setCities(mapped);
      } else {
        setError("Failed to load cities.");
      }
    } catch (err) {
      console.error("Failed to fetch cities:", err);
      setError("Something went wrong while fetching cities.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCities();
  }, [fetchCities]);

  useEffect(() => {
    const fetchStates = async () => {
      try {
        const res = await getAllStates();
        const payload = res.data;
        if (payload?.success) {
          setStates(
            (payload.data || []).map((item) => ({
              id: item.id,
              name: item.name,
            }))
          );
        }
      } catch (err) {
        console.error("Failed to fetch states:", err);
      }
    };
    fetchStates();
  }, []);

  // ---------------- MODAL CONTROLS ----------------
  const openAddModal = () => {
    setIsViewOnly(false);
    setEditData(null);
    setIsModalOpen(true);
  };

  const openViewModal = (row) => {
    setIsViewOnly(true);
    setEditData(row);
    setIsModalOpen(true);
  };

  const openEditModal = (row) => {
    setIsViewOnly(false);
    setEditData(row);
    setIsModalOpen(true);
  };

  // ---------------- CLOSE MODAL ----------------
  const closeModal = () => {
    setIsModalOpen(false);
    setEditData(null);
    setIsViewOnly(false);
  };

  // ---------------- DELETE ----------------
  const openDeleteConfirm = (row) => {
    setDeleteTarget({
      id: row.id,
      itemLabel: row.name,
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
      await deleteCityById(deleteTarget.id);

      closeDeleteConfirm();
      fetchCities();
    } catch (err) {
      console.error("Failed to delete city:", err);
    } finally {
      setDeleteSaving(false);
    }
  };

  const stateOptions = useMemo(() => {
    const byId = new Map();
    states.forEach((s) => {
      if (s?.id != null && s?.name) {
        byId.set(String(s.id), { value: String(s.id), label: s.name });
      }
    });
    cities.forEach((c) => {
      if (c.stateId && c.state && !byId.has(String(c.stateId))) {
        byId.set(String(c.stateId), { value: String(c.stateId), label: c.state });
      }
    });
    return Array.from(byId.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
  }, [states, cities]);

  // ---------------- SEARCH & FILTER ----------------
  const filteredCities = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return cities.filter((city) => {
      const matchesState =
        !stateFilter || String(city.stateId) === String(stateFilter);

      if (!matchesState) return false;
      if (!searchTerm) return true;

      return (
        city.name?.toLowerCase().includes(searchTerm) ||
        city.state?.toLowerCase().includes(searchTerm)
      );
    });
  }, [cities, search, stateFilter]);

// Truncates long text, reveals full value on hover
const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-gray-800 font-medium',
}) => (
  <span title={value} className={`block truncate text-xs ${className} ${widthClass}`}>
    {value || '—'}
  </span>
);

  // ---------------- COLUMNS ----------------
  const columns = useMemo(
    () => [
      // S.NO
      {
        id: "sno",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="text-[#43474F] font-semibold py-4 uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(row.index + 1).padStart(2, "0")}
          </span>
        ),
        enableSorting: false,
        size: 70,
      },

      // NAME
      {
        id: "name",
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Name"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.name}
            className="text-gray-800 font-medium text-xs capitalize"
          />
        ),
        size: 200,
        enableSorting: true,
      },

      // STATE NAME
      {
        id: "state",
        accessorFn: (row) => row.state,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="State Name"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.state}
            className="text-gray-800 font-medium text-xs capitalize"
          />
        ),
        size: 200,
        enableSorting: true,
      },

      // ACTIONS
      {
        id: "actions",
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Actions"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-sm"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <button
              onClick={() => openViewModal(row.original)}
              title="View Details"
            >
              <Eye
                size={18}
                className="text-gray-500 hover:text-green-600 cursor-pointer"
              />
            </button>

            {canEdit && (
              <button
                onClick={() => openEditModal(row.original)}
                title="Edit"
              >
                <SquarePen
                  size={18}
                  className="text-blue-400 hover:text-blue-800 cursor-pointer"
                />
              </button>
            )}

            {canDelete && (
              <button
                onClick={() => openDeleteConfirm(row.original)}
                title="Delete"
              >
                <Trash2
                  size={18}
                  className="text-red-300 hover:text-red-700 cursor-pointer"
                />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
      },
    ],
    [canEdit, canDelete]
  );

  // ---------------- TABLE ----------------
  const table = useReactTable({
    data: filteredCities,
    columns,
    state: {
      pagination,
      rowSelection,
      sorting
    },
    onPaginationChange: setPagination,
    onRowSelectionChange: setRowSelection,
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="City" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-3.5">
        <PageHeader
          title="City Master"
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
                  Add City
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchCities} />

        {/* SEARCH & STATE FILTER */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              placeholder="Search City..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPagination((prev) => ({
                  ...prev,
                  pageIndex: 0,
                }));
              }}
            />
          </div>
          <div className="w-56 shrink-0">
            <SearchableSelect
              name="stateFilter"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPagination((prev) => ({
                  ...prev,
                  pageIndex: 0,
                }));
              }}
              options={stateOptions}
              placeholder="All States"
              className="h-10 rounded-xl border-[#C3C6D1]"
            />
          </div>
        </div>

        {/* TABLE */}
        <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden">

          {loading && (
            <p className="p-4 text-sm text-gray-500">
              Loading cities...
            </p>
          )}

          <DataGrid
            table={table}
            recordCount={filteredCities.length}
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

        <AddCityModel
          open={isModalOpen}
          editData={editData}
          onClose={closeModal}
          onSuccess={fetchCities}
          isViewOnly={isViewOnly}
        />

        {/* DELETE */}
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
          tableName="cities"
          title="Export City Report"
        />
      </div>
    </Container>
  );
};

export default CityMaster;