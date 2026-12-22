import React, { useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getExpandedRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardEdit,
  FilePlus2,
  Loader2,
  Search,
  Trash2,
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
  getDiscrepancyStatusMeta,
} from './auditEventHelpers';

const PAGE_SIZE = 10;

const AuditAssetsBreakdown = ({
  scannedAssets = [],
  unscannedAssets = [],
  discrepancies: propDiscrepancies,
  totalUnscannedAssets,
  loadingUnscanned = false,
  unscannedError = '',
  activeTab: controlledActiveTab,
  onTabChange,
  defaultTab = 'scanned',
  canReconcile = false,
  onClassifyAsset,
  onManualScanAsset,
  onDeleteDiscrepancy,
  deletingDiscrepancyId = null,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState(defaultTab);
  const activeTab = controlledActiveTab ?? internalActiveTab;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedLocation, setSelectedLocation] = useState('ALL');
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE });
  const [sorting, setSorting] = useState([]);
  const [expanded, setExpanded] = useState({});

  const derivedDiscrepancies = useMemo(() => {
    if (Array.isArray(propDiscrepancies)) {
      return propDiscrepancies.map((d, idx) => ({
        id: d?.id ?? d?.discrepancyId ?? `disc-${idx}`,
        assetId: d?.assetId ?? null,
        itemName: d?.itemName || d?.assetName || '-',
        assetCode: d?.assetCode || '',
        categoryName: d?.categoryName || '-',
        uuid: d?.uuid || '',
        qty: Number(d?.qty ?? d?.quantity ?? 1) || 1,
        discrepancyStatus: d?.discrepancyStatus || d?.status || 'OTHER',
        remarks: d?.remarks || '',
        recordedByName: d?.recordedByName || (d?.recordedBy ? `User #${d.recordedBy}` : '-'),
        recordedAt: d?.recordedAt || '-',
      }));
    }
    const list = [];
    (unscannedAssets || []).forEach((item) => {
      (item?.existingDiscrepancies || []).forEach((d) => {
        list.push({
          ...d,
          itemName: item.itemName || '-',
          assetCode: item.assetCode || '',
          categoryName: item.categoryName || '-',
        });
      });
    });
    return list;
  }, [propDiscrepancies, unscannedAssets]);

  const activeList =
    activeTab === 'scanned'
      ? scannedAssets
      : activeTab === 'remaining'
        ? unscannedAssets
        : derivedDiscrepancies;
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
                    <div className="divide-y divide-gray-100 max-h-56 overflow-y-auto">
                      {subDetails.map((sub, sIdx) => {
                        const mode = String(sub?.scanMode || 'QR_SCAN').toUpperCase();
                        const obsLoc =
                          sub?.observedLocationName ||
                          sub?.assetUnitLocationName ||
                          sub?.locationName ||
                          '';
                        const custType = String(
                          sub?.observedCustodianType || sub?.custodianType || ''
                        ).toUpperCase();
                        const custVal = sub?.observedCustodianValue ?? sub?.custodianValue ?? '';
                        const custName =
                          sub?.observedCustodianName ||
                          sub?.custodianName ||
                          (custType && custVal ? `${custType} #${custVal}` : '');
                        const locMismatch = Boolean(sub?.locationMismatch);
                        const custMismatch = Boolean(sub?.custodianMismatch);

                        return (
                          <div
                            key={sub.id || sub.uuid || sIdx}
                            className={`py-2 px-2 rounded transition space-y-1 ${
                              locMismatch || custMismatch
                                ? 'bg-amber-50/60 hover:bg-amber-50'
                                : 'hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                              <div className="flex items-center gap-2 font-mono text-gray-700 min-w-0">
                                <span className="text-gray-400 text-[10px]">{sIdx + 1}.</span>
                                <span
                                  className={`text-[11px] font-sans font-semibold ${
                                    mode === 'MANUAL' ? 'text-purple-700' : 'text-[#084E92]'
                                  }`}
                                >
                                  {mode === 'MANUAL' ? 'Manual' : 'QR Scan'}
                                </span>
                                {(() => {
                                  const displayUuid = String(sub.uuid || '').replace(/^MANUAL-/i, '');
                                  return (
                                    <span className="truncate max-w-64" title={displayUuid}>
                                      {displayUuid}
                                    </span>
                                  );
                                })()}
                              </div>
                              <div className="flex items-center gap-2.5 flex-wrap">
                                {locMismatch && (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300"
                                    title={
                                      Array.isArray(sub?.expectedLocationNames) &&
                                      sub.expectedLocationNames.length > 0
                                        ? `Expected: ${sub.expectedLocationNames.join(', ')}`
                                        : 'Location mismatch'
                                    }
                                  >
                                    <AlertTriangle size={10} />
                                    Loc. Mismatch
                                  </span>
                                )}
                                {custMismatch && (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-300"
                                    title="Custodian mismatch"
                                  >
                                    <AlertTriangle size={10} />
                                    Cust. Mismatch
                                  </span>
                                )}
                                <span className="text-gray-500 text-[11px]">{sub.scanDateTime || '-'}</span>
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                                  <CheckCircle2 size={10} />
                                  Qty: {sub.qty || 1}
                                </span>
                              </div>
                            </div>

                            {(obsLoc || custName || sub?.remarks) && (
                              <div className="pl-5 flex items-center gap-3 flex-wrap text-[11px] text-gray-600">
                                {obsLoc && (
                                  <span>
                                    <strong className="text-gray-700">Location:</strong> {obsLoc}
                                  </span>
                                )}
                                {custName && (
                                  <span>
                                    <strong className="text-gray-700">Custodian:</strong>{' '}
                                    {custType ? `${custType}: ` : ''}
                                    {custName}
                                  </span>
                                )}
                                {sub?.remarks && (
                                  <span className="italic text-gray-500">
                                    Note: {sub.remarks}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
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
        size: 110,
      },
      {
        id: 'scanFlags',
        accessorFn: (row) => {
          const subs = row.subDetails || [];
          return subs.some((s) => s.locationMismatch || s.custodianMismatch) ? 1 : 0;
        },
        header: ({ column }) => (
          <DataGridColumnHeader title="MODE / FLAGS" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const subs = row.original?.subDetails || [];
          const hasManual = subs.some((s) => String(s?.scanMode || '').toUpperCase() === 'MANUAL');
          const hasQr = subs.some((s) => String(s?.scanMode || 'QR_SCAN').toUpperCase() === 'QR_SCAN');
          const locMismatchCount = subs.filter((s) => s?.locationMismatch).length;
          const custMismatchCount = subs.filter((s) => s?.custodianMismatch).length;

          return (
            <div className="flex items-center gap-2 flex-wrap">
              {hasQr && (
                <span className="text-xs font-semibold text-[#084E92] whitespace-nowrap">
                  QR
                </span>
              )}
              {hasManual && (
                <span className="text-xs font-semibold text-purple-700 whitespace-nowrap">
                  Manual
                </span>
              )}
              {locMismatchCount > 0 && (
                <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
                  Loc ({locMismatchCount})
                </span>
              )}
              {custMismatchCount > 0 && (
                <span className="text-xs font-semibold text-rose-700 whitespace-nowrap">
                  Cust ({custMismatchCount})
                </span>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 165,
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
          <DataGridColumnHeader title="LOCATION & CUSTODIAN" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const locText = row.original.locationName || '-';
          const custodians = row.original.custodians || [];
          const custText = custodians.map((c) => (c.type ? `${c.type}: ${c.name}` : c.name)).join(', ');
          return (
            <div className="text-xs leading-tight py-0.5 max-w-[200px]">
              <span className="text-gray-700 font-medium block truncate" title={locText}>
                {locText}
              </span>
              {custText && (
                <span className="text-[11px] text-gray-500 block truncate mt-0.5" title={custText}>
                  {custText}
                </span>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 195,
      },
      {
        id: 'assignedQty',
        accessorFn: (row) => Number(row.assignedQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSIGNED" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-xs text-gray-800 tabular-nums">
            {row.original.assignedQty ?? 0}
          </span>
        ),
        enableSorting: true,
        size: 75,
      },
      {
        id: 'scannedQty',
        accessorFn: (row) => Number(row.scannedQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="SCANNED" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-xs text-emerald-700 tabular-nums">
            {row.original.scannedQty ?? 0}
          </span>
        ),
        enableSorting: true,
        size: 75,
      },
      {
        id: 'reconciledQty',
        accessorFn: (row) => Number(row.reconciledQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="RECONCILED" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const reconciled = Number(row.original.reconciledQty ?? 0);
          return (
            <span
              className={`font-semibold text-xs tabular-nums ${
                reconciled > 0 ? 'text-purple-700 font-bold' : 'text-gray-400'
              }`}
            >
              {reconciled}
            </span>
          );
        },
        enableSorting: true,
        size: 95,
      },
      {
        id: 'unaccountedQty',
        accessorFn: (row) => Number(row.unaccountedQty ?? 0),
        header: ({ column }) => (
          <DataGridColumnHeader title="UNACCOUNTED" column={column} className="my-1.5 text-[11px]! -ms-1 px-1 gap-1 whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const val = Number(row.original.unaccountedQty ?? 0);
          return (
            <span
              className={`font-bold text-xs tabular-nums ${
                val > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {val}
            </span>
          );
        },
        enableSorting: true,
        size: 95,
      },
      ...(canReconcile && (onClassifyAsset || onManualScanAsset)
        ? [
            {
              id: 'reconcileAction',
              header: ({ column }) => (
                <DataGridColumnHeader title="ACTION" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
              ),
              cell: ({ row }) => {
                const unaccounted = Number(row.original.unaccountedQty ?? 0);
                return (
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    {onManualScanAsset && (
                      <button
                        type="button"
                        disabled={unaccounted <= 0}
                        onClick={() => onManualScanAsset(row.original)}
                        title={
                          unaccounted <= 0
                            ? 'No unaccounted units left'
                            : 'Manual Entry (Mark Found)'
                        }
                        className="p-1.5 rounded-lg text-gray-600 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <FilePlus2 size={16} />
                      </button>
                    )}
                    {onClassifyAsset && (
                      <button
                        type="button"
                        disabled={unaccounted <= 0}
                        onClick={() => onClassifyAsset(row.original)}
                        title={
                          unaccounted <= 0
                            ? 'No unaccounted units left'
                            : 'Classify Discrepancy'
                        }
                        className="p-1.5 rounded-lg text-gray-600 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <ClipboardEdit size={16} />
                      </button>
                    )}
                  </div>
                );
              },
              enableSorting: false,
              size: 75,
            },
          ]
        : []),
    ],
    [
      pagination.pageIndex,
      pagination.pageSize,
      canReconcile,
      onClassifyAsset,
      onManualScanAsset,
    ]
  );

  const discrepancyColumns = useMemo(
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
        size: 55,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSET / ITEM NAME" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 py-0.5 min-w-0">
            <span className="font-semibold text-xs text-gray-800">{row.original.itemName || '-'}</span>
            {row.original.assetCode && (
              <span className="text-[10px] text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded font-mono">
                {row.original.assetCode}
              </span>
            )}
          </div>
        ),
        size: 210,
      },
      {
        id: 'discrepancyStatus',
        accessorFn: (row) => row.discrepancyStatus,
        header: ({ column }) => (
          <DataGridColumnHeader title="CLASSIFICATION" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const meta = getDiscrepancyStatusMeta(row.original.discrepancyStatus);
          const textColorClass = (meta.className || '')
            .replace(/\b(bg|border)-\S+/g, '')
            .trim();
          return (
            <span className={`text-xs font-semibold whitespace-nowrap ${textColorClass}`}>
              {meta.label}
            </span>
          );
        },
        size: 140,
      },
      {
        id: 'qty',
        accessorFn: (row) => Number(row.qty ?? 1),
        header: ({ column }) => (
          <DataGridColumnHeader title="QTY" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-bold text-xs text-gray-800 tabular-nums">{row.original.qty ?? 1}</span>
        ),
        size: 65,
      },
      {
        id: 'uuid',
        accessorFn: (row) => row.uuid || '-',
        header: ({ column }) => (
          <DataGridColumnHeader title="QR UUID" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-gray-600 truncate block max-w-36" title={row.original.uuid}>
            {row.original.uuid || '-'}
          </span>
        ),
        enableSorting: false,
        size: 145,
      },
      {
        id: 'remarks',
        accessorFn: (row) => row.remarks || '-',
        header: ({ column }) => (
          <DataGridColumnHeader title="REMARKS" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 truncate block max-w-44" title={row.original.remarks}>
            {row.original.remarks || '-'}
          </span>
        ),
        enableSorting: false,
        size: 165,
      },
      ...(canReconcile && onDeleteDiscrepancy
        ? [
            {
              id: 'actions',
              header: ({ column }) => (
                <DataGridColumnHeader title="ACTION" column={column} className="my-1.5 text-[11px]! whitespace-nowrap" />
              ),
              cell: ({ row }) => (
                <button
                  type="button"
                  disabled={deletingDiscrepancyId === row.original.id}
                  onClick={() => onDeleteDiscrepancy(row.original.id)}
                  title="Delete Discrepancy"
                  className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition cursor-pointer disabled:opacity-40"
                >
                  {deletingDiscrepancyId === row.original.id ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                </button>
              ),
              enableSorting: false,
              size: 75,
            },
          ]
        : []),
    ],
    [pagination.pageIndex, pagination.pageSize, canReconcile, onDeleteDiscrepancy, deletingDiscrepancyId]
  );

  const columns =
    activeTab === 'scanned'
      ? scannedColumns
      : activeTab === 'remaining'
        ? remainingColumns
        : discrepancyColumns;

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
          <button
            type="button"
            onClick={() => handleTabClick('discrepancies')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'discrepancies'
                ? 'bg-white text-purple-800 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span>Discrepancies</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                activeTab === 'discrepancies'
                  ? 'bg-purple-100 text-purple-800'
                  : 'bg-gray-200/80 text-gray-600'
              }`}
            >
              {derivedDiscrepancies.length}
            </span>
          </button>
        </div>

        {/* Search, Category & Location Filter Toolbar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 flex-wrap lg:flex-nowrap">
          <div className="w-full sm:w-36 shrink-0">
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
            <div className="w-full sm:w-36 shrink-0">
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

          <div className="relative flex-1 min-w-[160px]">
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
        </div>
      </div>

      {(selectedCategory !== 'ALL' || selectedLocation !== 'ALL' || searchTerm.trim()) && (
        <div className="px-5 py-2 bg-blue-50/40 border-b border-gray-100 text-[11px] font-medium text-gray-600 flex items-center justify-between flex-wrap gap-2">
          <span>
            Showing <span className="font-bold text-gray-900">{filteredAssets.length}</span> of{' '}
            <span className="font-bold text-gray-900">{activeList.length}</span>{' '}
            {activeTab === 'scanned'
              ? 'scanned assets'
              : activeTab === 'remaining'
                ? 'remaining assets'
                : 'discrepancies'}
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
