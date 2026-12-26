import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  CheckCircle2,
  QrCode,
  X,
  ChevronDown,
  Printer,
  Clock,
  Eye,
  History,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  getAssignedAssetsByLocationsList,
  getOrganizationByType,
  getChildrenByParentId,
  getAssetUnitLocationsByOrganization,
  createAssetQrBulk,
  getAssetCategories,
  getActiveAssetBrands,
  getAssetBrands,
  getAllDepartmentMaster,
  getHrmsUsersPaginated,
} from '../../../services/apiServices';
import { OrgTypes } from '@/constants/orgTypes';
import { getOrgIdFromToken, getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import { useAuth } from '@/auth/context/auth-context';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import QRCode from 'react-qr-code';
import { createPortal } from 'react-dom';
import SearchableSelect from '../../../utils/SearchableSelect';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import { useOrgScope } from '@/hooks/useOrgScope';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toAbsoluteUrl } from '@/lib/helpers';
import { notify } from '@/utils/toast';
import AssetPreviewDetail from '../assest-registry/AssetPreviewDetail';

const chunkIntoPairs = (arr) => {
  const pairs = [];
  for (let i = 0; i < arr.length; i += 2) {
    pairs.push(arr.slice(i, i + 2));
  }
  return pairs;
};

// Directly encodes the raw UUID for scanner app integration
const getAssetQRValue = (asset) => asset.uuid || String(asset.id || '');

const toTitleCase = (str) => {
  if (!str) return str;
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const formatPrintedAt = (date = new Date()) => {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const rawHours = date.getHours();
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = String(rawHours % 12 || 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours12}:${minutes}:${seconds} ${period}`;
};

const extractPrintLogs = (...sources) => {
  const logs = [];
  sources.forEach((src) => {
    if (!src || typeof src !== 'object') return;
    const candidates = [
      src.printLogs,
      src.qrPrintLogs,
      src.assetQrPrintLogs,
      src.printHistory,
      src.logs,
    ];
    candidates.forEach((arr) => {
      if (Array.isArray(arr)) {
        arr.forEach((log) => {
          if (log && typeof log === 'object') logs.push(log);
        });
      }
    });
  });
  const seen = new Set();
  return logs.filter((log, idx) => {
    const key =
      log.id != null
        ? `id:${log.id}`
        : `${log.printedAt || log.lastPrintedDate || log.createdAt || ''}|${log.printedBy || log.printedByName || ''}|${idx}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const extractLastPrintedDate = (logs = [], ...sources) => {
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    const direct =
      src.lastPrintedDate ??
      src.lastPrintedAt ??
      src.printedAt ??
      src.lastPrintDate ??
      null;
    if (direct && String(direct).trim()) return String(direct).trim();
  }
  for (const log of logs) {
    const dt = log?.printedAt ?? log?.printedDate ?? log?.lastPrintedDate ?? log?.createdAt ?? null;
    if (dt && String(dt).trim()) return String(dt).trim();
  }
  return null;
};

const normalizeCompany = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Company #${item.id}`,
  code: item.companyCode || item.shortCode || '',
  status: item.isActive !== false ? 'active' : 'inactive',
});

const normalizeOutlet = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Outlet #${item.id}`,
  code: item.companyCode || item.shortCode || '',
  organizationId: item.parentId || item.organizationId,
  status: item.isActive !== false ? 'active' : 'inactive',
});

const normalizeLocation = (item) => ({
  id: item.id,
  name: item.locationName || item.name || `Location #${item.id}`,
  organizationId: item.organizationId,
  status: item.active !== false && item.isActive !== false ? 'active' : 'inactive',
});

export const getAssetLocationOrCustodian = (asset) => {
  const loc = asset?.assetUnitLocationName || asset?.locationName;
  if (loc && String(loc).trim() !== '' && String(loc).trim() !== '-') {
    return String(loc).trim();
  }
  const custodian = asset?.custodianName || asset?.assignedToName;
  if (custodian && String(custodian).trim() !== '' && String(custodian).trim() !== '-') {
    return String(custodian).trim();
  }
  return '';
};

const getUnitDisplayName = (asset) => {
  if (asset?.organizationname && asset.organizationname !== 'Jaiswal Group') {
    return String(asset.organizationname).toUpperCase();
  }
  if (asset?.organizationname === 'Jaiswal Group') {
    return 'HEAD OFFICE';
  }
  return '';
};

const AssetLabel = ({ asset, qrSize = 60 }) => (
  <div className="asset-label relative w-48 h-24 bg-white box-border flex items-center justify-between px-[0.04in] py-[0.08in] m-0 overflow-hidden break-inside-avoid border border-gray-200 rounded-md">
    {/* Top-Right Logo */}
    <img
      className="absolute top-2 right-1.5 w-[18px] h-[18px] rounded-full shrink-0 object-cover z-10"
      src={toAbsoluteUrl('/media/app/jaiswal-group-logo.png')}
      alt="Jaiswal Group"
    />

    {/* QR Code */}
    <div className="w-[0.75in] h-[0.75in] shrink-0 flex items-center justify-center">
      <QRCode value={getAssetQRValue(asset)} size={qrSize} level="M" />
    </div>

    {/* Details Column */}
    <div className="flex-1 min-w-0 h-full flex flex-col justify-between pl-1.5 pr-0.5 text-left text-black">
      <div className="text-[6.5pt] font-black leading-[1.08] break-words text-black pr-5">Jaiswal Group</div>
      {asset.organizationname && asset.organizationname !== 'Jaiswal Group' ? (
        <div className="text-[6.5pt] font-bold leading-[1.08] uppercase break-words text-black">{asset.organizationname}</div>
      ) : asset.organizationname === 'Jaiswal Group' ? (
        <div className="text-[6.5pt] font-bold leading-[1.08] uppercase break-words text-black">Head Office</div>
      ) : null}
      {getAssetLocationOrCustodian(asset) ? (
        <div className="text-[6pt] font-bold leading-[1.08] break-words text-black">{getAssetLocationOrCustodian(asset)}</div>
      ) : null}
      {asset.categoryName ? (
        <div className="text-[6pt] font-bold leading-[1.08] break-words text-black">{asset.categoryName}</div>
      ) : null}
      <div className="text-[7pt] font-black leading-[1.08] break-words text-black">{toTitleCase(asset.name) || '-'}</div>
      <div className="text-[7pt] font-black font-mono leading-none break-words tracking-wide text-black">{asset.code || '-'}</div>
    </div>
  </div>
);

