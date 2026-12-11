import React, { useEffect, useMemo, useState } from 'react';
import { notify } from '@/utils/toast';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  getSortedRowModel
} from '@tanstack/react-table';
import { SearchBar } from '@/components/common/SearchBar';
import {  Download, Eye, SquarePen, Trash2 } from 'lucide-react';
import { deletePage, getPages } from '@/services/apiServices';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import AddPageModal from './AddPageModal';
import { useNavigate } from 'react-router';
import MasterExportModal from '../../../utils/MasterExportModal';

// Maps a raw API page object (+ its row position) to the shape the table expects
const mapPage = (p, index) => ({
  id: p.id,
  srNo: index + 1,
  name: p.pageName ?? p.name,
  moduleName: p.moduleName,
});

const TruncatedCell = ({
  value,
  widthClass = 'max-w-[220px]',
  className = 'text-gray-800 font-medium',
}) => (
  <span
    title={value}
    className={`block truncate text-xs ${className} ${widthClass}`}
  >
    {value || '—'}
  </span>
);

const PageMaster = () => {
  const { canAdd, canEdit, canDelete, canView, canExport } = usePagePermissions('Pages');

  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [showAddPage, setShowAddPage] = useState(false);
  const [editingPage, setEditingPage] = useState(null);
  const [isViewOnly, setIsViewOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const navigate = useNavigate();
  const [sorting, setSorting] = useState([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const openViewModal = (row) => {
    setIsViewOnly(true);
    setEditingPage(row);
    setShowAddPage(true);
  };

  const openEditModal = (row) => {
    setIsViewOnly(false);
    setEditingPage(row);
    setShowAddPage(true);
  };

  const openCreateModal = () => {
    setIsViewOnly(false);
    setEditingPage(null);
    setShowAddPage(true);
  };

  const closeModal = () => {
    setShowAddPage(false);
    setEditingPage(null);
    setIsViewOnly(false);
  };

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
    try {
      setDeleteLoading(true);
      await deletePage(deleteTarget.id);
      notify.success('Page deleted successfully');
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      fetchPages();
    } catch (err) {
      console.error(err);
      notify.error(err, 'Failed to delete page');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Flattens the module-wise response into flat rows the table expects
  const flattenPages = (moduleWiseRights) => {
    const rows = [];
    moduleWiseRights.forEach((mod) => {
      (mod.userRightsPages ?? []).forEach((page) => {
        rows.push({
          id: page.pageId,
          name: page.pagename ?? '-',
          moduleId: mod.moduleId,
          moduleName: mod.moduleName,
        });
      });
    });
    return rows;
  };

  const fetchPages = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPages(false, true);
      const moduleWiseRights = res.data?.data?.ModuleWiseUserRights ?? [];
      const flattened = flattenPages(moduleWiseRights);
      setPages(flattened.map((p, i) => ({ ...p, srNo: i + 1 })));
    } catch (err) {
      console.error(err);
      setError('Failed to load pages');
      notify.error(err, 'Failed to load pages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const filteredPages = useMemo(() => {
    const keyword = search.toLowerCase().trim();
    if (!keyword) return pages;

    return pages.filter(
      (page) =>
        page.name.toLowerCase().includes(keyword) ||
        page.moduleName.toLowerCase().includes(keyword),
    );
  }, [pages, search]);

  const columns = useMemo(
    () => [
      {
        id: 'srNo',
        accessorFn: (row) => row.srNo,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">{row.original.srNo}</span>
        ),
        enableSorting: false,
        size: 90,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="PAGE NAME"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => (canEdit ? openEditModal(row.original) : openViewModal(row.original))}
            className="text-gray-800 font-medium text-xs hover:underline text-left cursor-pointer truncate max-w-[250px] block"
            title={row.original.name}
          >
            {row.original.name}
          </button>
        ),
        size: 280,
        enableSorting: true,
      },
      {
        id: 'moduleName',
        accessorFn: (row) => row.moduleName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="MODULE NAME"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.moduleName} />
        ),
        size: 280,
        enableSorting: true,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ACTIONS"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => openViewModal(row.original)}
              aria-label={`View ${row.original.name}`}
              title="View Details"
            >
              <Eye
                size={18}
                className="text-gray-500 hover:text-green-600 cursor-pointer"
              />
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => openEditModal(row.original)}
                aria-label={`Edit ${row.original.name}`}
                title="Edit"
              >
                <SquarePen
                  size={18}
                  className="text-gray-500 hover:text-blue-600 cursor-pointer"
                />
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => openDeleteConfirm(row.original)}
                aria-label={`Delete ${row.original.name}`}
                title="Delete"
              >
                <Trash2
                  size={18}
                  className="text-red-300 hover:text-red-600 cursor-pointer"
                />
              </button>
            )}
          </div>
        ),
        enableSorting: false,
        size: 130,
      },
    ],
    [canEdit, canDelete],
  );

  const table = useReactTable({
    data: filteredPages,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Pages" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-3.5">
        <PageHeader
          title="Page Master"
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
                  Add Page
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchPages} />

        {/* Search */}
        <div className="w-full">
          <SearchBar
            placeholder="Search Page..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            isStandalone={true}
          />
        </div>

        {/* Table */}
        <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden">
          {loading && (
            <p className="p-4 text-sm text-gray-500">Loading pages...</p>
          )}
          <DataGrid
            table={table}
            recordCount={filteredPages.length}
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

        <AddPageModal
          isOpen={showAddPage}
          onClose={closeModal}
          onSaved={fetchPages}
          initialData={editingPage}
          isViewOnly={isViewOnly}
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
          tableName="userrights_pages"
          title="Export Pages Report"
        />
      </div>
    </Container>
  );
};

export default PageMaster;
