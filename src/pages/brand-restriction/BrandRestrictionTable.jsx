import React, { useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Building2, Loader2, Pencil, Plus, ShieldBan, Trash2 } from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { SearchBar } from '@/components/common/SearchBar';

const BrandRestrictionTable = ({
  outletSelected = false,
  restrictions = [],
  loading = false,
  searchTerm = '',
  onSearchChange,
  onDeleteRow,
  onEditRow,
  onAdd,
  onRemoveAll,
  deletingAll = false,
}) => {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return restrictions;
    return restrictions.filter(
      (r) =>
        (r.brandName || '').toLowerCase().includes(term) ||
        (r.outletName || '').toLowerCase().includes(term) ||
        (r.subOutletName || 'All Sub Units').toLowerCase().includes(term)
    );
  }, [restrictions, searchTerm]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchTerm, outletSelected, restrictions.length]);

  const showCreatedDate = useMemo(
    () => restrictions.some((r) => Boolean(r.createdAt)),
    [restrictions]
  );

  const columns = useMemo(() => {
    const cols = [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="SR. NO."
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 80,
      },
      {
        id: 'outletName',
        accessorKey: 'outletName',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="UNIT"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-900">{row.original.outletName}</span>
        ),
        size: 200,
      },
      {
        id: 'subOutletName',
        accessorKey: 'subOutletName',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="SUB UNIT"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) =>
          row.original.subOutletId ? (
            <span className="text-xs font-medium text-gray-800">
              {row.original.subOutletName || `Sub Unit #${row.original.subOutletId}`}
            </span>
          ) : (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium">
              All Sub Units
            </span>
          ),
        size: 190,
      },
      {
        id: 'brandName',
        accessorKey: 'brandName',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="BRAND"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#EFF4FF] text-[#084E92] border border-blue-100 text-xs font-semibold">
            {row.original.brandName}
          </span>
        ),
        size: 180,
      },
    ];

    if (showCreatedDate) {
      cols.push({
        id: 'createdDateDisplay',
        accessorKey: 'createdDateDisplay',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="CREATED DATE"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600">{row.original.createdDateDisplay}</span>
        ),
        size: 130,
      });
    }

    cols.push({
      id: 'actions',
      header: ({ column }) => (
        <DataGridColumnHeader
          title="ACTIONS"
          column={column}
          className="text-[#43474F] font-semibold"
        />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {onEditRow && (
            <button
              type="button"
              onClick={() => onEditRow(row.original)}
              title="Edit restriction"
              aria-label={`Edit ${row.original.brandName} restriction`}
              className="p-1.5 rounded-lg text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
            >
              <Pencil size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDeleteRow(row.original)}
            title="Remove restriction"
            aria-label={`Remove ${row.original.brandName} restriction`}
            className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
      enableSorting: false,
      size: 100,
    });

    return cols;
  }, [pagination, showCreatedDate, onDeleteRow, onEditRow]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!outletSelected) {
    return (
      <div className="bg-white border border-[#C3C6D1] rounded-2xl py-16 px-6 text-center space-y-2">
        <Building2 size={28} className="mx-auto text-gray-300" />
        <h3 className="text-sm font-semibold text-gray-800">
          Select a unit to view restrictions
        </h3>
        <p className="text-xs text-gray-500">
          Choose a unit (and optionally a sub unit) above to view restricted brands, or click
          &quot;Add Restriction&quot; to create one.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchBar
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search restricted brands..."
          wrapperClassName="w-full sm:max-w-sm"
        />

        {restrictions.length > 0 && (
          <button
            type="button"
            onClick={onRemoveAll}
            disabled={deletingAll}
            className="inline-flex items-center gap-1.5 h-9.5 px-3.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-xs font-semibold text-rose-700 transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
          >
            {deletingAll ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Trash2 size={14} />
            )}
            <span>Remove all restrictions</span>
          </button>
        )}
      </div>

      <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden bg-white">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
            <Loader2 size={22} className="animate-spin text-[#084E92]" />
            <span>Loading brand restrictions...</span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <ShieldBan size={28} className="mx-auto text-gray-300" />
            <h3 className="text-sm font-semibold text-gray-800">
              No brands are restricted for this selection
            </h3>
            <p className="text-xs text-gray-500">
              {searchTerm.trim()
                ? 'Try clearing or adjusting your search filter.'
                : 'No brands are restricted for this unit yet.'}
            </p>
            {!searchTerm.trim() && onAdd && (
              <button
                type="button"
                onClick={onAdd}
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-white bg-[#084E92] text-xs font-semibold hover:bg-[#073e77] transition cursor-pointer"
              >
                <Plus size={14} />
                Add Restriction
              </button>
            )}
          </div>
        ) : (
          <DataGrid
            table={table}
            recordCount={filteredRows.length}
            className="rounded-2xl"
            tableLayout={{
              dense: true,
              width: 'fixed',
              cellBorder: true,
              headerBorder: true,
              rowBorder: true,
            }}
          >
            <Card className="rounded-t-none border-t-0 rounded-2xl border-0 shadow-none">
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
  );
};

export default BrandRestrictionTable;