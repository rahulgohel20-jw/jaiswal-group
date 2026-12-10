import React, { useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getExpandedRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Barcode,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  extractCategoryOptions,
  extractLocationOptions,
  filterAuditAssets,
} from './auditEventHelpers';

const PAGE_SIZE = 10;

const AuditAssetsBreakdown = ({
  scannedAssets = [],
  unscannedAssets = [],
  totalUnscannedAssets,
  loadingUnscanned = false,
  unscannedError = '',
  activeTab: controlledActiveTab,
  onTabChange,
  defaultTab = 'scanned',
  onRefreshRemaining,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState(defaultTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedLocation, setSelectedLocation] = useState('ALL');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE });
  const [sorting, setSorting] = useState([]);
  const [expanded, setExpanded] = useState({});

  const activeList = activeTab === 'scanned' ? scannedAssets : unscannedAssets;
  const remainingCount = totalUnscannedAssets ?? unscannedAssets.length;

  const categoryOptions = useMemo(() => extractCategoryOptions(activeList), [activeList]);
  const locationOptions = useMemo(() => extractLocationOptions(activeList), [activeList]);

  const filteredAssets = useMemo(
    () =>
      filterAuditAssets(activeList, {
        search: searchTerm,
        category: selectedCategory,
        location: selectedLocation,
      }),
    [activeList, searchTerm, selectedCategory, selectedLocation]
  );

  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [activeTab, searchTerm, selectedCategory, selectedLocation]);

  useEffect(() => {
    setSelectedCategory('ALL');
    setSelectedLocation('ALL');
    setSearchTerm('');
    setSorting([]);
    setExpanded({});
  }, [activeTab]);

  const handleTabClick = (nextTab) => {
    if (onTabChange) {
      onTabChange(nextTab);
    } else {
      setInternalActiveTab(nextTab);
    }
  };

  const scannedColumns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row, table }) => {
          const rowPosition = table.getRowModel().rows.findIndex((r) => r.id === row.id);
          const serialNo =
            pagination.pageIndex * pagination.pageSize + (rowPosition >= 0 ? rowPosition : row.index) + 1;
          return (
            <span className="text-gray-500 text-xs tabular-nums">
              {String(serialNo).padStart(2, '0')}
            </span>
          );
        },
        enableSorting: false,
        size: 60,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSET / ITEM NAME" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const canExpand = row.getCanExpand();
          const isExpanded = row.getIsExpanded();
          return canExpand ? (
            <button
              type="button"
              onClick={row.getToggleExpandedHandler()}
              className="font-semibold text-xs text-gray-800 text-left hover:text-[#084E92] cursor-pointer flex items-center gap-2 py-0.5 transition"
            >
              {isExpanded ? (
                <ChevronDown size={14} className="text-[#084E92] shrink-0" />
              ) : (
                <ChevronRight size={14} className="text-gray-400 shrink-0" />
              )}
              <span>{row.original.itemName || '-'}</span>
              {row.original.assetCode && (
                <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap shrink-0">
                  {row.original.assetCode}
                </span>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-2 py-0.5">
              <span className="font-semibold text-xs text-gray-800">{row.original.itemName || '-'}</span>
              {row.original.assetCode && (
                <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap shrink-0">
                  {row.original.assetCode}
                </span>
              )}
            </div>
          );
        },
        meta: {
          expandedContent: (asset) => {
            const subDetails = asset?.subDetails || [];
            return (
              <div className="bg-gray-50/70 px-6 py-3">
                <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between pb-1 border-b border-gray-100">
                    <span className="text-[11px] font-bold text-gray-600 uppercase flex items-center gap-1.5">
                      <Barcode size={13} className="text-[#084E92]" />
                      Verified Scan Instances ({subDetails.length})
                    </span>
                    <span className="text-[10px] text-gray-400">
                      Brand: {asset?.brandName || 'N/A'}
                      {asset?.modelNumber ? ` | Model: ${asset.modelNumber}` : ''}
                    </span>
                  </div>
                  {subDetails.length === 0 ? (
                    <p className="text-[11px] text-gray-400 py-1 italic">No instance details recorded.</p>
                  ) : (
                    <div className="divide-y divide-gray-100 max-h-48 overflow-y-auto">
                      {subDetails.map((sub, sIdx) => (
                        <div
                          key={sub.id || sub.uuid || sIdx}
                          className="py-1.5 flex items-center justify-between text-xs hover:bg-gray-50 px-1 rounded transition"
                        >
                          <div className="flex items-center gap-2 font-mono text-gray-700">
                            <span className="text-gray-400 text-[10px]">{sIdx + 1}.</span>
                            <span className="truncate max-w-80" title={sub.uuid}>
                              {sub.uuid}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-gray-500 text-[11px]">{sub.scanDateTime || '-'}</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 size={10} />
                              Qty: {sub.qty || 1}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          },
        },
        enableSorting: true,
        size: 260,
      },
      {
        id: 'categoryName',
        accessorFn: (row) => row.categoryName,
        header: ({ column }) => (
          <DataGridColumnHeader title="CATEGORY" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-700">
            {row.original.categoryName && row.original.categoryName !== '-' ? row.original.categoryName : '-'}
          </span>
        ),
        enableSorting: false,
        size: 160,
      },
      {
        id: 'totalScannedQty',
        accessorFn: (row) => Number(row.totalScannedQty ?? row.subDetails?.length ?? 1),
        header: ({ column }) => (
          <DataGridColumnHeader title="SCANNED QTY" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-bold text-xs text-[#084E92] tabular-nums">
            {row.original.totalScannedQty || row.original.subDetails?.length || 1}
          </span>
        ),
        enableSorting: true,
        size: 120,
      },
      {
        id: 'lastScanDateTime',
        accessorFn: (row) => row.lastScanDateTime || row.firstScanDateTime,
        header: ({ column }) => (
          <DataGridColumnHeader title="LAST SCANNED TIME" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 whitespace-nowrap">
            {row.original.lastScanDateTime || row.original.firstScanDateTime || '-'}
          </span>
        ),
        enableSorting: false,
        size: 170,
      },
    ],
    [pagination.pageIndex, pagination.pageSize]
  );

  const remainingColumns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row, table }) => {
          const rowPosition = table.getRowModel().rows.findIndex((r) => r.id === row.id);
          const serialNo =
            pagination.pageIndex * pagination.pageSize + (rowPosition >= 0 ? rowPosition : row.index) + 1;
          return (
            <span className="text-gray-500 text-xs tabular-nums">
              {String(serialNo).padStart(2, '0')}
            </span>
          );
        },
        enableSorting: false,
        size: 60,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSET / ITEM NAME" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 py-0.5 min-w-0 max-w-[230px]">
            <span className="font-semibold text-xs text-gray-800 break-words min-w-0">{row.original.itemName || '-'}</span>
            {row.original.assetCode && (
              <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap shrink-0">
                {row.original.assetCode}
              </span>
            )}
          </div>
        ),
        enableSorting: true,
        size: 230,
      },
      {
        id: 'categoryName',
        accessorFn: (row) => row.categoryName,
        header: ({ column }) => (
          <DataGridColumnHeader title="CATEGORY" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const cat = row.original.categoryName && row.original.categoryName !== '-' ? row.original.categoryName : '-';
          return (
            <span className="text-xs font-medium text-gray-700 truncate block max-w-[130px]" title={cat}>
              {cat}
            </span>
          );
        },
        enableSorting: false,
        size: 145,
      },
      {
        id: 'locationName',
        accessorFn: (row) => row.locationName || row.uuid || '',
        header: ({ column }) => (
          <DataGridColumnHeader title="LOCATION" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span
            className="text-xs text-gray-600 font-medium truncate block max-w-[120px]"
            title={row.original.locationName || row.original.uuid || '-'}
          >
            {row.original.locationName || row.original.uuid || '-'}
          </span>
        ),
        enableSorting: false,
        size: 165,
      },
      {
        id: 'brandName',
        accessorFn: (row) => row.brandName || '',
        header: ({ column }) => (
          <DataGridColumnHeader title="BRAND" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-700 truncate block max-w-[95px]" title={row.original.brandName || '-'}>
            {row.original.brandName || '-'}
          </span>
        ),
        enableSorting: true,
        size: 140,
      },
      {
        id: 'assignedQty',
        accessorFn: (row) => Number(row.assignedQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSIGNED QTY" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-xs text-gray-800 tabular-nums">
            {row.original.assignedQty ?? 0}
          </span>
        ),
        enableSorting: true,
        size: 115,
      },
      {
        id: 'scannedQty',
        accessorFn: (row) => Number(row.scannedQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="SCANNED QTY" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-xs text-emerald-700 tabular-nums">
            {row.original.scannedQty ?? 0}
          </span>
        ),
        enableSorting: true,
        size: 115,
      },
      {
        id: 'remainingQty',
        accessorFn: (row) => Number(row.remainingQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="REMAINING QTY" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-bold text-xs text-amber-700 tabular-nums">
            {row.original.remainingQty ?? 0}
          </span>
        ),
        enableSorting: true,
        size: 120,
      },
    ],
    [pagination.pageIndex, pagination.pageSize]
  );

  const columns = activeTab === 'scanned' ? scannedColumns : remainingColumns;

  const table = useReactTable({
    data: filteredAssets,
    columns,
    state: { pagination, sorting, expanded },
    manualPagination: false,
    manualSorting: false,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    getRowCanExpand: (row) =>
      activeTab === 'scanned' &&
      Array.isArray(row.original?.subDetails) &&
      row.original.subDetails.length > 0,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="bg-white rounded-2xl border border-[#E7EAF0] shadow-2xs overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 bg-gray-50/60 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        {/* Tab Switcher */}
        <div className="inline-flex p-1 bg-gray-100/90 rounded-xl border border-gray-200/80 gap-1 self-start">
          <button
            type="button"
            onClick={() => handleTabClick('scanned')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'scanned'
                ? 'bg-white text-[#084E92] shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span>Scanned Assets</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === 'scanned'
                  ? 'bg-blue-50 text-[#084E92]'
                  : 'bg-gray-200/80 text-gray-600'
              }`}
            >
              {scannedAssets.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleTabClick('remaining')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'remaining'
                ? 'bg-white text-amber-800 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span>Remaining Assets</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === 'remaining'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-gray-200/80 text-gray-600'
              }`}
            >
              {loadingUnscanned ? '...' : remainingCount}
            </span>
          </button>
        </div>

        {/* Search, Category & Location Filter Toolbar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-3xl">
          <div className="w-full sm:w-44 shrink-0">
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="w-full h-9 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#084E92] shadow-2xs">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent className="rounded-xl border border-gray-200 bg-white shadow-lg text-xs max-h-64">
                <SelectItem value="ALL" className="text-xs cursor-pointer">
                  All Categories
                </SelectItem>
                {categoryOptions.map((cat) => (
                  <SelectItem key={cat} value={cat} className="text-xs cursor-pointer">
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {activeTab === 'remaining' && (
            <div className="w-full sm:w-44 shrink-0">
              <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                <SelectTrigger className="w-full h-9 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#084E92] shadow-2xs">
                  <SelectValue placeholder="All Locations" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border border-gray-200 bg-white shadow-lg text-xs max-h-64">
                  <SelectItem value="ALL" className="text-xs cursor-pointer">
                    All Locations
                  </SelectItem>
                  {locationOptions.map((loc) => (
                    <SelectItem key={loc} value={loc} className="text-xs cursor-pointer">
                      {loc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="relative flex-1 min-w-0">
            <Search size={14} className="absolute left-3 top-2.5 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                activeTab === 'scanned'
                  ? 'Search by asset name, code or category...'
                  : 'Search by asset name, code, category or location...'
              }
              className="h-9 pl-9 pr-8 text-xs bg-white border border-[#C3C6D1] rounded-xl outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 w-full shadow-2xs transition"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600 p-0.5 rounded cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {(selectedCategory !== 'ALL' || selectedLocation !== 'ALL' || searchTerm.trim()) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSelectedLocation('ALL');
                setSearchTerm('');
              }}
              className="h-9 px-3 text-xs font-semibold text-gray-600 hover:text-gray-900 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 transition"
              title="Clear Filters"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          {activeTab === 'remaining' && onRefreshRemaining && (
            <button
              type="button"
              disabled={loadingUnscanned}
              onClick={onRefreshRemaining}
              title="Refresh Remaining Assets"
              className="h-9 px-3 text-xs font-semibold text-gray-700 bg-white border border-[#C3C6D1] hover:bg-gray-50 rounded-xl inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw size={13} className={loadingUnscanned ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}
        </div>
      </div>

      {(selectedCategory !== 'ALL' || selectedLocation !== 'ALL' || searchTerm.trim()) && (
        <div className="px-5 py-2 bg-blue-50/40 border-b border-gray-100 text-[11px] font-medium text-gray-600 flex items-center justify-between flex-wrap gap-2">
          <span>
            Showing <span className="font-bold text-gray-900">{filteredAssets.length}</span> of{' '}
            <span className="font-bold text-gray-900">{activeList.length}</span>{' '}
            {activeTab === 'scanned' ? 'scanned' : 'remaining'} assets
          </span>
          <div className="flex items-center gap-3">
            {selectedCategory !== 'ALL' && (
              <span className="text-[#084E92] font-semibold">Category: {selectedCategory}</span>
            )}
            {selectedLocation !== 'ALL' && (
              <span className="text-[#084E92] font-semibold">Location: {selectedLocation}</span>
            )}
          </div>
        </div>
      )}

      {activeTab === 'remaining' && loadingUnscanned ? (
        <div className="flex items-center justify-center gap-2 py-16 text-gray-500 text-xs">
          <Loader2 size={16} className="animate-spin text-[#084E92]" />
          <span>Loading remaining assets...</span>
        </div>
      ) : activeTab === 'remaining' && unscannedError ? (
        <div className="py-10 text-center text-xs text-red-600">{unscannedError}</div>
      ) : (
        <DataGrid
          table={table}
          recordCount={filteredAssets.length}
          isLoading={activeTab === 'remaining' && loadingUnscanned}
          className="rounded-b-2xl w-full"
          tableLayout={{
            dense: true,
            width: 'auto',
            cellBorder: true,
            headerBorder: true,
            rowBorder: true,
          }}
          tableClassNames={{
            headerRow: '[&>th]:px-1.5',
            bodyRow: '[&>td]:px-1.5',
          }}
        >
          <Card className="border-0 rounded-none rounded-b-2xl shadow-none w-full">
            <CardTable className="w-full overflow-x-hidden">
              <DataGridTable />
            </CardTable>
            <CardFooter className="bg-[#F9FAFC] border-t border-gray-200 rounded-b-2xl">
              <DataGridPagination />
            </CardFooter>
          </Card>
        </DataGrid>
      )}
    </div>
  );
};

export default AuditAssetsBreakdown;
