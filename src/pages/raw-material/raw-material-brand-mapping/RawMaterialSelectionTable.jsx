import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Layers, Loader2, Settings2, Tags } from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { SearchBar } from '@/components/common/SearchBar';

const IndeterminateCheckbox = ({ checked, indeterminate, onChange, ariaLabel }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = Boolean(indeterminate) && !checked;
    }
  }, [indeterminate, checked]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={ariaLabel}
      className="h-4 w-4 rounded border-gray-300 accent-[#084E92] cursor-pointer"
    />
  );
};

/**
 * Raw Materials table with ID-based checkbox selection, indeterminate select-all,
 * mapped-brand chips, search, pagination, and "Manage Brands" action.
 */
const RawMaterialSelectionTable = ({
  categorySelected,
  rawMaterials = [],
  loading = false,
  selectedIds = [],
  onSelectionChange,
  searchTerm = '',
  onSearchChange,
  onManageBrands,
}) => {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return rawMaterials;
    return rawMaterials.filter(
      (rm) =>
        (rm.name || '').toLowerCase().includes(term) ||
        (rm.code || '').toLowerCase().includes(term)
    );
  }, [rawMaterials, searchTerm]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchTerm, categorySelected, rawMaterials.length]);

  const selectedSet = useMemo(
    () => new Set(selectedIds.map((id) => Number(id))),
    [selectedIds]
  );

  const visibleIds = useMemo(
    () => filteredRows.map((r) => Number(r.id)).filter((id) => id > 0),
    [filteredRows]
  );

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));
  const someVisibleSelected =
    visibleIds.some((id) => selectedSet.has(id)) && !allVisibleSelected;

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      onSelectionChange(selectedIds.filter((id) => !visibleSet.has(Number(id))));
    } else {
      const next = new Set(selectedIds.map(Number));
      visibleIds.forEach((id) => next.add(id));
      onSelectionChange(Array.from(next));
    }
  };

  const toggleRowById = (rawMaterialId) => {
    const id = Number(rawMaterialId);
    if (!id) return;
    if (selectedSet.has(id)) {
      onSelectionChange(selectedIds.filter((x) => Number(x) !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const showCodeColumn = useMemo(
    () => rawMaterials.some((r) => Boolean(r.code && String(r.code).trim() !== '')),
    [rawMaterials]
  );

  const showUnitColumn = useMemo(
    () => rawMaterials.some((r) => Boolean(r.unit && String(r.unit).trim() !== '')),
    [rawMaterials]
  );

  const columns = useMemo(() => {
    const cols = [
      {
        id: 'select',
        header: () => (
          <div className="flex items-center justify-center">
            <IndeterminateCheckbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected}
              onChange={toggleAllVisible}
              ariaLabel="Select all raw materials"
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center">
            <IndeterminateCheckbox
              checked={selectedSet.has(Number(row.original.id))}
              indeterminate={false}
              onChange={() => toggleRowById(row.original.id)}
              ariaLabel={`Select ${row.original.name}`}
            />
          </div>
        ),
        enableSorting: false,
        size: 52,
      },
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
        size: 76,
      },
      {
        id: 'name',
        accessorKey: 'name',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="RAW MATERIAL NAME"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span
            className="font-medium text-xs text-gray-900 capitalize truncate block"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
        size: 240,
      },
    ];

    if (showCodeColumn) {
      cols.push({
        id: 'code',
        accessorKey: 'code',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="CODE"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-700 font-medium">
            {row.original.code || '—'}
          </span>
        ),
        size: 120,
      });
    }

    if (showUnitColumn) {
      cols.push({
        id: 'unit',
        accessorKey: 'unit',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="UNIT"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-700 font-medium uppercase">
            {row.original.unit || '—'}
          </span>
        ),
        size: 95,
      });
    }

    cols.push(
      {
        id: 'mappedBrands',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ALREADY MAPPED BRANDS"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => {
          const mapped = row.original.mappedBrands || [];
          if (mapped.length === 0) {
            return <span className="text-xs text-gray-400 italic">No brands mapped</span>;
          }
          return (
            <div className="flex flex-wrap gap-1.5 py-1">
              {mapped.map((b, idx) => (
                <span
                  key={`${b.id || b.brandId}-${idx}`}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                    b.isDefault
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-[#EFF4FF] text-[#084E92] border-blue-100'
                  }`}
                >
                  <span>{b.brandName}</span>
                  {b.isDefault && (
                    <span className="text-[9px] font-bold uppercase opacity-80">• Default</span>
                  )}
                </span>
              ))}
            </div>
          );
        },
        size: 280,
        enableSorting: false,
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
          <button
            type="button"
            onClick={() => onManageBrands(row.original)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#C3C6D1] bg-white hover:bg-[#EFF4FF] hover:border-[#084E92] hover:text-[#084E92] text-xs font-medium text-gray-700 transition cursor-pointer whitespace-nowrap"
          >
            <Settings2 size={13} />
            <span>Manage Brands</span>
          </button>
        ),
        size: 145,
        enableSorting: false,
      }
    );

    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allVisibleSelected,
    someVisibleSelected,
    selectedSet,
    pagination,
    showCodeColumn,
    showUnitColumn,
    onManageBrands,
  ]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!categorySelected) {
    return (
      <div className="bg-white border border-[#C3C6D1] rounded-2xl py-16 px-6 text-center space-y-2">
        <Layers size={28} className="mx-auto text-gray-300" />
        <h3 className="text-sm font-semibold text-gray-800">
          Select a category to load raw materials
        </h3>
        <p className="text-xs text-gray-500">
          Choose a raw material category above, then select rows and use "Assign Brands" to map brands in bulk.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Search + Selection Badge Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchBar
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search raw materials by name..."
          wrapperClassName="w-full sm:max-w-sm"
        />

        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFF4FF] text-[#084E92] border border-blue-100 text-xs font-semibold">
            {selectedIds.length} of {rawMaterials.length} selected
          </span>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectionChange([])}
              className="text-xs font-medium text-gray-500 hover:text-rose-600 underline cursor-pointer bg-transparent border-0"
            >
              Clear selection
            </button>
          )}
        </div>
      </div>

      {/* Table Card */}
      <div className="w-full border border-[#C3C6D1] rounded-2xl overflow-hidden bg-white">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
            <Loader2 size={22} className="animate-spin text-[#084E92]" />
            <span>Loading raw materials for selected category...</span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <Tags size={28} className="mx-auto text-gray-300" />
            <h3 className="text-sm font-semibold text-gray-800">
              No raw materials found for this category
            </h3>
            <p className="text-xs text-gray-500">
              {searchTerm.trim()
                ? 'Try clearing or adjusting your search query.'
                : 'No raw material items are currently configured under this category.'}
            </p>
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

export default RawMaterialSelectionTable;

