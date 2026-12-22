import { useCallback, useEffect, useMemo, useState } from 'react';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import StatusConfirmModal from '@/utils/StatusConfirmModal';
import { notify } from '@/utils/toast';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Plus,
  SquarePen,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  deleteTermsCondition,
  getAllTermsConditions,
  updateTermsConditionStatus,
} from '@/services/apiServices';
import { useModuleState } from '@/hooks/useModuleState';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import TermsConditionModal from './TermsConditionModal';
import {
  extractDisplayPoints,
  extractTermsList,
  fetchMasterModuleOptions,
} from './termsConditionUtils';

const StatCard = ({ label, value, icon, tone, textColor = 'text-gray-900' }) => (
  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
    <div
      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tone}`}
    >
      {icon}
    </div>
    <div className="flex flex-col items-end text-right">
      <span className="text-xs font-semibold text-[#00376C]">{label}</span>
      <span className={`text-sm sm:text-base font-bold mt-0.5 ${textColor}`}>
        {value}
      </span>
    </div>
  </div>
);

const INITIAL_FILTERS = {
  search: '',
  module: 'All Modules',
  status: 'All Status',
  page: 0,
  pageSize: 10,
};

const CHILD_ROUTES = [];
const MAX_VISIBLE_POINTS = 4;

const TermsConditionsListing = () => {
  const [filters, setFilters] = useModuleState(
    'TERMS_CONDITIONS_MASTER',
    INITIAL_FILTERS,
    CHILD_ROUTES
  );

  const {
    search,
    module: moduleFilter,
    status: statusFilter,
    page: pageIndex,
    pageSize,
  } = filters;

  const { canAdd, canEdit, canDelete, canView } = usePagePermissions([
    'Terms & Conditions Master',
    'Terms & Conditions',
    'Terms And Conditions',
    'Terms Condition Master',
    'User Terms & Conditions',
  ]);

  const [rowSelection, setRowSelection] = useState({});
  const [sorting, setSorting] = useState([]);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [moduleOptions, setModuleOptions] = useState([]);
  const [error, setError] = useState(null);
  const [expandedRows, setExpandedRows] = useState({});

  // Modal state for Add/Edit
  const [showModal, setShowModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);

  // Debounced search
  const [searchInput, setSearchInput] = useState(search);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchInput !== search) {
        setFilters((prev) => ({
          ...prev,
          search: searchInput,
          page: 0,
        }));
      }
    }, 350);
    return () => clearTimeout(handler);
  }, [searchInput, search, setFilters]);

  // Confirmation Modals
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  const pagination = useMemo(
    () => ({ pageIndex, pageSize }),
    [pageIndex, pageSize]
  );

  const handlePaginationChange = useCallback(
    (updater) => {
      setFilters((prev) => {
        const current = { pageIndex: prev.page, pageSize: prev.pageSize };
        const next = typeof updater === 'function' ? updater(current) : updater;
        return {
          ...prev,
          page: next.pageIndex,
          pageSize: next.pageSize,
        };
      });
    },
    [setFilters]
  );

  const fetchTermsRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [termsRes, mods] = await Promise.all([
        getAllTermsConditions(),
        fetchMasterModuleOptions(),
      ]);

      const rawList = extractTermsList(termsRes);
      const mapped = rawList.map((item) => {
        const modName =
          item.nameEnglish || item.name || item.moduleName || 'General';
        const points = extractDisplayPoints(item);
        return {
          id: item.id,
          moduleName: modName,
          points,
          pointsText: points.map((p) => p.text).join(' '),
          status: item.isActive !== false ? 'Active' : 'Inactive',
          raw: item,
        };
      });

      const mergedModMap = new Map(
        mods.map((m) => [m.value.toLowerCase(), m.label])
      );
      mapped.forEach((r) => {
        if (r.moduleName && !mergedModMap.has(r.moduleName.toLowerCase())) {
          mergedModMap.set(r.moduleName.toLowerCase(), r.moduleName);
        }
      });

      setModuleOptions(
        Array.from(mergedModMap.values())
          .sort((a, b) => a.localeCompare(b))
          .map((label) => ({ value: label, label }))
      );
      setRecords(mapped);
    } catch (err) {
      console.error('Failed to load terms & conditions:', err);
      setRecords([]);
      setError('Failed to load terms & conditions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTermsRecords();
  }, [fetchTermsRecords]);

  // Filtered records across search, module, status
  const filteredRecords = useMemo(() => {
    let list = records;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (r) =>
          r.moduleName.toLowerCase().includes(q) ||
          r.pointsText.toLowerCase().includes(q)
      );
    }

    if (moduleFilter && moduleFilter !== 'All Modules') {
      list = list.filter(
        (r) => r.moduleName.toLowerCase() === moduleFilter.toLowerCase()
      );
    }

    if (statusFilter !== 'All Status') {
      list = list.filter((r) => r.status === statusFilter);
    }

    return list;
  }, [records, search, moduleFilter, statusFilter]);

  const totalCount = filteredRecords.length;
  const activeCount = useMemo(
    () => filteredRecords.filter((r) => r.status === 'Active').length,
    [filteredRecords]
  );
  const inactiveCount = useMemo(
    () => filteredRecords.filter((r) => r.status === 'Inactive').length,
    [filteredRecords]
  );

  const displayedItems = useMemo(() => {
    const start = pageIndex * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, pageIndex, pageSize]);

  const toggleRowExpand = useCallback((id) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  // Status toggle handlers
  const openStatusConfirm = useCallback((item) => {
    setStatusTarget({
      id: item.id,
      itemLabel: item.moduleName,
      nextStatus: item.status !== 'Active',
      nextStatusLabel: item.status === 'Active' ? 'Inactive' : 'Active',
    });
    setShowStatusConfirm(true);
  }, []);

  const closeStatusConfirm = () => {
    if (statusSaving) return;
    setShowStatusConfirm(false);
    setStatusTarget(null);
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusSaving(true);
    try {
      await updateTermsConditionStatus(
        statusTarget.id,
        statusTarget.nextStatus
      );
      notify.success(
        `Terms & Conditions set to ${statusTarget.nextStatusLabel.toLowerCase()} successfully`
      );
      closeStatusConfirm();
      fetchTermsRecords();
    } catch (err) {
      console.error('Failed to update status:', err);
      notify.error(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          'Failed to update status'
      );
    } finally {
      setStatusSaving(false);
    }
  };

  // Delete handlers
  const openDeleteConfirm = useCallback((item) => {
    setDeleteTarget({ id: item.id, itemLabel: item.moduleName });
    setShowDeleteConfirm(true);
  }, []);

  const closeDeleteConfirm = () => {
    if (deleteSaving) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSaving(true);
    try {
      await deleteTermsCondition(deleteTarget.id);
      notify.success('Term & Condition deleted successfully');
      closeDeleteConfirm();
      fetchTermsRecords();
    } catch (err) {
      console.error('Failed to delete term & condition:', err);
      notify.error(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          'Failed to delete term & condition'
      );
    } finally {
      setDeleteSaving(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="SR NO"
            column={column}
            className="py-4 text-xs uppercase text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="block px-2 text-xs font-semibold text-gray-500 py-2">
            {String(pageIndex * pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 65,
      },
      {
        id: 'moduleName',
        accessorFn: (row) => row.moduleName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Module"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <div className="flex flex-col gap-1 px-2 py-1">
            <span className="inline-flex items-center w-fit px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-100 text-xs font-bold text-[#084E92]">
              {row.original.moduleName}
            </span>
            <span className="text-[11px] text-gray-400 font-medium pl-0.5">
              {row.original.points.length}{' '}
              {row.original.points.length === 1 ? 'Point' : 'Points'}
            </span>
          </div>
        ),
        size: 165,
      },
      {
        id: 'points',
        accessorFn: (row) => row.pointsText,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Terms & Conditions"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const pts = row.original.points || [];
          const isExpanded = Boolean(expandedRows[row.original.id]);
          const hasMore = pts.length > MAX_VISIBLE_POINTS;
          const visiblePts =
            hasMore && !isExpanded ? pts.slice(0, MAX_VISIBLE_POINTS) : pts;

          if (pts.length === 0) {
            return (
              <span className="px-2 text-xs text-gray-400 italic">
                No points added
              </span>
            );
          }

          return (
            <div className="px-2 py-1.5 space-y-1.5 max-w-2xl">
              {visiblePts.map((pt, idx) => (
                <div
                  key={pt.key || idx}
                  className="flex items-start gap-2 text-xs text-gray-700 leading-relaxed"
                >
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-md bg-slate-100 text-[#084E92] font-bold text-[10px] shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="text-gray-700 wrap-break-word">{pt.text}</span>
                </div>
              ))}

              {hasMore && (
                <button
                  type="button"
                  onClick={() => toggleRowExpand(row.original.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#084E92] hover:underline pt-0.5 cursor-pointer"
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp size={13} />
                      Show less
                    </>
                  ) : (
                    <>
                      <ChevronDown size={13} />
                      Show {pts.length - MAX_VISIBLE_POINTS} more{' '}
                      {pts.length - MAX_VISIBLE_POINTS === 1 ? 'point' : 'points'}
                    </>
                  )}
                </button>
              )}
            </div>
          );
        },
        size: 380,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <div className="px-2">
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={row.original.status === 'Active'}
                disabled={!canEdit}
                onChange={() => openStatusConfirm(row.original)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 rounded-full peer peer-checked:bg-[#084E92] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:bg-white after:rounded-full after:transition-all peer-checked:after:translate-x-full peer-disabled:opacity-60 peer-disabled:cursor-not-allowed" />
            </label>
          </div>
        ),
        enableSorting: false,
        size: 95,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Actions"
            column={column}
            className="py-4 uppercase text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 px-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(row.original.raw);
                  setShowModal(true);
                }}
                className="text-gray-500 hover:text-blue-800 cursor-pointer transition p-1 rounded-md hover:bg-gray-100"
                title="Edit Term & Condition"
              >
                <SquarePen size={18} />
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                className="text-red-400 hover:text-red-700 cursor-pointer transition p-1 rounded-md hover:bg-red-50"
                title="Delete Term & Condition"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 95,
      },
    ],
    [
      pageIndex,
      pageSize,
      canEdit,
      canDelete,
      expandedRows,
      toggleRowExpand,
      openStatusConfirm,
      openDeleteConfirm,
    ]
  );

  const table = useReactTable({
    data: displayedItems,
    columns,
    state: { pagination, rowSelection, sorting },
    onPaginationChange: handlePaginationChange,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    enableRowSelection: false,
    manualPagination: true,
    rowCount: totalCount,
    pageCount: Math.ceil(totalCount / pageSize) || 1,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (canView === false) {
    return <AccessDenied pageTitle="Terms & Conditions Master" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4 w-full min-w-0">
        <PageHeader
          title="Terms & Conditions Master"
          description=""
          actions={
            <div className="flex items-center gap-3">
              {canAdd && (
                <HeaderActionButton
                  icon={<Plus size={16} />}
                  label="Add Term & Condition"
                  onClick={() => {
                    setSelectedRecord(null);
                    setShowModal(true);
                  }}
                  className="bg-[#084E92] hover:bg-[#00376C] text-white"
                />
              )}
            </div>
          }
        />

        {/* Stats Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <StatCard
            label="Total Records"
            value={totalCount}
            icon={<FileText size={18} className="text-[#084E92]" />}
            tone="bg-blue-50"
          />
          <StatCard
            label="Active"
            value={activeCount}
            icon={<CheckCircle2 size={18} className="text-emerald-600" />}
            tone="bg-emerald-50"
            textColor="text-emerald-600"
          />
          <StatCard
            label="Inactive"
            value={inactiveCount}
            icon={<XCircle size={18} className="text-rose-500" />}
            tone="bg-rose-50"
            textColor="text-rose-600"
          />
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center w-full">
          <div className="md:col-span-6 w-full">
            <SearchBar
              value={searchInput}
              onChange={(e) =>
                setSearchInput(
                  typeof e === 'string' ? e : (e?.target?.value ?? '')
                )
              }
              placeholder="Search module or terms..."
              className="w-full"
            />
          </div>

          <div className="md:col-span-3 w-full">
            <Select
              value={moduleFilter}
              onValueChange={(val) =>
                setFilters((prev) => ({ ...prev, module: val, page: 0 }))
              }
            >
              <SelectTrigger className="w-full h-10 rounded-xl border-[#C3C6D1] bg-white text-xs font-medium text-gray-700">
                <SelectValue placeholder="All Modules" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All Modules" className="text-xs">
                  All Modules
                </SelectItem>
                {moduleOptions.map((mod) => (
                  <SelectItem
                    key={mod.value}
                    value={mod.value}
                    className="text-xs"
                  >
                    {mod.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-3 w-full">
            <Select
              value={statusFilter}
              onValueChange={(val) =>
                setFilters((prev) => ({ ...prev, status: val, page: 0 }))
              }
            >
              <SelectTrigger className="w-full h-10 rounded-xl border-[#C3C6D1] bg-white text-xs font-medium text-gray-700">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All Status" className="text-xs">
                  All Status
                </SelectItem>
                <SelectItem value="Active" className="text-xs">
                  Active
                </SelectItem>
                <SelectItem value="Inactive" className="text-xs">
                  Inactive
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden w-full min-w-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading terms &amp; conditions...
            </div>
          ) : error ? (
            <div className="py-14 text-center text-xs text-rose-500">
              {error}
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="py-16 text-center text-gray-400 text-xs">
              No terms &amp; conditions found. Click &ldquo;Add Term &amp;
              Condition&rdquo; to create one.
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalCount}
              isLoading={loading}
              className="rounded-2xl w-full"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl shadow-none border-0">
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
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      <TermsConditionModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setSelectedRecord(null);
        }}
        onSuccess={fetchTermsRecords}
        initialData={selectedRecord}
      />

      {/* Status Confirmation Modal */}
      <StatusConfirmModal
        isOpen={showStatusConfirm}
        onClose={closeStatusConfirm}
        onConfirm={confirmStatusChange}
        itemLabel={statusTarget?.itemLabel}
        nextStatusLabel={statusTarget?.nextStatusLabel}
        saving={statusSaving}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.itemLabel}
        saving={deleteSaving}
      />
    </Container>
  );
};

export default TermsConditionsListing;
export { TermsConditionsListing };