export const AssetMultiSelect = ({
  options = [],
  selected = [],
  onChange,
  disabled = false,
  loading = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter(
      (o) =>
        (o.name ?? '').toLowerCase().includes(term) ||
        (o.code ?? '').toLowerCase().includes(term)
    );
  }, [options, query]);

  const isSelected = (id) => selected.some((s) => String(s.id) === String(id));

  const toggleOption = (asset) => {
    if (isSelected(asset.id)) {
      onChange(selected.filter((s) => String(s.id) !== String(asset.id)));
    } else {
      onChange([...selected, asset]);
    }
  };

  const isAllSelected = options.length > 0 && selected.length === options.length;

  const toggleSelectAll = () => {
    onChange(isAllSelected ? [] : [...options]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          className={`min-h-10 w-full border rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-1.5 transition-all ${
            disabled
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed pointer-events-none'
              : 'bg-white cursor-pointer hover:border-gray-400 focus-within:border-[#084E92]'
          } border-[#C3C6D1]`}
        >
          {selected.length > 2 ? (
            <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded">
              {isAllSelected
                ? `All Assets (${options.length})`
                : `Selected Assets (${selected.length})`}
              {!disabled && (
                <X
                  size={12}
                  className="cursor-pointer hover:text-red-500 ml-1"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange([]);
                  }}
                />
              )}
            </span>
          ) : (
            selected.map((item) => (
              <span
                key={item.id}
                className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded"
              >
                <span className="truncate max-w-28">{item.name}</span>
                {!disabled && (
                  <X
                    size={12}
                    className="cursor-pointer hover:text-red-500 shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange(selected.filter((s) => String(s.id) !== String(item.id)));
                    }}
                  />
                )}
              </span>
            ))
          )}

          <input
            type="text"
            value={query}
            disabled={disabled}
            placeholder={
              selected.length === 0
                ? loading
                  ? 'Loading assets...'
                  : 'Filter by assets...'
                : ''
            }
            onClick={(e) => {
              e.stopPropagation();
              if (!open) setOpen(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            className="flex-1 min-w-24 bg-transparent text-xs text-gray-800 outline-none border-none p-0.5 placeholder:text-gray-400 cursor-text"
          />

          <div className="flex items-center gap-1 ml-auto shrink-0">
            {selected.length > 0 && !disabled && (
              <X
                size={14}
                className="text-gray-400 hover:text-red-500 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange([]);
                  setQuery('');
                }}
              />
            )}
            <ChevronDown
              size={16}
              className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </div>
        </div>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="p-1 w-(--radix-popover-trigger-width) min-w-64 max-h-60 overflow-y-auto bg-white border border-[#C3C6D1] rounded-xl shadow-xl z-50 text-xs"
      >
        {filteredOptions.length === 0 ? (
          <p className="px-3 py-3 text-gray-400 text-center">No assets found.</p>
        ) : (
          <>
            {options.length > 0 && !query.trim() && (
              <label className="flex items-center gap-2 px-3 py-2 font-semibold text-[#00376C] hover:bg-blue-50/70 rounded cursor-pointer border-b border-gray-100 mb-1">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="accent-[#00376C] rounded"
                />
                Select All Assets ({options.length})
              </label>
            )}

            {filteredOptions.map((opt) => (
              <label
                key={opt.id}
                className="flex items-center gap-2 px-3 py-1.5 text-gray-700 hover:bg-blue-50/70 rounded cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={isSelected(opt.id)}
                  onChange={() => toggleOption(opt)}
                  className="accent-[#00376C] rounded"
                />
                <div className="flex flex-col min-w-0">
                  <span className="truncate font-medium">{opt.name}</span>
                  {opt.code && <span className="text-[10px] text-gray-400">{opt.code}</span>}
                </div>
              </label>
            ))}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
};

const CUSTODIAN_TYPE_OPTIONS = [
  { value: 'USER', label: 'User' },
  { value: 'DEPT', label: 'Department' },
];

const PRINT_STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Assets' },
  { value: 'PRINTED', label: 'Printed' },
  { value: 'NOT_PRINTED', label: 'Not Printed' },
];

const ExportAssetsQR = () => {
  const { canView } = usePagePermissions('Export Assets QR');
  const { user } = useAuth();

  const {
    loading: scopeLoading,
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    units: scopedOutlets,
    effectiveOutletId,
    selfOrg,
  } = useOrgScope();

  // Cascading dropdown lists
  const [companies, setCompanies] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [locations, setLocations] = useState([]);

  // Filter values
  const [company, setCompany] = useState('');
  const [outletsSelected, setOutletsSelected] = useState([]);
  const [locationsSelected, setLocationsSelected] = useState([]);
  const [custodianType, setCustodianType] = useState('');
  const [custodianValues, setCustodianValues] = useState([]);
  const [categoryIds, setCategoryIds] = useState([]);
  const [brandIds, setBrandIds] = useState([]);
  const [printStatus, setPrintStatus] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [pickedAssets, setPickedAssets] = useState([]);

  // Additional filter dropdown lists & loading states
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [brands, setBrands] = useState([]);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [hrmsUsers, setHrmsUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingUsersMore, setLoadingUsersMore] = useState(false);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const userPageRef = useRef(0);
  const hasMoreUsersRef = useRef(false);
  const loadingUsersMoreRef = useRef(false);

  // Filter loading states
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [loadingLocations, setLoadingLocations] = useState(false);

  // Assets & Table state
  const [assets, setAssets] = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState({});
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);

  // Preview, Asset Details View, Print History & Printing state
  const [selectedAssetForView, setSelectedAssetForView] = useState(null);
  const [historyAsset, setHistoryAsset] = useState(null);
  const [previewState, setPreviewState] = useState({
    isOpen: false,
    rows: [],
    title: 'QR Export Preview',
    allowPrint: true,
  });
  const [isPrinting, setIsPrinting] = useState(false);
  const [generatingQrs, setGeneratingQrs] = useState(false);
  const [generatedPrintItems, setGeneratedPrintItems] = useState([]);

  // Initial Scope Setup
  useEffect(() => {
    if (scopeLoading) return;

    if (isGroupUser) {
      const fetchCompanies = async () => {
        setLoadingCompanies(true);
        try {
          const res = await getOrganizationByType(OrgTypes.SUB_COMPANY);
          const list = res?.data?.data || res?.data?.content || res?.data || [];
          setCompanies(Array.isArray(list) ? list.map(normalizeCompany) : []);
        } catch (err) {
          console.error('Failed to load companies:', err);
          setCompanies([]);
        } finally {
          setLoadingCompanies(false);
        }
      };
      fetchCompanies();
    } else if (isCompanyUser) {
      const userCompanyId = selfOrg?.id || getOrgIdFromToken();
      if (userCompanyId) {
        setCompany(String(userCompanyId));
        if (selfOrg) {
          setCompanies([normalizeCompany(selfOrg)]);
        }
      }
      const mappedOutlets = (scopedOutlets || []).map(normalizeOutlet);
      setOutlets(mappedOutlets);
      if (mappedOutlets.length === 1) {
        setOutletsSelected([String(mappedOutlets[0].id)]);
      }
    } else if (isOutletUser) {
      if (selfOrg?.parentId || selfOrg?.parentOrganizationId) {
        setCompany(String(selfOrg.parentId || selfOrg.parentOrganizationId));
      }
      const targetOutletId = effectiveOutletId || selfOrg?.id || getOrgIdFromToken();
      if (targetOutletId) {
        setOutletsSelected([String(targetOutletId)]);
      }
      setOutlets((scopedOutlets || []).map(normalizeOutlet));
    }
  }, [scopeLoading, isGroupUser, isCompanyUser, isOutletUser, selfOrg, scopedOutlets, effectiveOutletId]);

  const resetTableSelection = useCallback(() => {
    setPickedAssets([]);
    setSelectedRowKeys({});
  }, []);

  // Handle Company change (Group User)
  const handleCompanyChange = async (newCompanyId) => {
    setCompany(newCompanyId);
    setOutletsSelected([]);
    setLocationsSelected([]);
    setCustodianValues([]);
    setSelectedUsersMap({});
    resetTableSelection();

    if (!newCompanyId) {
      setOutlets([]);
      return;
    }

    setLoadingOutlets(true);
    try {
      const res = await getChildrenByParentId(newCompanyId);
      const list = res?.data?.data || res?.data?.content || res?.data || [];
      const mapped = (Array.isArray(list) ? list : []).map(normalizeOutlet);
      setOutlets(mapped);
      if (mapped.length === 1) {
        setOutletsSelected([String(mapped[0].id)]);
      }
    } catch (err) {
      console.error('Failed to load outlets for company:', err);
      setOutlets([]);
    } finally {
      setLoadingOutlets(false);
    }
  };

  // Fetch Sub-Outlets / Locations when selected Units change
  useEffect(() => {
    if (outletsSelected.length === 0) {
      setLocations([]);
      setLocationsSelected([]);
      return;
    }

    let cancelled = false;
    const fetchLocationsData = async () => {
      setLoadingLocations(true);
      try {
        const responses = await Promise.all(
          outletsSelected.map((unitId) =>
            getAssetUnitLocationsByOrganization(unitId)
              .then((res) => ({ unitId, res }))
              .catch(() => ({ unitId, res: null }))
          )
        );

        if (cancelled) return;

        const locMap = new Map();
        responses.forEach(({ unitId, res }) => {
          const list = res?.data?.data || res?.data?.content || res?.data || [];
          (Array.isArray(list) ? list : []).forEach((item) => {
            const normalized = normalizeLocation({
              ...item,
              organizationId: item.organizationId ?? Number(unitId),
            });
            if (normalized.id != null && !locMap.has(String(normalized.id))) {
              locMap.set(String(normalized.id), normalized);
            }
          });
        });

        const mergedLocations = Array.from(locMap.values());
        const validLocationIds = new Set(mergedLocations.map((l) => String(l.id)));
        setLocations(mergedLocations);
        setLocationsSelected((prev) => prev.filter((id) => validLocationIds.has(String(id))));
      } catch (err) {
        console.error('Failed to load locations:', err);
        if (!cancelled) {
          setLocations([]);
          setLocationsSelected([]);
        }
      } finally {
        if (!cancelled) setLoadingLocations(false);
      }
    };

    fetchLocationsData();
    return () => {
      cancelled = true;
    };
  }, [outletsSelected]);

  // Load Categories on mount
  useEffect(() => {
    let cancelled = false;
    const fetchCategories = async () => {
      setLoadingCategories(true);
      try {
        const res = await getAssetCategories();
        const raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
        const list = Array.isArray(raw) ? raw : [];
        if (!cancelled) {
          setCategories(list.filter((c) => c.active !== false && c.isActive !== false));
        }
      } catch (err) {
        console.error('Failed to load asset categories:', err);
        if (!cancelled) setCategories([]);
      } finally {
        if (!cancelled) setLoadingCategories(false);
      }
    };

    fetchCategories();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load Brands on mount
  useEffect(() => {
    let cancelled = false;
    const fetchBrands = async () => {
      setLoadingBrands(true);
      try {
        let res = await getActiveAssetBrands();
        let raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
        if (!Array.isArray(raw) || raw.length === 0) {
          res = await getAssetBrands();
          raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
        }
        const list = Array.isArray(raw) ? raw : [];
        if (!cancelled) {
          setBrands(list.filter((b) => b.active !== false && b.isActive !== false));
        }
      } catch (err) {
        console.error('Failed to load asset brands:', err);
        if (!cancelled) setBrands([]);
      } finally {
        if (!cancelled) setLoadingBrands(false);
      }
    };

    fetchBrands();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch Departments when Custodian Type is DEPT
  const fetchDepartments = useCallback(async () => {
    try {
      setLoadingDepartments(true);
      const res = await getAllDepartmentMaster();
      const raw = res?.data?.data ?? res?.data;
      const list = Array.isArray(raw?.['Department Details'])
        ? raw['Department Details']
        : Array.isArray(raw?.departmentDetails)
          ? raw.departmentDetails
          : Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.content)
              ? raw.content
              : Array.isArray(res?.data)
                ? res.data
                : [];
      setDepartments(list.filter((d) => d.active !== false && d.isActive !== false));
    } catch (err) {
      console.error('Failed to load departments:', err);
      setDepartments([]);
    } finally {
      setLoadingDepartments(false);
    }
  }, []);

  useEffect(() => {
    if (custodianType === 'DEPT' && departments.length === 0) {
      fetchDepartments();
    }
  }, [custodianType, departments.length, fetchDepartments]);

  // Active Company & Outlet(s) for HRMS Users
  const activeCompanyId = useMemo(() => {
    return (
      company ||
      (isCompanyUser && (selfOrg?.id || getOrgIdFromToken())
        ? String(selfOrg?.id || getOrgIdFromToken())
        : '')
    );
  }, [company, isCompanyUser, selfOrg]);

  const activeOutletIds = useMemo(() => {
    if (outletsSelected.length > 0) return outletsSelected.map(String);
    if (isOutletUser && (effectiveOutletId || selfOrg?.id || getOrgIdFromToken())) {
      return [String(effectiveOutletId || selfOrg?.id || getOrgIdFromToken())];
    }
    return [];
  }, [outletsSelected, isOutletUser, effectiveOutletId, selfOrg]);

  const activeOutletIdsKey = useMemo(() => activeOutletIds.join(','), [activeOutletIds]);

  const [userSearch, setUserSearch] = useState('');
  const userSearchRef = useRef('');
  const userSearchTimerRef = useRef(null);
  const [selectedUsersMap, setSelectedUsersMap] = useState({});

  // Fetch HRMS Users when Custodian Type is USER
  const fetchUsersPage = useCallback(
    async (pageToFetch = 0, isInitial = false, searchTerm = userSearchRef.current) => {
      if (loadingUsersMoreRef.current) return;
      try {
        if (isInitial) {
          setLoadingUsers(true);
        } else {
          loadingUsersMoreRef.current = true;
          setLoadingUsersMore(true);
        }

        const params = {
          page: pageToFetch,
          pageSize: 50,
          size: 50,
        };
        if (activeCompanyId) {
          params.companyId = Number(activeCompanyId);
        }
        if (activeOutletIds.length === 1) {
          params.outletId = Number(activeOutletIds[0]);
        }
        if (searchTerm && searchTerm.trim()) {
          params.search = searchTerm.trim();
        }

        const res = await getHrmsUsersPaginated(params);
        const raw = res?.data?.data ?? res?.data;
        const content = Array.isArray(raw?.content)
          ? raw.content
          : Array.isArray(raw)
            ? raw
            : Array.isArray(res?.data?.content)
              ? res.data.content
              : [];
        const isLast = raw?.last ?? content.length < 50;

        setHrmsUsers((prev) => {
          if (pageToFetch === 0) {
            return content;
          }
          const existingIds = new Set(prev.map((u) => String(u.id)));
          const newItems = content.filter((u) => !existingIds.has(String(u.id)));
          return [...prev, ...newItems];
        });

        userPageRef.current = pageToFetch;
        hasMoreUsersRef.current = !isLast;
        setHasMoreUsers(!isLast);
      } catch (err) {
        console.error('Failed to load HRMS users:', err);
      } finally {
        if (isInitial) setLoadingUsers(false);
        loadingUsersMoreRef.current = false;
        setLoadingUsersMore(false);
      }
    },
    [activeCompanyId, activeOutletIds]
  );

  // Debounced search handler for HRMS Users
  const handleUserSearch = useCallback(
    (searchTerm) => {
      const term = searchTerm ?? '';
      setUserSearch(term);
      userSearchRef.current = term;

      if (userSearchTimerRef.current) {
        clearTimeout(userSearchTimerRef.current);
      }

      userSearchTimerRef.current = setTimeout(() => {
        userPageRef.current = 0;
        hasMoreUsersRef.current = true;
        fetchUsersPage(0, true, term);
      }, 350);
    },
    [fetchUsersPage]
  );

  useEffect(() => {
    if (custodianType === 'USER') {
      userPageRef.current = 0;
      userSearchRef.current = '';
      setUserSearch('');
      hasMoreUsersRef.current = true;
      fetchUsersPage(0, true, '');
    }
  }, [custodianType, activeCompanyId, activeOutletIdsKey, fetchUsersPage]);

  const handleLoadMoreUsers = useCallback(() => {
    if (hasMoreUsersRef.current && !loadingUsersMoreRef.current) {
      fetchUsersPage(userPageRef.current + 1, false, userSearchRef.current);
    }
  }, [fetchUsersPage]);

  useEffect(() => {
    return () => {
      if (userSearchTimerRef.current) {
        clearTimeout(userSearchTimerRef.current);
      }
    };
  }, []);

  // Fetch Assigned Assets by multi-select Units, Locations, Categories, Brands, Print Status, and Custodians
  const fetchAssignedAssets = useCallback(async (orgIds, locationIds = [], filters = {}) => {
    const orgIdList = (Array.isArray(orgIds) ? orgIds : [orgIds])
      .map(Number)
      .filter((n) => !Number.isNaN(n) && n > 0);
    if (orgIdList.length === 0) {
      setAssets([]);
      return [];
    }

    const locIdList = (Array.isArray(locationIds) ? locationIds : [locationIds])
      .map(Number)
      .filter((n) => !Number.isNaN(n) && n > 0);

    const fallbackOrgId = orgIdList.length === 1 ? orgIdList[0] : null;

    const basePayload = {
      organizationIds: orgIdList,
      ...(locIdList.length > 0 ? { assetUnitLocationIds: locIdList } : {}),
      ...(filters.categoryIds?.length > 0 ? { categoryIds: filters.categoryIds } : {}),
      ...(filters.brandIds?.length > 0 ? { brandIds: filters.brandIds } : {}),
      ...(typeof filters.isPrinted === 'boolean' ? { isPrinted: filters.isPrinted } : {}),
    };

    try {
      setAssetsLoading(true);
      const custodianValList = Array.isArray(filters.custodianValues)
        ? filters.custodianValues.map(Number).filter((n) => !Number.isNaN(n) && n > 0)
        : [];

      const responses =
        filters.custodianType && custodianValList.length > 0
          ? await Promise.all(
              custodianValList.map((val) =>
                getAssignedAssetsByLocationsList({
                  ...basePayload,
                  custodianType: filters.custodianType,
                  custodianValue: val,
                })
              )
            )
          : [await getAssignedAssetsByLocationsList(basePayload)];

      const uniqueMap = new Map();

      responses.forEach((assetRes) => {
        const rawAssets = assetRes?.data?.data ?? assetRes?.data ?? assetRes ?? [];
        const rawList = Array.isArray(rawAssets)
          ? rawAssets
          : Array.isArray(rawAssets?.content)
            ? rawAssets.content
            : Array.isArray(rawAssets?.assets)
              ? rawAssets.assets
              : Array.isArray(rawAssets?.items)
                ? rawAssets.items
                : rawAssets && typeof rawAssets === 'object'
                  ? Object.values(rawAssets).flat()
                  : [];

        rawList.forEach((item) => {
          if (!item || typeof item !== 'object') return;
          const asset = item.assetDetails || item;
          const assignment = item.assignDetails || {};
          const assetId = asset.id;
          if (!assetId) return;

          const rowQty = Math.max(
            1,
            Number(assignment?.quantity ?? asset.quantity ?? asset.totalQuantity ?? 1)
          );
          const orgId =
            assignment?.companiesId ??
            assignment?.organizationId ??
            asset.assignOrganizationId ??
            asset.organizationId ??
            fallbackOrgId ??
            '';
          const orgName =
            assignment?.companiesName ??
            assignment?.organizationName ??
            asset.organizationname ??
            '';
          const locId =
            assignment?.assetUnitLocationId ??
            assignment?.locationId ??
            asset?.assetUnitLocationId ??
            asset?.locationId ??
            null;
          const locName =
            assignment?.assetUnitLocationName ??
            assignment?.locationName ??
            asset?.assetUnitLocationName ??
            asset?.locationName ??
            '';
          const itemCustodianType =
            assignment?.custodianType ?? asset?.custodianType ?? item?.custodianType ?? null;
          const itemCustodianValue =
            assignment?.custodianValue ?? asset?.custodianValue ?? item?.custodianValue ?? null;
          const custodianName =
            assignment?.custodianName ??
            assignment?.assignedToName ??
            asset?.custodianName ??
            asset?.assignedToName ??
            item?.custodianName ??
            item?.assignedToName ??
            '';
          const printLogs = extractPrintLogs(item, asset, assignment);
          const lastPrintedDate = extractLastPrintedDate(printLogs, item, asset, assignment);
          const isPrinted = Boolean(
            item?.isPrinted ??
              asset?.isPrinted ??
              assignment?.isPrinted ??
              (lastPrintedDate || printLogs.length > 0)
          );

          const rowKey = [
            String(assetId),
            String(orgId || ''),
            String(locId || locName || '').trim().toLowerCase(),
            String(itemCustodianType || '').trim().toLowerCase(),
            String(itemCustodianValue || custodianName || '').trim().toLowerCase(),
          ].join('|');

          if (!uniqueMap.has(rowKey)) {
            uniqueMap.set(rowKey, {
              rowKey,
              id: asset.id,
              name: asset.itemName || asset.name,
              code: asset.assetCode || asset.code,
              organizationId: orgId || null,
              organizationname: orgName,
              assetUnitLocationId: locId,
              assetUnitLocationName: locName,
              custodianType: itemCustodianType,
              custodianValue: itemCustodianValue,
              custodianName,
              categoryId:
                asset.categoryId ?? asset.category?.id ?? assignment?.categoryId ?? item?.categoryId,
              categoryName:
                asset.categoryName ??
                asset.category?.categoryName ??
                asset.category?.name ??
                asset.assetCategoryName ??
                assignment?.categoryName ??
                item?.categoryName ??
                '',
              brandId: asset.brandId ?? asset.brand?.id ?? assignment?.brandId ?? item?.brandId,
              brandName:
                asset.brandName ??
                asset.brand?.brandName ??
                asset.brand?.name ??
                assignment?.brandName ??
                item?.brandName ??
                '',
              department: asset.department,
              quantity: rowQty,
              isPrinted,
              lastPrintedDate,
              printLogs,
            });
          } else {
            const existing = uniqueMap.get(rowKey);
            existing.quantity += rowQty;
            if (isPrinted) existing.isPrinted = true;
            if (!existing.lastPrintedDate && lastPrintedDate) {
              existing.lastPrintedDate = lastPrintedDate;
            }
            if (printLogs.length > 0) {
              existing.printLogs = extractPrintLogs({ printLogs: existing.printLogs }, { printLogs });
            }
          }
        });
      });

      return Array.from(uniqueMap.values());
    } catch (error) {
      console.error('Error fetching assigned assets:', error);
      return [];
    } finally {
      setAssetsLoading(false);
    }
  }, []);

  // Trigger getAssignedAssetsByLocationsList whenever filters change
  useEffect(() => {
    const activeOrgIds =
      outletsSelected.length > 0
        ? outletsSelected.map(Number).filter(Boolean)
        : isOutletUser
          ? [Number(effectiveOutletId || selfOrg?.id || getOrgIdFromToken())].filter(Boolean)
          : isCompanyUser && company
            ? Array.from(
                new Set(
                  [Number(company), ...(outlets || []).map((o) => Number(o.id))].filter(Boolean)
                )
              )
            : [];

    if (activeOrgIds.length === 0) {
      setAssets([]);
      return;
    }

    // When a custodian type is selected, do not call API until at least one custodian is selected
    if (custodianType && custodianValues.length === 0) {
      setAssets([]);
      return;
    }

    let isCurrent = true;

    const filters = {};
    if (brandIds.length > 0) {
      filters.brandIds = brandIds.map(Number).filter(Boolean);
    }
    if (categoryIds.length > 0) {
      filters.categoryIds = categoryIds.map(Number).filter(Boolean);
    }
    if (custodianType && custodianValues.length > 0) {
      filters.custodianType = custodianType;
      filters.custodianValues = custodianValues.map(Number).filter(Boolean);
    }
    if (printStatus === 'PRINTED') {
      filters.isPrinted = true;
    } else if (printStatus === 'NOT_PRINTED') {
      filters.isPrinted = false;
    }

    const locationParam =
      locationsSelected.length > 0 ? locationsSelected.map(Number).filter(Boolean) : [];

    fetchAssignedAssets(activeOrgIds, locationParam, filters).then((data) => {
      if (isCurrent) {
        setAssets(data);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [
    outletsSelected,
    outlets,
    company,
    locationsSelected,
    isOutletUser,
    isCompanyUser,
    effectiveOutletId,
    selfOrg,
    brandIds,
    categoryIds,
    custodianType,
    custodianValues,
    printStatus,
    fetchAssignedAssets,
  ]);

  // Unique assets list for Select Assets dropdown
  const assetSelectOptions = useMemo(() => {
    const byId = new Map();
    assets.forEach((a) => {
      if (a?.id != null && !byId.has(String(a.id))) {
        byId.set(String(a.id), a);
      }
    });
    return Array.from(byId.values());
  }, [assets]);

  const hasDisplayFilter = useMemo(
    () =>
      locationsSelected.length > 0 ||
      custodianValues.length > 0 ||
      categoryIds.length > 0 ||
      brandIds.length > 0 ||
      printStatus !== 'ALL' ||
      pickedAssets.length > 0 ||
      searchQuery.trim().length > 0,
    [
      locationsSelected.length,
      custodianValues.length,
      categoryIds.length,
      brandIds.length,
      printStatus,
      pickedAssets.length,
      searchQuery,
    ]
  );

  // Table rows after Select Assets filter & Search (empty by default until user filters/picks assets)
  const filteredRows = useMemo(() => {
    if (!hasDisplayFilter) return [];

    let list = assets;

    if (pickedAssets.length > 0) {
      const pickedIdSet = new Set(pickedAssets.map((a) => String(a.id)));
      list = list.filter((row) => pickedIdSet.has(String(row.id)));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((row) =>
        [
          row.name,
          row.code,
          row.organizationname,
          getAssetLocationOrCustodian(row),
          row.categoryName,
          row.brandName,
          row.lastPrintedDate,
        ].some((field) => String(field ?? '').toLowerCase().includes(q))
      );
    }

    return list;
  }, [assets, pickedAssets, searchQuery]);

  // Reset to page 0 when filtered rows or search change
  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [pickedAssets, searchQuery, outletsSelected, locationsSelected, custodianType, custodianValues, categoryIds, brandIds, printStatus]);

  const getEffectiveQty = useCallback(
    (row) => Math.max(1, Number(row?.quantity ?? 1)),
    []
  );

  const selectedRowsList = useMemo(
    () => filteredRows.filter((r) => Boolean(selectedRowKeys[r.rowKey])),
    [filteredRows, selectedRowKeys]
  );

  const totalSelectedLabelsCount = useMemo(
    () => selectedRowsList.reduce((sum, row) => sum + getEffectiveQty(row), 0),
    [selectedRowsList, getEffectiveQty]
  );

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((r) => Boolean(selectedRowKeys[r.rowKey]));
  const someFilteredSelected = selectedRowsList.length > 0 && !allFilteredSelected;

  const toggleAllFiltered = useCallback(() => {
    setSelectedRowKeys((prev) => {
      const next = { ...prev };
      if (allFilteredSelected) {
        filteredRows.forEach((r) => {
          delete next[r.rowKey];
        });
      } else {
        filteredRows.forEach((r) => {
          next[r.rowKey] = true;
        });
      }
      return next;
    });
  }, [allFilteredSelected, filteredRows]);

  const toggleRow = useCallback((rowKey) => {
    setSelectedRowKeys((prev) => {
      const next = { ...prev };
      if (next[rowKey]) {
        delete next[rowKey];
      } else {
        next[rowKey] = true;
      }
      return next;
    });
  }, []);

  const expandPrintableItems = useCallback(
    (rows = []) =>
      rows.flatMap((asset) => {
        const qty = getEffectiveQty(asset);
        return Array.from({ length: qty }, (_, index) => ({
          ...asset,
          printIndex: index,
        }));
      }),
    [getEffectiveQty]
  );

  const openPreviewForRows = useCallback(
    (rows = [], title = 'QR Labels Preview', { allowPrint = true } = {}) => {
      if (!rows.length) {
        notify.warning('Please select at least one asset to preview QR labels.');
        return;
      }
      setPreviewState({
        isOpen: true,
        rows,
        title,
        allowPrint,
      });
    },
    []
  );

  const closePreviewModal = useCallback(() => {
    if (generatingQrs) return;
    setPreviewState({ isOpen: false, rows: [], title: 'QR Labels Preview', allowPrint: true });
  }, [generatingQrs]);

  const previewPrintableItems = useMemo(
    () => expandPrintableItems(previewState.rows),
    [expandPrintableItems, previewState.rows]
  );

  const handlePrintLabels = async (targetRows = selectedRowsList) => {
    const itemsToPrint = expandPrintableItems(targetRows);
    if (itemsToPrint.length === 0) return;

    setGeneratingQrs(true);
    try {
      // Group quantities per assetId
      const itemsMap = new Map();
      itemsToPrint.forEach((item) => {
        const qty = itemsMap.get(item.id) || 0;
        itemsMap.set(item.id, qty + 1);
      });

      const requestItems = Array.from(itemsMap.entries()).map(([assetId, qty]) => ({
        assetId: Number(assetId),
        qty: Number(qty),
      }));

      const printedById = Number(getUserIdFromToken?.() || user?.userId || user?.id || 0);
      const printedByName =
        user?.name ||
        user?.fullName ||
        [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
        getUsernameFromToken?.() ||
        '';
      const printedAt = formatPrintedAt(new Date());
      const selectedLocationId = locationsSelected.length === 1 ? Number(locationsSelected[0]) : null;

      const payload = {
        createdBy: printedById,
        organizationId: Number(outletsSelected[0] || company || getOrgIdFromToken() || 0),
        assetSubLocationId: selectedLocationId,
        assetUnitLocationId: selectedLocationId,
        isPrinted: true,
        printedAt,
        printedBy: printedById,
        printedByName,
        remarks: '',
        items: requestItems,
      };

      const res = await createAssetQrBulk(payload);
      const records = res?.data?.data || [];

      // Optimistically update print logs & last printed date on displayed/picked assets
      const printedQtyByAsset = new Map(requestItems.map((i) => [String(i.assetId), i.qty]));
      const appendPrintInfo = (item) => {
        const printedQty = printedQtyByAsset.get(String(item.id));
        if (!printedQty) return item;
        const newLog = {
          printedAt,
          printedBy: printedById,
          printedByName,
          qty: printedQty,
        };
        const existingLogs = Array.isArray(item.printLogs) ? item.printLogs : [];
        return {
          ...item,
          isPrinted: true,
          lastPrintedDate: printedAt,
          printLogs: [newLog, ...existingLogs],
        };
      };
      setAssets((prev) => prev.map(appendPrintInfo));
      setPickedAssets((prev) => prev.map(appendPrintInfo));

      // Queue returned UUIDs per assetId
      const uuidQueues = new Map();
      records.forEach((row) => {
        const key = String(row.assetId);
        if (!uuidQueues.has(key)) {
          uuidQueues.set(key, []);
        }
        uuidQueues.get(key).push(row.uuid);
      });

      // Assign unique UUID to each printed item
      const assetsWithUuids = itemsToPrint.map((asset) => {
        const queue = uuidQueues.get(String(asset.id));
        const assignedUuid = queue && queue.length > 0 ? queue.shift() : null;

        return {
          ...asset,
          uuid: assignedUuid,
        };
      });

      setPreviewState({ isOpen: false, rows: [], title: 'QR Labels Preview', allowPrint: true });
      setGeneratedPrintItems(assetsWithUuids);
      setIsPrinting(true);

      setTimeout(() => {
        const cleanup = () => {
          setIsPrinting(false);
          window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        window.print();
        setTimeout(cleanup, 1000);
      }, 150);
    } catch (err) {
      console.error('Error generating asset QRs:', err);
      notify.error(err, 'Failed to generate QR codes for printing.');
    } finally {
      setGeneratingQrs(false);
    }
  };

  const handleResetFilters = () => {
    if (isGroupUser) {
      setCompany('');
      setOutlets([]);
      setOutletsSelected([]);
    } else if (isCompanyUser) {
      setOutletsSelected(outlets.length === 1 ? [String(outlets[0].id)] : []);
    }
    setLocationsSelected([]);
    setCustodianType('');
    setCustodianValues([]);
    setSelectedUsersMap({});
    setUserSearch('');
    userSearchRef.current = '';
    setCategoryIds([]);
    setBrandIds([]);
    setPrintStatus('ALL');
    setSearchQuery('');
    resetTableSelection();
  };

  // Dropdown Select Options
  const companyOptions = useMemo(
    () =>
      companies
        .filter((c) => c.status === 'active')
        .map((c) => ({
          value: String(c.id),
          label: c.name,
        })),
    [companies]
  );

  const outletOptions = useMemo(
    () =>
      outlets
        .filter((o) => o.status === 'active')
        .map((o) => ({
          value: String(o.id),
          label: o.name,
        })),
    [outlets]
  );

  const locationOptions = useMemo(() => {
    const unitNameById = new Map(outlets.map((o) => [String(o.id), o.name]));
    const multiUnits = outletsSelected.length > 1;
    return locations
      .filter((l) => l.status === 'active')
      .map((l) => {
        const unitName = unitNameById.get(String(l.organizationId));
        return {
          value: String(l.id),
          label: multiUnits && unitName ? `${l.name} (${unitName})` : l.name,
        };
      });
  }, [locations, outlets, outletsSelected.length]);

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: String(c.id),
        label: c.name || c.categoryName || `Category #${c.id}`,
      })),
    [categories]
  );

  const brandOptions = useMemo(
    () =>
      brands.map((b) => ({
        value: String(b.id),
        label: b.name || b.brandName || `Brand #${b.id}`,
      })),
    [brands]
  );

  const departmentOptions = useMemo(
    () =>
      departments.map((d) => {
        const name = d.departmentName || d.name || d.deptName || `Department #${d.id}`;
        const code = d.departmentCode || d.shortCode || '';
        return {
          value: String(d.id),
          label: code ? `${name} (${code})` : name,
        };
      }),
    [departments]
  );

  const userOptions = useMemo(() => {
    const mapped = (hrmsUsers || []).map((u) => {
      const name =
        u.empname ||
        u.empName ||
        u.fullName ||
        [u.firstName, u.lastName].filter(Boolean).join(' ') ||
        u.name ||
        u.userName ||
        u.email ||
        `User #${u.id}`;
      const code = u.empcode || u.empCode || u.employeeCode || u.code || '';
      const designation = u.designationName || u.designation || u.departmentName || '';
      const nameWithCode = code ? `${name} - ${code}` : name;
      return {
        value: String(u.id),
        label: designation ? `${nameWithCode} (${designation})` : nameWithCode,
      };
    });

    const mappedIds = new Set(mapped.map((o) => String(o.value)));
    const extraSelected = custodianValues
      .map((val) => selectedUsersMap[String(val)])
      .filter((obj) => obj && !mappedIds.has(String(obj.value)));

    return extraSelected.length > 0 ? [...extraSelected, ...mapped] : mapped;
  }, [hrmsUsers, custodianValues, selectedUsersMap]);

  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: () => (
          <div className="flex items-center justify-center">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              ref={(el) => {
                if (el) el.indeterminate = someFilteredSelected;
              }}
              disabled={filteredRows.length === 0}
              onChange={toggleAllFiltered}
              aria-label="Select all assets"
              className="w-4 h-4 rounded border-gray-300 accent-[#084E92] cursor-pointer disabled:opacity-40"
            />
          </div>
        ),
        cell: ({ row }) => {
          const r = row.original;
          const checked = Boolean(selectedRowKeys[r.rowKey]);
          return (
            <div className="flex items-center justify-center">
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleRow(r.rowKey)}
                aria-label={`Select ${r.name}`}
                className="w-4 h-4 rounded border-gray-300 accent-[#084E92] cursor-pointer"
              />
            </div>
          );
        },
        size: 42,
        enableSorting: false,
      },
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="text-[11px]! font-semibold text-gray-500 whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-500">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        size: 52,
        enableSorting: false,
      },
      {
        id: 'assetCode',
        accessorFn: (row) => row.code ?? '',
        header: ({ column }) => (
          <DataGridColumnHeader title="Asset Code" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const codeLabel = r.code || `AST-${r.id}`;
          return (
            <button
              type="button"
              onClick={() =>
                setSelectedAssetForView({
                  ...r,
                  assetId: codeLabel,
                  assetCode: codeLabel,
                  itemName: r.name,
                })
              }
              title={`View Asset: ${codeLabel}`}
              className="font-semibold text-xs text-[#084E92] hover:underline cursor-pointer text-left font-mono whitespace-nowrap bg-transparent border-0 p-0"
            >
              {codeLabel}
            </button>
          );
        },
        size: 120,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name ?? '',
        header: ({ column }) => (
          <DataGridColumnHeader title="Asset Name" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const displayName = toTitleCase(r.name) || '—';
          return (
            <div className="min-w-0">
              <span
                title={displayName}
                className="text-xs font-semibold text-[#1B1B1F] block truncate"
              >
                {displayName}
              </span>
              {r.brandName && (
                <span
                  title={r.brandName}
                  className="text-[11px] text-gray-400 block truncate"
                >
                  {r.brandName}
                </span>
              )}
            </div>
          );
        },
        size: 185,
      },
      {
        id: 'categoryName',
        accessorFn: (row) => row.categoryName ?? '',
        header: ({ column }) => (
          <DataGridColumnHeader title="Category" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span
            title={row.original.categoryName || '—'}
            className="text-xs text-gray-700 font-medium block truncate"
          >
            {row.original.categoryName || '—'}
          </span>
        ),
        size: 135,
      },
      {
        id: 'unit',
        accessorFn: (row) => getUnitDisplayName(row),
        header: ({ column }) => (
          <DataGridColumnHeader title="Unit" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const unitLabel = getUnitDisplayName(row.original);
          return (
            <span
              title={unitLabel || '—'}
              className="text-xs font-medium text-gray-800 uppercase block truncate"
            >
              {unitLabel || '—'}
            </span>
          );
        },
        size: 145,
      },
      {
        id: 'locationOrCustodian',
        accessorFn: (row) => getAssetLocationOrCustodian(row),
        header: ({ column }) => (
          <DataGridColumnHeader title="Location / Custodian" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const val = getAssetLocationOrCustodian(row.original);
          return (
            <span
              title={val || '—'}
              className="text-xs text-gray-700 font-medium block truncate"
            >
              {val || '—'}
            </span>
          );
        },
        size: 160,
      },
      {
        id: 'quantity',
        accessorFn: (row) => Number(row.quantity ?? 1),
        header: ({ column }) => (
          <DataGridColumnHeader title="Qty" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-800 block">
            {Math.max(1, Number(row.original.quantity ?? 1))}
          </span>
        ),
        size: 70,
      },
      {
        id: 'lastPrintedDate',
        accessorFn: (row) => row.lastPrintedDate ?? '',
        header: ({ column }) => (
          <DataGridColumnHeader title="Last Printed Date" column={column} className="text-[11px]! whitespace-nowrap" />
        ),
        cell: ({ row }) =>
          row.original.lastPrintedDate ? (
            <span
              title={row.original.lastPrintedDate}
              className="text-xs font-medium text-gray-800 whitespace-nowrap block truncate"
            >
              {row.original.lastPrintedDate}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-gray-400 whitespace-nowrap">
              Not Printed
            </span>
          ),
        size: 160,
      },
      {
        id: 'actions',
        header: () => (
          <span className="text-[11px] font-bold text-[#43474F] uppercase tracking-wide whitespace-nowrap">
            Actions
          </span>
        ),
        cell: ({ row }) => {
          const r = row.original;
          const logs = Array.isArray(r.printLogs) ? r.printLogs : [];
          const hasHistory = Boolean(r.lastPrintedDate) || logs.length > 0;
          return (
            <div className="flex items-center justify-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() =>
                  openPreviewForRows([r], 'Asset QR Label Preview', { allowPrint: false })
                }
                title="Preview QR Label"
                className="p-1.5 text-gray-500 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer bg-transparent border-0"
              >
                <Eye size={16} />
              </button>
              <button
                type="button"
                onClick={() => setHistoryAsset(r)}
                title={hasHistory ? 'View Print History' : 'No print history yet'}
                className={`p-1.5 rounded-lg transition cursor-pointer bg-transparent border-0 ${
                  hasHistory
                    ? 'text-[#084E92] hover:bg-blue-50'
                    : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                }`}
              >
                <History size={16} />
              </button>
            </div>
          );
        },
        size: 88,
        enableSorting: false,
      },
    ],
    [
      allFilteredSelected,
      someFilteredSelected,
      filteredRows.length,
      toggleAllFiltered,
      selectedRowKeys,
      toggleRow,
      pagination.pageIndex,
      pagination.pageSize,
      openPreviewForRows,
    ]
  );

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Export Assets QR" />;
  }

  return (
    <>
      <style>{`
    @media print {
        @page {
            /* Exact 4in width (2 labels x 2in) by 1in height - 0 gap, 0 margin */
            size: 4in 1in;
            margin: 0;
        }
        html, body {
            width: 4in !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        #root {
            display: none !important;
        }
        .qr-print-area {
            display: block !important;
            width: 4in !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            box-sizing: border-box !important;
        }
        .qr-print-page {
            display: flex !important;
            flex-direction: row !important;
            width: 4in !important;
            height: 1in !important;
            min-height: 1in !important;
            max-height: 1in !important;
            margin: 0 !important;
            padding: 0 !important;
            box-sizing: border-box !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            break-after: page !important;
            page-break-after: always !important;
            overflow: hidden !important;
        }
        .qr-print-page:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
        }
        .asset-label {
            display: flex !important;
            align-items: center !important;
            width: 2in !important;
            height: 1in !important;
            min-width: 2in !important;
            min-height: 1in !important;
            max-width: 2in !important;
            max-height: 1in !important;
            margin: 0 !important;
            padding: 0.08in 0.04in !important;
            box-sizing: border-box !important;
            border: 1px solid #cbd5e1 !important;
            border-radius: 6px !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            overflow: hidden !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
        }
        .asset-label * {
            color: #000000 !important;
        }

        /* Prevent double border in the middle where the two labels meet */
        .asset-label + .asset-label {
            border-left: none !important;
        }
        .asset-label svg {
            width: 0.75in !important;
            height: 0.75in !important;
            flex-shrink: 0 !important;
        }
    }
`}</style>

      <div className="print:hidden">
        <Container>
          <div className="pt-2 pb-6 mx-auto space-y-4">
            <PageHeader
              title="Export Assets QR"
              actions={
                <div className="flex items-center gap-2.5 flex-wrap">
                  {selectedRowsList.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] bg-emerald-50 px-3 py-1.5 border border-[#BBF7D0] rounded-full">
                      <CheckCircle2 size={14} />
                      {selectedRowsList.length} Asset{selectedRowsList.length === 1 ? '' : 's'} ({totalSelectedLabelsCount} Label{totalSelectedLabelsCount === 1 ? '' : 's'})
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={totalSelectedLabelsCount === 0 || generatingQrs}
                    onClick={() =>
                      openPreviewForRows(selectedRowsList, 'Selected Assets QR Preview', {
                        allowPrint: true,
                      })
                    }
                    className="h-10 cursor-pointer bg-[#084E92] text-white rounded-xl px-4 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold hover:bg-[#073e77] transition disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                  >
                    <QrCode size={16} />
                    {generatingQrs
                      ? 'Generating QRs...'
                      : `Preview & Export (${totalSelectedLabelsCount})`}
                  </button>
                </div>
              }
            />

            {/* Filters Panel (no outer border container to avoid double borders) */}
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {/* 1. Company Filter */}
                {isGroupUser && (
                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                      Company
                    </label>
                    <SearchableSelect
                      name="company"
                      value={company}
                      disabled={loadingCompanies || generatingQrs}
                      onChange={(e) => handleCompanyChange(e.target.value)}
                      options={companyOptions}
                      placeholder={loadingCompanies ? 'Loading companies...' : 'Select Company'}
                      isClearable={true}
                    />
                  </div>
                )}

                {/* 2. Outlet Filter (Multi-Select) */}
                {!isOutletUser && (
                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                      Unit
                    </label>
                    <MultiSelectFilter
                      options={outletOptions}
                      selected={outletsSelected}
                      disabled={(isGroupUser && !company) || loadingOutlets || generatingQrs}
                      loading={loadingOutlets}
                      onChange={(vals) => {
                        setOutletsSelected(vals);
                        setCustodianValues([]);
                        setSelectedUsersMap({});
                        resetTableSelection();
                      }}
                      placeholder={
                        isGroupUser && !company ? 'Select Company first' : 'Select Unit'
                      }
                      loadingPlaceholder="Loading units..."
                      allLabel="All Units"
                      allSelectedLabel={`All Units (${outletOptions.length})`}
                      emptyText="No units found."
                      fallbackLabelPrefix="Unit"
                      className="min-h-10 rounded-xl"
                    />
                  </div>
                )}

                {/* 3. Sub-Outlet Location Filter (Multi-Select) */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Location
                  </label>
                  <MultiSelectFilter
                    options={locationOptions}
                    selected={locationsSelected}
                    disabled={outletsSelected.length === 0 || loadingLocations || generatingQrs}
                    loading={loadingLocations}
                    onChange={(vals) => {
                      setLocationsSelected(vals);
                      resetTableSelection();
                    }}
                    placeholder={
                      outletsSelected.length === 0 ? 'Select Unit first' : 'Select Location'
                    }
                    loadingPlaceholder="Loading locations..."
                    allLabel="All Locations"
                    allSelectedLabel={`All Locations (${locationOptions.length})`}
                    emptyText="No locations found."
                    fallbackLabelPrefix="Location"
                    className="min-h-10 rounded-xl"
                  />
                </div>

                {/* 4. Custodian Type Filter */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Custodian Type
                  </label>
                  <SearchableSelect
                    name="custodianType"
                    value={custodianType}
                    disabled={generatingQrs}
                    onChange={(e) => {
                      setCustodianType(e.target.value);
                      setCustodianValues([]);
                      setSelectedUsersMap({});
                      setUserSearch('');
                      userSearchRef.current = '';
                      resetTableSelection();
                    }}
                    options={CUSTODIAN_TYPE_OPTIONS}
                    placeholder="Select Custodian Type"
                    isClearable={true}
                  />
                </div>

                {/* 5. Custodian Value Filter (Multi-Select) */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    {custodianType === 'DEPT'
                      ? 'Department'
                      : custodianType === 'USER'
                        ? 'User'
                        : 'Custodian'}
                  </label>
                  {custodianType === 'DEPT' ? (
                    <MultiSelectFilter
                      options={departmentOptions}
                      selected={custodianValues}
                      disabled={loadingDepartments || generatingQrs}
                      loading={loadingDepartments}
                      onChange={(vals) => {
                        setCustodianValues(vals);
                        resetTableSelection();
                      }}
                      placeholder="Select Department"
                      loadingPlaceholder="Loading departments..."
                      allLabel="All Departments"
                      allSelectedLabel={`All Departments (${departmentOptions.length})`}
                      emptyText="No departments found."
                      fallbackLabelPrefix="Department"
                      className="min-h-10 rounded-xl"
                    />
                  ) : custodianType === 'USER' ? (
                    <MultiSelectFilter
                      options={userOptions}
                      selected={custodianValues}
                      disabled={
                        (loadingUsers && userOptions.length === 0 && !userSearch) || generatingQrs
                      }
                      loading={loadingUsers}
                      hasMore={hasMoreUsers}
                      loadingMore={loadingUsersMore}
                      onLoadMore={handleLoadMoreUsers}
                      onSearch={handleUserSearch}
                      onChange={(vals) => {
                        setCustodianValues(vals);
                        setSelectedUsersMap((prev) => {
                          const next = {};
                          const optMap = new Map(userOptions.map((u) => [String(u.value), u]));
                          vals.forEach((v) => {
                            const key = String(v);
                            if (optMap.has(key)) next[key] = optMap.get(key);
                            else if (prev[key]) next[key] = prev[key];
                          });
                          return next;
                        });
                        resetTableSelection();
                      }}
                      resolveFallbackName={(id) => selectedUsersMap[String(id)]?.label || ''}
                      placeholder="Select User"
                      loadingPlaceholder="Loading users..."
                      allLabel="All Users"
                      allSelectedLabel={`All Users (${userOptions.length})`}
                      emptyText="No users found."
                      fallbackLabelPrefix="User"
                      className="min-h-10 rounded-xl"
                    />
                  ) : (
                    <MultiSelectFilter
                      options={[]}
                      selected={[]}
                      disabled={true}
                      onChange={() => {}}
                      placeholder="Select Custodian Type first"
                      className="min-h-10 rounded-xl"
                    />
                  )}
                </div>

                {/* 6. Assets Category Filter (Multi-Select) */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Asset Category
                  </label>
                  <MultiSelectFilter
                    options={categoryOptions}
                    selected={categoryIds}
                    disabled={loadingCategories || generatingQrs}
                    loading={loadingCategories}
                    onChange={(vals) => {
                      setCategoryIds(vals);
                      resetTableSelection();
                    }}
                    placeholder="Select Category"
                    loadingPlaceholder="Loading categories..."
                    allLabel="All Categories"
                    allSelectedLabel={`All Categories (${categoryOptions.length})`}
                    emptyText="No categories found."
                    fallbackLabelPrefix="Category"
                    className="min-h-10 rounded-xl"
                  />
                </div>

                {/* 7. Assets Brand Filter (Multi-Select) */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Asset Brand
                  </label>
                  <MultiSelectFilter
                    options={brandOptions}
                    selected={brandIds}
                    disabled={loadingBrands || generatingQrs}
                    loading={loadingBrands}
                    onChange={(vals) => {
                      setBrandIds(vals);
                      resetTableSelection();
                    }}
                    placeholder="Select Brand"
                    loadingPlaceholder="Loading brands..."
                    allLabel="All Brands"
                    allSelectedLabel={`All Brands (${brandOptions.length})`}
                    emptyText="No brands found."
                    fallbackLabelPrefix="Brand"
                    className="min-h-10 rounded-xl"
                  />
                </div>

                {/* 8. Print Status Filter */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Print Status
                  </label>
                  <SearchableSelect
                    name="printStatus"
                    value={printStatus}
                    disabled={generatingQrs}
                    onChange={(e) => {
                      setPrintStatus(e.target.value || 'ALL');
                      resetTableSelection();
                    }}
                    options={PRINT_STATUS_OPTIONS}
                    placeholder="All Assets"
                    isClearable={false}
                  />
                </div>

                {/* 9. Assets Multi-Select Filter */}
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1.5 block">
                    Select Assets
                  </label>
                  <AssetMultiSelect
                    options={assetSelectOptions}
                    selected={pickedAssets}
                    onChange={setPickedAssets}
                    loading={assetsLoading}
                    disabled={assetsLoading || generatingQrs}
                  />
                </div>
              </div>

              {/* Search + Reset row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="flex-1 min-w-[220px]">
                  <SearchBar
                    isStandalone={false}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onClear={() => setSearchQuery('')}
                    placeholder="Search by asset name, code, unit, location, category..."
                  />
                </div>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  disabled={generatingQrs}
                  className="h-10 px-3.5 rounded-xl border border-[#C3C6D1] bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  Reset Filters
                </button>
              </div>
            </div>

            {/* Tabular Assets DataGrid */}
            <div className="w-full border border-[#E7EAF0] rounded-2xl overflow-hidden bg-white">
              {assetsLoading && hasDisplayFilter ? (
                <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
                  <Loader2 size={16} className="animate-spin text-[#084E92]" />
                  Loading assets…
                </div>
              ) : !hasDisplayFilter ? (
                <div className="py-16 px-4 text-center space-y-1">
                  <p className="text-sm font-semibold text-gray-700">No assets selected yet</p>
                  <p className="text-xs text-gray-400">
                    Select Location, Custodian, Category, Brand, Print Status, or use Select Assets above to load assets.
                  </p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="py-16 px-4 text-center space-y-1">
                  <p className="text-sm font-semibold text-gray-700">No assets to display</p>
                  <p className="text-xs text-gray-400">
                    Select a Unit or adjust your filters above to load assigned assets for QR export.
                  </p>
                </div>
              ) : (
                <DataGrid
                  table={table}
                  recordCount={filteredRows.length}
                  className="w-full"
                  tableLayout={{
                    dense: true,
                    width: 'auto',
                    cellBorder: true,
                    headerBorder: true,
                    rowBorder: true,
                  }}
                  tableClassNames={{
                    headerRow: '[&>th]:px-2',
                    bodyRow: '[&>td]:px-2',
                  }}
                >
                  <Card className="border-0 rounded-none w-full shadow-none">
                    <CardTable className="w-full overflow-x-auto">
                      <DataGridTable />
                    </CardTable>
                    <CardFooter className="bg-[#F9FAFC]">
                      <DataGridPagination />
                    </CardFooter>
                  </Card>
                </DataGrid>
              )}
            </div>
          </div>
        </Container>
      </div>

      {/* Preview Modal Before Exporting / Printing Assets */}
      {previewState.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 print:hidden animate-in fade-in duration-150"
          onClick={closePreviewModal}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-[#E5E7EB] w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Preview Modal Header */}
            <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#E2E8F099] shrink-0">
              <div>
                <h2 className="text-base font-bold text-[#1B1B1F]">{previewState.title}</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {previewPrintableItems.length} label{previewPrintableItems.length === 1 ? '' : 's'} across{' '}
                  {previewState.rows.length} asset{previewState.rows.length === 1 ? '' : 's'}
                  {previewState.allowPrint ? ' ready for QR export.' : '.'}
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {previewState.allowPrint && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] bg-emerald-50 px-3 py-1 border border-[#BBF7D0] rounded-full">
                    <CheckCircle2 size={14} />
                    Ready to Print
                  </span>
                )}
                <button
                  type="button"
                  disabled={generatingQrs}
                  onClick={closePreviewModal}
                  className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition cursor-pointer disabled:opacity-50"
                  aria-label="Close preview"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Preview Modal Body — Preserves all details from original right-side QR preview */}
            <div className="p-5 flex-1 min-h-0 overflow-y-auto bg-[#F8FAFC]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {previewPrintableItems.map((a, index) => {
                  const unitLabel = getUnitDisplayName(a);
                  const locOrCustodian = getAssetLocationOrCustodian(a);
                  return (
                    <div
                      key={`${a.rowKey}-${a.printIndex}-${index}`}
                      className="relative bg-white flex items-center gap-3 border border-[#E5E7EB] rounded-xl p-3.5 shadow-2xs"
                    >
                      {/* Top-Right Logo */}
                      <img
                        className="absolute top-3 right-3 w-5 h-5 rounded-full shrink-0 object-cover"
                        src={toAbsoluteUrl('/media/app/jaiswal-group-logo.png')}
                        alt="Jaiswal Group"
                      />

                      <div className="w-16 h-16 shrink-0 rounded-lg p-1.5 border border-[#E2E8F0] flex items-center justify-center overflow-hidden bg-white">
                        <QRCode value={getAssetQRValue(a)} size={48} level="M" />
                      </div>

                      <div className="min-w-0 flex-1 pr-6">
                        <p className="text-xs font-semibold text-gray-700 mb-0.5">Jaiswal Group</p>
                        {unitLabel ? (
                          <p className="text-xs text-gray-600 uppercase mb-0.5 truncate" title={unitLabel}>
                            {unitLabel}
                          </p>
                        ) : null}
                        {locOrCustodian ? (
                          <p className="text-xs text-gray-600 capitalize mb-0.5 truncate" title={locOrCustodian}>
                            {locOrCustodian}
                          </p>
                        ) : null}
                        {a.categoryName ? (
                          <p className="text-xs text-gray-600 capitalize mb-0.5 truncate" title={a.categoryName}>
                            {a.categoryName}
                          </p>
                        ) : null}
                        <p className="text-sm font-semibold text-[#1B1B1F] capitalize truncate mb-1" title={toTitleCase(a.name) || '-'}>
                          {toTitleCase(a.name) || '-'}
                        </p>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="bg-[#F1F5F9] text-[#64748B] font-bold tracking-wide px-1.5 py-0.5 rounded text-xs font-mono">
                            {a.code || '-'}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            Last Printed:{' '}
                            <strong className="text-gray-700">
                              {a.lastPrintedDate || 'Not Printed'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Preview Modal Footer */}
            <div className="px-6 py-4 border-t border-[#E2E8F099] bg-white flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                disabled={generatingQrs}
                onClick={closePreviewModal}
                className="h-10 px-4 rounded-xl border border-[#C3C6D1] bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                {previewState.allowPrint ? 'Cancel' : 'Close'}
              </button>
              {previewState.allowPrint && (
                <button
                  type="button"
                  disabled={previewPrintableItems.length === 0 || generatingQrs}
                  onClick={() => handlePrintLabels(previewState.rows)}
                  className="h-10 px-5 rounded-xl bg-[#084E92] hover:bg-[#073e77] text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                >
                  <Printer size={15} />
                  {generatingQrs
                    ? 'Generating QRs...'
                    : `Print Labels (${previewPrintableItems.length})`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Individual Asset Print History Modal */}
      {historyAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 print:hidden animate-in fade-in duration-150"
          onClick={() => setHistoryAsset(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-[#E5E7EB] w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                  <Clock size={17} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Print History — {historyAsset.code || `AST-${historyAsset.id}`}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {toTitleCase(historyAsset.name) || '—'}
                    {getUnitDisplayName(historyAsset) ? ` • ${getUnitDisplayName(historyAsset)}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryAsset(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer shrink-0"
                aria-label="Close print history"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-3">
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
                <span className="font-medium text-slate-600">Last Printed Date</span>
                <span className="font-bold text-[#084E92]">
                  {historyAsset.lastPrintedDate || 'Not Printed'}
                </span>
              </div>

              {Array.isArray(historyAsset.printLogs) && historyAsset.printLogs.length > 0 ? (
                <div className="space-y-2">
                  {historyAsset.printLogs.map((log, logIdx) => {
                    const logDate =
                      log.printedAt ||
                      log.printedDate ||
                      log.lastPrintedDate ||
                      log.createdAt ||
                      '—';
                    const logBy =
                      log.printedByName ||
                      log.createdByName ||
                      log.userName ||
                      (log.printedBy ? `User #${log.printedBy}` : '—');
                    return (
                      <div
                        key={log.id ?? logIdx}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">{logDate}</span>
                          {log.qty != null && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#084E92] font-semibold text-[11px]">
                              Qty: {log.qty}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Printed By: <span className="font-medium text-slate-700">{logBy}</span>
                        </div>
                        {log.remarks && (
                          <div className="text-[11px] text-slate-400">
                            Remarks: {log.remarks}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  {historyAsset.lastPrintedDate
                    ? `Last printed on ${historyAsset.lastPrintedDate}.`
                    : 'No print history recorded for this asset yet.'}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setHistoryAsset(null)}
                className="h-9 px-4 rounded-xl border border-[#C3C6D1] bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedAssetForView && (
        <>
          <div
            className="fixed inset-0 bg-black/40 z-40 backdrop-blur-sm print:hidden"
            onClick={() => setSelectedAssetForView(null)}
          />
          <div className="fixed right-0 top-0 h-screen w-100 bg-white z-50 print:hidden">
            <AssetPreviewDetail
              asset={selectedAssetForView}
              onClose={() => setSelectedAssetForView(null)}
            />
          </div>
        </>
      )}

      {isPrinting &&
        createPortal(
          <div className="qr-print-area hidden print:block">
            {chunkIntoPairs(generatedPrintItems).map((pair, pageIndex) => (
              <div key={`print-page-${pageIndex}`} className="qr-print-page">
                {pair.map((a, itemIndex) => (
                  <AssetLabel
                    key={`print-${a.rowKey}-${a.printIndex}-${itemIndex}`}
                    asset={a}
                    qrSize={60}
                  />
                ))}
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};

export default ExportAssetsQR;
