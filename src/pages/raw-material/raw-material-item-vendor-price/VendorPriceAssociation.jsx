import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Container } from '@/components/common/container';
import {
    ChevronDown,
    Trash2,
    X,
    AlertCircle,
    Check,
    Save,
    ArrowLeft,
} from 'lucide-react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    getAllActiveVendors,
    getAllRawMaterialCategory,
    getAllSubCategoryByCategoryId,
    getRawMaterialById,
    saveBulkVendorPrice,
    approveVendorPricing,
    rejectVendorPricing,
    getAllRawMaterialItems,
    getVendorOutletMappingByVendorId,
    getAllVendorPriceConfigurations,
} from '../../../services/apiServices';
import { filterActiveApprovedVendors } from '../../vendors/vendorHelper';
import { useOrgScope } from '../../../hooks/useOrgScope';
import { getUserIdFromToken } from '../../../utils/auth';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
    extractRawMaterialPage,
    mergePaginatedItems,
    RAW_MATERIAL_PAGE_SIZE,
    RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import { formatRemarks } from '@/utils/textUtils';
import BrandDropdown, { readBrandId, readBrandName, toBrandIdPayload } from '@/components/common/BrandDropdown';

const formatDateForBackend = (dateStr) => {
    if (!dateStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const [year, month, day] = dateStr.split('-');
        return `${day}/${month}/${year}`;
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) return dateStr;
    return '';
};

const formatDateToInputValue = (dateStr) => {
    if (!dateStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const parts = dateStr.split(/[-/]/);
    if (parts.length !== 3) return '';
    const [day, month, year] = parts;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const generateRowId = (seed) =>
    `${seed}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const blurOnWheel = (e) => e.currentTarget.blur();

const isRowPending = (row) =>
    String(row.initialStatus || row.status).toUpperCase() === 'PENDING';

const STATUS_STYLES = {
    PENDING: { label: 'Pending', className: 'text-yellow-700' },
    APPROVED: { label: 'Approved', className: 'text-green-700' },
    REJECTED: { label: 'Rejected', className: 'text-red-700' },
};

const StatusBadge = ({ status }) => {
    const key = String(status || 'PENDING').toUpperCase();
    const style = STATUS_STYLES[key] || STATUS_STYLES.PENDING;
    return (
        <span className={`inline-flex items-center rounded-full  text-xs font-medium whitespace-nowrap ${style.className}`}>
            {style.label}
        </span>
    );
};

const APPROVAL_STATUS_OPTIONS = [
    { value: 'PENDING', label: 'Pending' },
    { value: 'APPROVED', label: 'Approve' },
    { value: 'REJECTED', label: 'Reject' },
];

const StatusSelect = ({ status, onChange }) => (
    <Select value={String(status || 'PENDING').toUpperCase()} onValueChange={onChange}>
        <SelectTrigger className="h-8 w-28 border-[#C3C6D1] rounded-md text-xs font-medium bg-white">
            <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
            {APPROVAL_STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                </SelectItem>
            ))}
        </SelectContent>
    </Select>
);

const isValidPricingEntry = (status) => {
    const normStatus = String(status || 'PENDING').trim().toUpperCase();
    return normStatus !== 'APPROVED';
};

const TableOutletMultiSelect = ({
    options = [],
    selected = [],
    onChange,
    onClose,
    disabled = false,
    error = false,
}) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const inputRef = useRef(null);

    const filteredOptions = useMemo(() => {
        const term = query.trim().toLowerCase();
        if (!term) return options;
        return options.filter((o) => (o.name ?? '').toLowerCase().includes(term));
    }, [options, query]);

    const isSelected = (id) => selected.includes(String(id));

    const toggleOption = (id) => {
        const strId = String(id);
        if (isSelected(strId)) {
            onChange(selected.filter((s) => s !== strId));
        } else {
            onChange([...selected, strId]);
        }
    };

    const isAllSelected = options.length > 0 && selected.length === options.length;

    const toggleSelectAll = () => {
        if (isAllSelected) {
            onChange([]);
        } else {
            onChange(options.map((o) => String(o.id)));
        }
    };

    const handleOpenChange = (nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
            setQuery('');
            if (onClose) onClose();
        }
    };

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <div
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    className={`min-h-9 w-full min-w-0 border rounded-lg px-2 py-1 flex items-center justify-between gap-1.5 transition-all ${disabled
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed pointer-events-none'
                        : 'bg-white cursor-pointer hover:border-[#00376C] focus-within:border-[#00376C]'
                        } ${error ? 'border-red-500! bg-red-50/20' : 'border-[#C3C6D1]'}`}
                >
                    <div className="flex flex-1 flex-wrap items-center gap-1 min-w-0">
                        {selected.length > 2 ? (
                            <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-[11px] font-semibold px-2 py-0.5 rounded-md">
                                {isAllSelected
                                    ? `All Units (${options.length})`
                                    : `Selected Units (${selected.length})`}
                                {!disabled && (
                                    <X
                                        size={11}
                                        className="cursor-pointer hover:text-red-500 ml-1"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onChange([]);
                                        }}
                                    />
                                )}
                            </span>
                        ) : (
                            selected.map((selectedId) => {
                                const unitObj = options.find((o) => String(o.id) === String(selectedId));
                                const unitName = unitObj?.name || `Unit #${selectedId}`;

                                return (
                                    <span
                                        key={selectedId}
                                        className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-[11px] font-medium px-1.5 py-0.5 rounded-md max-w-full"
                                    >
                                        <span className="truncate max-w-36" title={unitName}>{unitName}</span>
                                        {!disabled && (
                                            <X
                                                size={11}
                                                className="cursor-pointer hover:text-red-500 shrink-0"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onChange(selected.filter((s) => s !== String(selectedId)));
                                                }}
                                            />
                                        )}
                                    </span>
                                );
                            })
                        )}

                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            disabled={disabled}
                            placeholder={
                                options.length === 0
                                    ? 'No mapped unit'
                                    : selected.length === 0
                                        ? 'Select or search unit...'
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
                            className={`flex-1 bg-transparent text-xs text-gray-800 outline-none border-none p-0.5 placeholder:text-gray-400 cursor-text ${selected.length === 0 ? 'min-w-20' : 'min-w-4'}`}
                        />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                        {selected.length > 0 && !disabled && (
                            <X
                                size={13}
                                className="text-gray-400 hover:text-red-500 cursor-pointer"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onChange([]);
                                    setQuery('');
                                }}
                            />
                        )}
                        <ChevronDown
                            size={14}
                            className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
                        />
                    </div>
                </div>
            </PopoverTrigger>

            <PopoverContent
                align="start"
                sideOffset={4}
                onOpenAutoFocus={(e) => e.preventDefault()}
                className="p-1 w-(--radix-popover-trigger-width) min-w-60 max-h-60 overflow-y-auto bg-white border border-[#C3C6D1] rounded-lg shadow-xl z-50 text-xs"
            >
                {filteredOptions.length === 0 ? (
                    <p className="px-3 py-2 text-gray-400 text-center">
                        {options.length === 0 ? 'No mapped units available for you.' : 'No units found.'}
                    </p>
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
                                All Units ({options.length})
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
                                    onChange={() => toggleOption(opt.id)}
                                    className="accent-[#00376C] rounded"
                                />
                                <span className="truncate">{opt.name}</span>
                            </label>
                        ))}
                    </>
                )}
            </PopoverContent>
        </Popover>
    );
};

const extractRowsFromMaterial = (item, isApproval, isView, appVendorId, appConfigId, targetStatusFilter, targetOutletIds) => {
    const rows = [];
    const vendorList = Array.isArray(item.vendorPriceConfigs)
        ? item.vendorPriceConfigs
        : Array.isArray(item.suppliers)
            ? item.suppliers
            : Array.isArray(item)
                ? item
                : [];

    const materialId = String(item.id || item.rawMaterialId || '');
    const materialName = item.nameEnglish || item.name || item.rawMaterialNameEnglish || `Material #${materialId}`;

    vendorList.forEach((s, configIdx) => {
        const sId = String(s.vendorId ?? s.supplierId ?? s.id);
        const configId = String(s.id ?? '');
        const vendorName = s.vendorName || s.fullName || s.name || 'Unknown Supplier';

        if (isApproval || isView) {
            if (appVendorId && sId !== appVendorId) return;
            if (appConfigId && configId && configId !== appConfigId) return;
        }

        const outletPrices = Array.isArray(s.outletPrices) ? s.outletPrices : [];

        if (outletPrices.length > 0) {
            outletPrices.forEach((op, opIdx) => {
                const outletOrgId = String(op.organizationId ?? op.outletId ?? '');
                const backendOutletName = op.organizationName || op.outletName || '';
                const status = String(op.status || s.status || 'PENDING').trim().toUpperCase();
                const from = op.fromDate || s.fromDate || s.from || '';
                const to = op.toDate || s.toDate || s.to || '';
                const price = op.price != null ? op.price : s.price ?? '';
                const remarks = op.remarks || s.remarks || '';

                if (targetStatusFilter && status !== targetStatusFilter) {
                    return;
                }

                if ((isApproval || isView) && targetOutletIds && targetOutletIds.size > 0) {
                    if (!targetOutletIds.has(outletOrgId)) {
                        return;
                    }
                }

                if (!isApproval && !isView && !isValidPricingEntry(status, from, to, price)) {
                    return;
                }

                const formattedFrom = formatDateToInputValue(from);
                const formattedTo = formatDateToInputValue(to);
                rows.push({
                    id: s.id || 0,
                    outletPriceId: op.id || 0,
                    rowId: generateRowId(`srv-${s.id}-${op.id ?? opIdx}`),
                    rawMaterialId: materialId || String(s.rawMaterialId || ''),
                    rawMaterialName: materialName || s.rawMaterialNameEnglish || '',
                    supplierId: sId,
                    name: vendorName,
                    brandId: readBrandId(op.brandId != null ? op : s),
                    brandName: readBrandName(op.brandId != null ? op : s),
                    outletIds: outletOrgId ? [outletOrgId] : [],
                    outletNames: backendOutletName ? [backendOutletName] : [],
                    outletPricing: outletOrgId
                        ? {
                            [outletOrgId]: {
                                outletPriceId: op.id || 0,
                                from: formattedFrom,
                                to: formattedTo,
                                price: price,
                                status: status,
                                remarks: remarks,
                            },
                        }
                        : {},
                    initialStatus: status,
                    status: status,
                    rejectReason: remarks,
                    remarks: remarks,
                    from: formattedFrom,
                    to: formattedTo,
                    price: price,
                    bulkFrom: '',
                    bulkTo: '',
                    bulkPrice: '',
                    isExistingMapping: true,
                });
            });
        } else {
            const outletIds = s.organizationId != null
                ? [String(s.organizationId)]
                : s.outletId != null
                    ? [String(s.outletId)]
                    : [];
            const fallbackName = s.organizationName || s.outletName || '';
            const status = String(s.status || 'PENDING').trim().toUpperCase();
            const from = s.fromDate || s.from || '';
            const to = s.toDate || s.to || '';
            const price = s.price ?? '';
            const remarks = s.remarks || '';

            if (targetStatusFilter && status !== targetStatusFilter) {
                return;
            }

            if ((isApproval || isView) && targetOutletIds && targetOutletIds.size > 0) {
                const hasMatchingOutlet = outletIds.some((id) => targetOutletIds.has(String(id)));
                if (!hasMatchingOutlet) {
                    return;
                }
            }

            if (!isApproval && !isView && !isValidPricingEntry(status, from, to, price)) {
                return;
            }

            const formattedFrom = formatDateToInputValue(from);
            const formattedTo = formatDateToInputValue(to);
            rows.push({
                id: s.id || 0,
                outletPriceId: 0,
                rowId: generateRowId(`srv-${s.id ?? configIdx}`),
                rawMaterialId: materialId || String(s.rawMaterialId || ''),
                rawMaterialName: materialName || s.rawMaterialNameEnglish || '',
                supplierId: sId,
                name: vendorName,
                brandId: readBrandId(s),
                brandName: readBrandName(s),
                outletIds,
                outletNames: fallbackName ? [fallbackName] : [],
                outletPricing: outletIds.reduce((acc, oid) => {
                    acc[String(oid)] = {
                        outletPriceId: 0,
                        from: formattedFrom,
                        to: formattedTo,
                        price: price,
                        status: status,
                        remarks: remarks,
                    };
                    return acc;
                }, {}),
                initialStatus: status,
                status: status,
                rejectReason: remarks,
                remarks: remarks,
                from: formattedFrom,
                to: formattedTo,
                price: price,
                bulkFrom: '',
                bulkTo: '',
                bulkPrice: '',
                isExistingMapping: true,
            });
        }
    });

    return rows;
};

const VendorPriceAssociation = () => {
    const { canView } = usePagePermissions('Vendor Price Association');
    const navigate = useNavigate();
    const location = useLocation();
    const { id: paramMaterialId } = useParams();

    const isViewOnly = location.pathname.includes('/view/');
    const isApprovalMode = location.pathname.includes('/approve/');

    const approvalVendorId = location.state?.vendorId != null ? String(location.state.vendorId) : '';
    const approvalConfigId = location.state?.configId != null ? String(location.state.configId) : '';
    const stateStatus = location.state?.status != null ? String(location.state.status).toUpperCase() : '';

    const targetStatusFilter = useMemo(() => {
        if (stateStatus === 'APPROVED' || stateStatus === 'REJECTED') {
            return stateStatus;
        }
        return '';
    }, [stateStatus]);

    const passedOutletIds = useMemo(() => {
        const ids = location.state?.outletIds;
        if (Array.isArray(ids) && ids.length > 0) {
            return new Set(ids.map(String));
        }
        return null;
    }, [location.state?.outletIds]);

    const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
    const [selectedSubCategoryIds, setSelectedSubCategoryIds] = useState([]);
    const [selectedMaterialIds, setSelectedMaterialIds] = useState([]);

    const [categories, setCategories] = useState([]);
    const [subCategories, setSubCategories] = useState([]);
    const [loadingCategories, setLoadingCategories] = useState(false);
    const [loadingSubCategories, setLoadingSubCategories] = useState(false);
    const [rawMaterials, setRawMaterials] = useState([]);
    const [materialPage, setMaterialPage] = useState(1);
    const [hasMoreMaterials, setHasMoreMaterials] = useState(false);
    const [loadingMoreMaterials, setLoadingMoreMaterials] = useState(false);
    const [materialSearch, setMaterialSearch] = useState('');
    const loadingMoreMaterialsRef = useRef(false);
    const materialCategoryKeyRef = useRef('');
    const materialSearchRef = useRef('');
    const materialSearchTimerRef = useRef(null);
    const [loadingMaterials, setLoadingMaterials] = useState(false);
    const [materialError, setMaterialError] = useState('');

    const [supplierOptions, setSupplierOptions] = useState([]);
    const [supplierRows, setSupplierRows] = useState([]);
    const [supplierSearch, setSupplierSearch] = useState('');
    const [supplierDropdownOpen, setSupplierDropdownOpen] = useState(false);
    const [supplierErrors, setSupplierErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);

    const vendorOutletCacheRef = useRef(new Map());
    const [, setMappingVersion] = useState(0);

    const cachedMaterialsRef = useRef(new Map());

    const {
        loading: outletsLoading,
        isOutletUser,
        isCompanyUser,
        units: outlets,
        effectiveOutletId,
    } = useOrgScope();

    const outletList = useMemo(() => {
        return (outlets || [])
            .filter((outlet) => String(outlet?.id).toUpperCase() !== 'ALL')
            .map((outlet) => ({
                id: String(outlet.id),
                name: outlet.code ? `${outlet.name} (${outlet.code})` : outlet.name,
            }));
    }, [outlets]);

    const outletUserOutletId = isOutletUser ? String(effectiveOutletId ?? '') : '';

    const userAccessibleOutletIds = useMemo(() => {
        if (isOutletUser && outletUserOutletId) {
            return new Set([String(outletUserOutletId)]);
        }
        if (isCompanyUser && Array.isArray(outlets) && outlets.length > 0) {
            const valid = outlets
                .filter((o) => o?.id != null && String(o.id).toUpperCase() !== 'ALL')
                .map((o) => String(o.id));
            if (valid.length > 0) return new Set(valid);
        }
        return null;
    }, [isOutletUser, isCompanyUser, outletUserOutletId, outlets]);

    const isVendorMappedToOutlet = (vendorId, outletId) => {
        const mappedSet = vendorOutletCacheRef.current.get(String(vendorId));
        return mappedSet ? mappedSet.has(String(outletId)) : false;
    };

    const ensureVendorOutletMappingsLoaded = async (vendorIds = []) => {
        const missingIds = vendorIds
            .map(String)
            .filter((id) => id && !vendorOutletCacheRef.current.has(id));

        if (missingIds.length === 0) return;

        try {
            const responses = await Promise.all(
                missingIds.map((vId) =>
                    getVendorOutletMappingByVendorId(vId)
                        .then((res) => ({ vId, data: res?.data?.data || res?.data || [] }))
                        .catch(() => ({ vId, data: [] }))
                )
            );

            responses.forEach(({ vId, data }) => {
                const list = Array.isArray(data) ? data : [];
                const orgIds = new Set(list.map((m) => String(m.organizationId ?? m.outletId ?? '')));
                vendorOutletCacheRef.current.set(vId, orgIds);
            });

            setMappingVersion((v) => v + 1);
        } catch (err) {
            console.error('Failed to load vendor outlet mappings:', err);
        }
    };

    useEffect(() => {
        if (isViewOnly || isApprovalMode) return;

        const initData = async () => {
            try {
                setLoadingCategories(true);
                const [catRes, vendorRes] = await Promise.all([
                    getAllRawMaterialCategory(),
                    getAllActiveVendors(),
                ]);
                const catData =
                    catRes?.data?.data?.['Raw Material Category Details'] ||
                    catRes?.data?.data ||
                    [];
                setCategories(catData.filter((i) => i.isActive === true));
                setSupplierOptions(filterActiveApprovedVendors(vendorRes?.data?.data || []));
            } catch (err) {
                console.error('Failed to load initial lookups:', err);
            } finally {
                setLoadingCategories(false);
            }
        };
        initData();
    }, [isViewOnly, isApprovalMode]);

    useEffect(() => {
        if (isViewOnly || isApprovalMode) return;
        if (selectedCategoryIds.length === 0) {
            setSubCategories([]);
            setSelectedSubCategoryIds([]);
            setLoadingSubCategories(false);
            return;
        }

        let cancelled = false;
        const loadSubs = async () => {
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
                            if (!subMap.has(key)) {
                                subMap.set(key, sub);
                            }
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
                console.error('Failed to fetch subcategories:', err);
                if (!cancelled) {
                    setSubCategories([]);
                    setSelectedSubCategoryIds([]);
                }
            } finally {
                if (!cancelled) {
                    setLoadingSubCategories(false);
                }
            }
        };
        loadSubs();
        return () => {
            cancelled = true;
        };
    }, [selectedCategoryIds, isViewOnly, isApprovalMode]);

    useEffect(() => {
        if (isViewOnly || isApprovalMode) {
            setLoadingMaterials(false);
            setHasMoreMaterials(false);
            setLoadingMoreMaterials(false);
            return;
        }

        let cancelled = false;

        if (selectedCategoryIds.length === 0) {
            materialCategoryKeyRef.current = '';
            loadingMoreMaterialsRef.current = false;
            setRawMaterials([]);
            setMaterialPage(1);
            setHasMoreMaterials(false);
            setLoadingMaterials(false);
            setLoadingMoreMaterials(false);
            return;
        }

        const categoryKey = selectedCategoryIds.map(String).join(',');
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
                const res = await getAllRawMaterialItems(
                    selectedCategoryIds,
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
                        cachedMaterialsRef.current.set(String(m.id), m);
                    }
                });

                setRawMaterials(mergePaginatedItems([], list, 1));
                setMaterialPage(1);
                setHasMoreMaterials(hasMore);
            } catch (err) {
                console.error('Failed to load raw materials:', err);
                if (!cancelled) {
                    setRawMaterials([]);
                    setHasMoreMaterials(false);
                }
            } finally {
                if (!cancelled) {
                    setLoadingMaterials(false);
                }
            }
        };

        fetchMaterials();
        return () => {
            cancelled = true;
        };
    }, [selectedCategoryIds, materialSearch, isViewOnly, isApprovalMode]);

    useEffect(() => {
        return () => {
            if (materialSearchTimerRef.current) {
                clearTimeout(materialSearchTimerRef.current);
            }
        };
    }, []);

    const handleMaterialSearch = useCallback((term) => {
        const trimmed = (term ?? '').trim();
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
        if (
            isViewOnly ||
            isApprovalMode ||
            selectedCategoryIds.length === 0 ||
            !hasMoreMaterials ||
            loadingMoreMaterialsRef.current ||
            loadingMaterials
        ) {
            return;
        }

        const requestKey = materialCategoryKeyRef.current;
        const activeSearch = materialSearchRef.current;
        const nextPage = materialPage + 1;
        loadingMoreMaterialsRef.current = true;
        setLoadingMoreMaterials(true);

        try {
            const res = await getAllRawMaterialItems(
                selectedCategoryIds,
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
                    cachedMaterialsRef.current.set(String(m.id), m);
                }
            });

            setRawMaterials((prev) => mergePaginatedItems(prev, list, nextPage));
            setMaterialPage(nextPage);
            setHasMoreMaterials(hasMore);
        } catch (err) {
            console.error('Failed to load more raw materials:', err);
        } finally {
            loadingMoreMaterialsRef.current = false;
            setLoadingMoreMaterials(false);
        }
    }, [
        isViewOnly,
        isApprovalMode,
        selectedCategoryIds,
        hasMoreMaterials,
        loadingMaterials,
        materialPage,
    ]);

    const filteredRawMaterials = useMemo(() => {
        if (isViewOnly || isApprovalMode || selectedSubCategoryIds.length === 0) {
            return rawMaterials;
        }
        const subIdSet = new Set(selectedSubCategoryIds.map(String));
        return rawMaterials.filter((m) =>
            subIdSet.has(
                String(
                    m.subCategoryId ||
                    m.rawMaterialSubCatId ||
                    m.rawMaterialSubCat?.id ||
                    m.subCategory?.id ||
                    ''
                )
            )
        );
    }, [rawMaterials, selectedSubCategoryIds, isViewOnly, isApprovalMode]);

    useEffect(() => {
        if (paramMaterialId) {
            setSelectedMaterialIds([String(paramMaterialId)]);
        }
    }, [paramMaterialId]);

    useEffect(() => {
        if (selectedMaterialIds.length === 0) {
            setSupplierRows([]);
            return;
        }

        const currentSelectedSet = new Set(selectedMaterialIds.map(String));

        const idsToFetch = Array.from(currentSelectedSet).filter(
            (id) => !cachedMaterialsRef.current.has(id)
        );

        const loadMissingMaterials = async () => {
            try {
                setMaterialError('');

                if (idsToFetch.length > 0) {
                    const responses = await Promise.all(
                        idsToFetch.map(async (id) => {
                            if (isViewOnly || isApprovalMode) {
                                try {
                                    const res = await getAllVendorPriceConfigurations({
                                        rawMaterialId: Number(id),
                                        pageSize: 100,
                                    });
                                    const configs = res?.data?.data?.vendorPriceConfigurations || [];
                                    const sample = configs[0] || {};
                                    const matName = sample.rawMaterialNameEnglish || `Material #${id}`;

                                    setRawMaterials((prev) => {
                                        if (prev.some((m) => String(m.id) === String(id))) return prev;
                                        return [...prev, { id: String(id), nameEnglish: matName }];
                                    });

                                    return {
                                        id,
                                        data: {
                                            id,
                                            nameEnglish: matName,
                                            vendorPriceConfigs: configs,
                                        },
                                    };
                                } catch (err) {
                                    console.error(`Failed to fetch vendor prices for raw material ${id}:`, err);
                                    return { id, data: null };
                                }
                            }

                            try {
                                const res = await getRawMaterialById(id);
                                return { id, data: res?.data?.data?.['Raw Material Details']?.[0] || null };
                            } catch {
                                return { id, data: null };
                            }
                        })
                    );

                    responses.forEach(({ id, data }) => {
                        if (data) {
                            cachedMaterialsRef.current.set(String(id), data);
                        }
                    });
                }

                const vendorIdsToLoad = new Set();
                currentSelectedSet.forEach((matId) => {
                    const matData = cachedMaterialsRef.current.get(matId);
                    if (!matData) return;
                    const vList = matData.vendorPriceConfigs || matData.suppliers || [];
                    vList.forEach((v) => {
                        const vId = String(v.vendorId ?? v.supplierId ?? v.id);
                        if (vId) vendorIdsToLoad.add(vId);
                    });
                });

                if (vendorIdsToLoad.size > 0) {
                    await ensureVendorOutletMappingsLoaded(Array.from(vendorIdsToLoad));
                }

                let allRows = [];
                const seenPairs = new Set();

                currentSelectedSet.forEach((matId) => {
                    const matData = cachedMaterialsRef.current.get(matId);
                    if (!matData) return;

                    const extracted = extractRowsFromMaterial(
                        matData,
                        isApprovalMode,
                        isViewOnly,
                        approvalVendorId,
                        approvalConfigId,
                        targetStatusFilter,
                        passedOutletIds
                    );

                    extracted.forEach((r) => {
                        const targetOutletId = r.outletIds[0] || '';
                        const pairKey = `${r.rawMaterialId}__${r.supplierId}__${targetOutletId}`;

                        if (!isApprovalMode && !isViewOnly && targetOutletId && seenPairs.has(pairKey)) {
                            return;
                        }
                        if (targetOutletId) seenPairs.add(pairKey);
                        allRows.push(r);
                    });
                });

                if (userAccessibleOutletIds) {
                    allRows = allRows.filter(
                        (r) =>
                            r.outletIds.length === 0 ||
                            (r.outletIds || []).some((oid) => userAccessibleOutletIds.has(String(oid)))
                    );
                }

                if (isOutletUser && outletUserOutletId) {
                    const seenVendors = new Set();
                    const deduplicated = [];
                    allRows.forEach((r) => {
                        const vKey = `${r.rawMaterialId}__${r.supplierId}`;
                        if (!seenVendors.has(vKey)) {
                            seenVendors.add(vKey);
                            const isMapped = isVendorMappedToOutlet(r.supplierId, outletUserOutletId);
                            deduplicated.push({
                                ...r,
                                outletIds: isMapped ? [String(outletUserOutletId)] : [],
                                outletNames: isMapped
                                    ? [outletList.find((o) => String(o.id) === String(outletUserOutletId))?.name || '']
                                    : [],
                                isNotMappedForUser: !isMapped,
                            });
                        }
                    });
                    allRows = deduplicated;
                } else if (!isApprovalMode && !isViewOnly) {
                    // Group multiple unit entries for the same (rawMaterialId, supplierId) into 1 parent row
                    const groupedMap = new Map();
                    allRows.forEach((r) => {
                        const groupKey = `${r.rawMaterialId}__${r.supplierId}`;
                        if (!groupedMap.has(groupKey)) {
                            groupedMap.set(groupKey, {
                                ...r,
                                outletIds: [...(r.outletIds || [])],
                                outletNames: [...(r.outletNames || [])],
                                outletPricing: { ...(r.outletPricing || {}) },
                            });
                            return;
                        }
                        const existing = groupedMap.get(groupKey);
                        if (!existing.id && r.id) existing.id = r.id;
                        (r.outletIds || []).forEach((oid, idx) => {
                            const oidStr = String(oid);
                            if (!existing.outletIds.includes(oidStr)) {
                                existing.outletIds.push(oidStr);
                                const name = r.outletNames?.[idx];
                                if (name) existing.outletNames.push(name);
                            }
                            if (r.outletPricing?.[oidStr]) {
                                existing.outletPricing[oidStr] = { ...r.outletPricing[oidStr] };
                            }
                        });
                    });
                    allRows = Array.from(groupedMap.values());
                }

                setSupplierRows(allRows);
            } catch (err) {
                console.error('Failed to load raw material details:', err);
            }
        };

        loadMissingMaterials();
    }, [
        selectedMaterialIds,
        userAccessibleOutletIds,
        isOutletUser,
        outletUserOutletId,
        outletList,
        isApprovalMode,
        isViewOnly,
        approvalVendorId,
        approvalConfigId,
        targetStatusFilter,
        passedOutletIds,
    ]);

    const isVendorAddedForSelectedMaterials = (vendorId) => {
        if (selectedMaterialIds.length === 0) return false;
        const vIdStr = String(vendorId);
        return selectedMaterialIds.every((matId) =>
            supplierRows.some(
                (r) => String(r.supplierId) === vIdStr && String(r.rawMaterialId) === String(matId)
            )
        );
    };

    const handleToggleVendor = async (supplierId) => {
        if (isViewOnly || isApprovalMode) return;
        if (selectedMaterialIds.length === 0) {
            setMaterialError('Please select at least one Raw Material first');
            setSupplierDropdownOpen(false);
            return;
        }

        const vIdStr = String(supplierId);
        const alreadyAddedAll = isVendorAddedForSelectedMaterials(vIdStr);

        if (alreadyAddedAll) {
            setSupplierRows((prev) =>
                prev.filter(
                    (r) =>
                        !(
                            String(r.supplierId) === vIdStr &&
                            selectedMaterialIds.includes(String(r.rawMaterialId)) &&
                            !r.isExistingMapping
                        )
                )
            );
            return;
        }

        await ensureVendorOutletMappingsLoaded([vIdStr]);

        setSupplierRows((prev) => {
            const newRows = [];
            const currentOutletName =
                outletList.find((o) => String(o.id) === String(outletUserOutletId))?.name || '';

            selectedMaterialIds.forEach((matId) => {
                const supplierAlreadyAdded = prev.some(
                    (r) => String(r.supplierId) === vIdStr && String(r.rawMaterialId) === String(matId)
                );
                if (supplierAlreadyAdded) return;

                const cachedData = cachedMaterialsRef.current.get(String(matId));
                const matObj = rawMaterials.find((m) => String(m.id) === String(matId)) || cachedData;
                const matName = matObj?.nameEnglish || matObj?.name || `Material #${matId}`;

                const supplier = supplierOptions.find((s) => String(s.id) === vIdStr);
                const isMappedToUserOutlet = isOutletUser && outletUserOutletId
                    ? isVendorMappedToOutlet(vIdStr, outletUserOutletId)
                    : true;

                const defaultOutletIds = isOutletUser && outletUserOutletId && isMappedToUserOutlet
                    ? [String(outletUserOutletId)]
                    : [];

                newRows.push({
                    id: 0,
                    outletPriceId: 0,
                    rowId: generateRowId(`${matId}-${vIdStr}`),
                    rawMaterialId: String(matId),
                    rawMaterialName: matName,
                    supplierId: vIdStr,
                    name: supplier?.fullName || supplier?.name || 'Unknown Supplier',
                    brandId: undefined,
                    brandName: '',
                    outletIds: defaultOutletIds,
                    outletNames: isOutletUser && currentOutletName && isMappedToUserOutlet
                        ? [currentOutletName]
                        : [],
                    outletPricing: defaultOutletIds.reduce((acc, oid) => {
                        acc[oid] = {
                            outletPriceId: 0,
                            from: '',
                            to: '',
                            price: '',
                            status: 'PENDING',
                            remarks: '',
                        };
                        return acc;
                    }, {}),
                    initialStatus: 'PENDING',
                    status: 'PENDING',
                    rejectReason: '',
                    remarks: '',
                    from: '',
                    to: '',
                    price: '',
                    bulkFrom: '',
                    bulkTo: '',
                    bulkPrice: '',
                    isExistingMapping: false,
                    isNotMappedForUser: isOutletUser && !isMappedToUserOutlet,
                });
            });

            return [...prev, ...newRows];
        });
    };

    const clearRowErrors = (rowId) => {
        setSupplierErrors((prevErr) => {
            const next = { ...prevErr };
            Object.keys(next).forEach((k) => {
                if (k === rowId || k.startsWith(`${rowId}_`)) {
                    delete next[k];
                }
            });
            return next;
        });
    };

    const updateSupplierBrand = (rowId, brandId, brand) => {
        setSupplierRows((prev) =>
            prev.map((r) =>
                r.rowId === rowId
                    ? { ...r, brandId, brandName: brand?.name || (brandId ? r.brandName : '') }
                    : r
            )
        );
    };

    const updateSupplierOutlets = (rowId, newOutletIds) => {
        if (isOutletUser || isViewOnly) return;

        clearRowErrors(rowId);
        const normalizedIds = (newOutletIds || []).map(String);

        setSupplierRows((prev) =>
            prev.map((row) => {
                if (row.rowId !== rowId) return row;

                const currentOutletPricing = { ...(row.outletPricing || {}) };
                if ((row.outletIds || []).length === 1) {
                    const prevSingleId = String(row.outletIds[0]);
                    if (!currentOutletPricing[prevSingleId]) {
                        currentOutletPricing[prevSingleId] = {
                            outletPriceId: row.outletPriceId || 0,
                            from: row.from || '',
                            to: row.to || '',
                            price: row.price ?? '',
                            status: row.status || 'PENDING',
                            remarks: row.remarks || '',
                        };
                    } else {
                        currentOutletPricing[prevSingleId] = {
                            ...currentOutletPricing[prevSingleId],
                            from: row.from ?? currentOutletPricing[prevSingleId].from ?? '',
                            to: row.to ?? currentOutletPricing[prevSingleId].to ?? '',
                            price: row.price ?? currentOutletPricing[prevSingleId].price ?? '',
                        };
                    }
                }

                const hadNoOutlets = (row.outletIds || []).length === 0;
                const seedFrom = row.bulkFrom || (hadNoOutlets ? row.from : '') || '';
                const seedTo = row.bulkTo || (hadNoOutlets ? row.to : '') || '';
                const seedPrice = row.bulkPrice !== '' && row.bulkPrice != null
                    ? row.bulkPrice
                    : (hadNoOutlets ? (row.price ?? '') : '');

                const nextOutletPricing = {};
                normalizedIds.forEach((oid) => {
                    nextOutletPricing[oid] = currentOutletPricing[oid]
                        ? { ...currentOutletPricing[oid] }
                        : {
                            outletPriceId: 0,
                            from: seedFrom,
                            to: seedTo,
                            price: seedPrice,
                            status: 'PENDING',
                            remarks: '',
                        };
                });

                const names = normalizedIds.map(
                    (oid) => outletList.find((o) => String(o.id) === String(oid))?.name || `Outlet #${oid}`
                );

                if (normalizedIds.length === 1) {
                    const singleEntry = nextOutletPricing[normalizedIds[0]] || {};
                    return {
                        ...row,
                        outletIds: normalizedIds,
                        outletNames: names,
                        outletPricing: nextOutletPricing,
                        outletPriceId: singleEntry.outletPriceId || 0,
                        from: singleEntry.from ?? '',
                        to: singleEntry.to ?? '',
                        price: singleEntry.price ?? '',
                        status: singleEntry.status || row.status || 'PENDING',
                        remarks: singleEntry.remarks || '',
                        bulkFrom: '',
                        bulkTo: '',
                        bulkPrice: '',
                    };
                }

                return {
                    ...row,
                    outletIds: normalizedIds,
                    outletNames: names,
                    outletPricing: nextOutletPricing,
                    ...(normalizedIds.length === 0
                        ? {
                            outletPriceId: 0,
                            from: '',
                            to: '',
                            price: '',
                            status: 'PENDING',
                            remarks: '',
                            bulkFrom: '',
                            bulkTo: '',
                            bulkPrice: '',
                        }
                        : {}),
                };
            })
        );
    };

    const updateUnitPricingField = (rowId, outletId, field, value) => {
        if (field === 'price') {
            setSupplierErrors((prevErr) => {
                const next = { ...prevErr };
                delete next[rowId];
                delete next[`${rowId}_price`];
                delete next[`${rowId}_${outletId}_price`];
                return next;
            });
        }

        setSupplierRows((prev) =>
            prev.map((row) => {
                if (row.rowId !== rowId) return row;
                const oid = String(outletId);
                const prevMap = row.outletPricing || {};
                const existing = prevMap[oid] || {
                    outletPriceId: 0,
                    from: '',
                    to: '',
                    price: '',
                    status: 'PENDING',
                    remarks: '',
                };

                return {
                    ...row,
                    outletPricing: {
                        ...prevMap,
                        [oid]: {
                            ...existing,
                            [field]: value,
                        },
                    },
                };
            })
        );
    };

    const updateBulkOutletField = (rowId, pricingField, value) => {
        const bulkKey =
            pricingField === 'from'
                ? 'bulkFrom'
                : pricingField === 'to'
                    ? 'bulkTo'
                    : 'bulkPrice';

        if (pricingField === 'price') {
            clearRowErrors(rowId);
        }

        setSupplierRows((prev) =>
            prev.map((row) => {
                if (row.rowId !== rowId) return row;
                const nextPricing = { ...(row.outletPricing || {}) };
                (row.outletIds || []).forEach((oid) => {
                    const key = String(oid);
                    const existing = nextPricing[key] || {
                        outletPriceId: 0,
                        from: '',
                        to: '',
                        price: '',
                        status: 'PENDING',
                        remarks: '',
                    };
                    nextPricing[key] = {
                        ...existing,
                        [pricingField]: value,
                    };
                });

                return {
                    ...row,
                    [bulkKey]: value,
                    outletPricing: nextPricing,
                };
            })
        );
    };

    const updateSupplierRow = (rowId, field, value) => {
        if (field === 'price' || field === 'rejectReason') {
            setSupplierErrors((prevErr) => {
                const next = { ...prevErr };
                delete next[rowId];
                delete next[`${rowId}_price`];
                delete next[`${rowId}_reason`];
                return next;
            });
        }
        setSupplierRows((prev) =>
            prev.map((row) => {
                if (row.rowId !== rowId) return row;
                if ((field === 'from' || field === 'to' || field === 'price') && (row.outletIds || []).length === 1) {
                    const oid = String(row.outletIds[0]);
                    const prevMap = row.outletPricing || {};
                    const existing = prevMap[oid] || {
                        outletPriceId: row.outletPriceId || 0,
                        from: row.from || '',
                        to: row.to || '',
                        price: row.price ?? '',
                        status: row.status || 'PENDING',
                        remarks: row.remarks || '',
                    };
                    return {
                        ...row,
                        [field]: value,
                        outletPricing: {
                            ...prevMap,
                            [oid]: {
                                ...existing,
                                [field]: value,
                            },
                        },
                    };
                }
                return { ...row, [field]: value };
            })
        );
    };

    const removeSupplierRow = (rowId) => {
        if (isViewOnly || isApprovalMode) return;
        setSupplierRows((prev) => prev.filter((row) => row.rowId !== rowId));
        clearRowErrors(rowId);
    };

    const getOutletOptionsForRow = (row) => {
        const vendorMappedOutlets = vendorOutletCacheRef.current.get(String(row.supplierId)) || new Set();

        const takenBySameVendorAndMaterial = new Set();
        supplierRows.forEach((r) => {
            if (
                r.rowId !== row.rowId &&
                String(r.supplierId) === String(row.supplierId) &&
                String(r.rawMaterialId) === String(row.rawMaterialId)
            ) {
                (r.outletIds || []).forEach((outId) => takenBySameVendorAndMaterial.add(String(outId)));
            }
        });

        return outletList.filter((outlet) => {
            const outletIdStr = String(outlet.id);

            if (!vendorMappedOutlets.has(outletIdStr)) return false;

            if (userAccessibleOutletIds && !userAccessibleOutletIds.has(outletIdStr)) {
                return false;
            }

            const isTaken = takenBySameVendorAndMaterial.has(outletIdStr);
            const isCurrentlySelectedInThisRow = (row.outletIds || []).includes(outletIdStr);

            return !isTaken || isCurrentlySelectedInThisRow;
        });
    };

    const handleApprovalDecision = async () => {
        const unreasonedRejections = supplierRows.filter(
            (r) =>
                isRowPending(r) &&
                String(r.status).toUpperCase() === 'REJECTED' &&
                !r.rejectReason?.trim()
        );

        if (unreasonedRejections.length > 0) {
            const reasonErrs = {};
            unreasonedRejections.forEach((r) => {
                reasonErrs[`${r.rowId}_reason`] = 'Rejection reason is required';
            });
            setSupplierErrors((prev) => ({ ...prev, ...reasonErrs }));
            return;
        }

        const approveIds = supplierRows
            .filter((r) => isRowPending(r) && String(r.status).toUpperCase() === 'APPROVED')
            .map((r) => r.outletPriceId || r.id)
            .filter(Boolean);

        const rejectGroups = new Map();
        supplierRows
            .filter((r) => isRowPending(r) && String(r.status).toUpperCase() === 'REJECTED')
            .forEach((r) => {
                const priceId = r.outletPriceId || r.id;
                if (!priceId) return;
                const remarks = formatRemarks(r.rejectReason.trim());
                if (!rejectGroups.has(remarks)) rejectGroups.set(remarks, []);
                rejectGroups.get(remarks).push(priceId);
            });

        if (approveIds.length === 0 && rejectGroups.size === 0) return;

        try {
            setIsSubmitting(true);
            const calls = [];

            if (approveIds.length > 0) {
                calls.push(approveVendorPricing(approveIds));
            }

            rejectGroups.forEach((ids, remarks) => {
                calls.push(rejectVendorPricing(ids, remarks));
            });

            await Promise.all(calls);
            navigate('/material/vendor-price-approval');
        } catch (err) {
            console.error('Failed to submit pricing decisions:', err);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleSaveBulkPricing = async () => {
        if (selectedMaterialIds.length === 0) {
            setMaterialError('Raw Material is required');
            return;
        }

        if (supplierRows.length === 0) {
            setMaterialError('Please add at least one vendor price association row');
            return;
        }

        if (isOutletUser && outletUserOutletId) {
            const unmappedRows = supplierRows.filter(
                (r) => !isVendorMappedToOutlet(r.supplierId, outletUserOutletId)
            );
            if (unmappedRows.length > 0) {
                const errs = {};
                unmappedRows.forEach((r) => {
                    errs[r.rowId] = 'Vendor is not mapped to your unit. Remove this row.';
                });
                setSupplierErrors((prev) => ({ ...prev, ...errs }));
                return;
            }
        }

        const effectiveRows = supplierRows.map((row) => ({
            ...row,
            outletIds: isOutletUser ? [String(outletUserOutletId)] : row.outletIds || [],
        }));

        const getRowOutletEntries = (row) => {
            const oids = row.outletIds || [];
            if (oids.length <= 1) {
                const singleId = oids[0];
                const fromMap = singleId ? row.outletPricing?.[String(singleId)] : null;
                return oids.map((outId) => ({
                    outId: String(outId),
                    outletPriceId: Number(fromMap?.outletPriceId ?? row.outletPriceId) || 0,
                    from: fromMap?.from ?? row.from ?? '',
                    to: fromMap?.to ?? row.to ?? '',
                    price: fromMap?.price ?? row.price ?? '',
                }));
            }
            return oids.map((outId) => {
                const entry = row.outletPricing?.[String(outId)] || {};
                return {
                    outId: String(outId),
                    outletPriceId: Number(entry.outletPriceId) || 0,
                    from: entry.from ?? '',
                    to: entry.to ?? '',
                    price: entry.price ?? '',
                };
            });
        };

        const missingOutletRows = effectiveRows.filter(
            (row) => !row.outletIds || row.outletIds.length === 0
        );
        if (missingOutletRows.length > 0) {
            const errs = {};
            missingOutletRows.forEach((row) => {
                errs[row.rowId] = 'At least one unit is required';
            });
            setSupplierErrors((prev) => ({ ...prev, ...errs }));
            return;
        }

        const priceErrs = {};
        effectiveRows.forEach((row) => {
            const isMulti = !isOutletUser && row.outletIds.length > 1;
            const entries = getRowOutletEntries(row);
            entries.forEach((entry) => {
                if (entry.price === '' || isNaN(Number(entry.price)) || Number(entry.price) <= 0) {
                    const errKey = isMulti ? `${row.rowId}_${entry.outId}_price` : `${row.rowId}_price`;
                    priceErrs[errKey] = 'Valid positive price is required';
                }
            });
        });
        if (Object.keys(priceErrs).length > 0) {
            setSupplierErrors((prev) => ({ ...prev, ...priceErrs }));
            return;
        }

        const unmappedOutletErrs = {};
        effectiveRows.forEach((row) => {
            const invalidOutlets = (row.outletIds || []).filter(
                (oid) => !isVendorMappedToOutlet(row.supplierId, oid)
            );
            if (invalidOutlets.length > 0) {
                unmappedOutletErrs[row.rowId] = 'One or more selected units are not mapped to this vendor.';
            }
        });

        if (Object.keys(unmappedOutletErrs).length > 0) {
            setSupplierErrors((prev) => ({ ...prev, ...unmappedOutletErrs }));
            return;
        }

        const vendorOutletPairs = new Set();
        const duplicateErrs = {};
        effectiveRows.forEach((row) => {
            (row.outletIds || []).forEach((outId) => {
                const pairKey = `${row.rawMaterialId}__${row.supplierId}__${toBrandIdPayload(row.brandId) ?? 'NB'}__${outId}`;
                if (vendorOutletPairs.has(pairKey)) {
                    duplicateErrs[row.rowId] = 'Duplicate vendor-outlet mapping found for this raw material.';
                }
                vendorOutletPairs.add(pairKey);
            });
        });

        if (Object.keys(duplicateErrs).length > 0) {
            setSupplierErrors((prev) => ({ ...prev, ...duplicateErrs }));
            return;
        }

        try {
            setIsSubmitting(true);
            const currentUserId = Number(getUserIdFromToken()) || 0;

            const materialVendorGroups = {};
            effectiveRows.forEach((row) => {
                const matId = Number(row.rawMaterialId);
                // Group by vendor + brand: each bulk request carries a single brandId.
                const vKey = `${Number(row.supplierId)}__${toBrandIdPayload(row.brandId) ?? ''}`;

                if (!materialVendorGroups[matId]) materialVendorGroups[matId] = {};
                if (!materialVendorGroups[matId][vKey]) materialVendorGroups[matId][vKey] = [];

                materialVendorGroups[matId][vKey].push(row);
            });

            const requests = [];

            Object.entries(materialVendorGroups).forEach(([matId, vendorMap]) => {
                Object.entries(vendorMap).forEach(([, rows]) => {
                    const primaryRow = rows[0];
                    const vId = Number(primaryRow.supplierId);

                    const outletPrices = rows.flatMap((r) =>
                        getRowOutletEntries(r).map((entry) => ({
                            id: entry.outletPriceId,
                            organizationId: Number(entry.outId),
                            price: Number(entry.price) || 0,
                            fromDate: formatDateForBackend(entry.from),
                            toDate: formatDateForBackend(entry.to),
                        }))
                    );

                    const firstOutletPrice = outletPrices[0] || {};
                    const payload = {
                        id: Number(primaryRow.id) || 0,
                        vendorId: Number(vId),
                        userId: currentUserId,
                        rawMaterialIds: [Number(matId)],
                        brandId: toBrandIdPayload(primaryRow.brandId),
                        price: firstOutletPrice.price ?? (Number(primaryRow.price) || 0),
                        fromDate: firstOutletPrice.fromDate || formatDateForBackend(primaryRow.from),
                        toDate: firstOutletPrice.toDate || formatDateForBackend(primaryRow.to),
                        outletPrices,
                    };

                    requests.push(saveBulkVendorPrice(payload));
                });
            });

            await Promise.all(requests);
            navigate('/material/vendor-price-approval');
        } catch (err) {
            console.error('Failed to submit vendor prices:', err);
        } finally {
            setIsSubmitting(false);
        }
    };

    const filteredSuppliers = supplierOptions.filter((item) =>
        (item.fullName || item.name || '').toLowerCase().includes(supplierSearch.trim().toLowerCase())
    );

    if (!canView) {
        return <AccessDenied pageTitle="Vendor Price Association" />;
    }

    return (
        <Container width="fluid">
            <div className="pt-2 pb-6 mx-auto space-y-4 w-full max-w-full">
                <PageHeader
                    title={
                        isApprovalMode
                            ? 'Review Raw Material Vendor Price'
                            : isViewOnly
                                ? 'View Vendor Price Association'
                                : 'Vendor Price Association'
                    }
                    description=''
                    actions={
                        <button
                            type="button"
                            onClick={() => navigate('/material/vendor-price-approval')}
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0 whitespace-nowrap"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" />
                            <span>Back to Vendor Price Approval</span>
                        </button>
                    }
                />

                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
                    <h3 className="text-sm font-semibold text-[#00376C] border-b border-gray-100 pb-2.5 mb-4">
                        {!isViewOnly && !isApprovalMode ? 'Select Raw Material & Vendor' : 'Select Raw Material'}
                    </h3>
                    <div
                        className={
                            !isViewOnly && !isApprovalMode
                                ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start'
                                : 'grid grid-cols-1 md:grid-cols-3 gap-4'
                        }
                    >
                        <div className="min-w-0">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">Category Filter</label>
                            <MultiSelectFilter
                                options={categories}
                                selected={selectedCategoryIds}
                                disabled={isApprovalMode || isViewOnly}
                                loading={loadingCategories}
                                placeholder="All Categories"
                                loadingPlaceholder="Loading categories..."
                                allLabel="All"
                                allSelectedLabel={`All Categories (${categories.length})`}
                                emptyText="No categories found."
                                fallbackLabelPrefix="Category"
                                onChange={(newIds) => {
                                    setSelectedCategoryIds(newIds);
                                    if (newIds.length === 0) {
                                        setSelectedSubCategoryIds([]);
                                    }
                                    setMaterialError('');
                                }}
                            />
                        </div>

                        <div className="min-w-0">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">Sub Category Filter</label>
                            <MultiSelectFilter
                                options={subCategories}
                                selected={selectedSubCategoryIds}
                                disabled={isApprovalMode || isViewOnly || selectedCategoryIds.length === 0}
                                loading={loadingSubCategories}
                                placeholder={
                                    selectedCategoryIds.length === 0
                                        ? 'Select Category First'
                                        : 'All Sub Categories'
                                }
                                loadingPlaceholder="Loading subcategories..."
                                allLabel="All"
                                allSelectedLabel={`All Sub Categories (${subCategories.length})`}
                                emptyText="No subcategories found."
                                fallbackLabelPrefix="Sub Category"
                                onChange={(newIds) => {
                                    setSelectedSubCategoryIds(newIds);
                                    setMaterialError('');
                                }}
                            />
                        </div>

                        <div className="min-w-0">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                Raw Material <span className="text-red-500">*</span>
                            </label>
                            <MultiSelectFilter
                                options={filteredRawMaterials}
                                selected={selectedMaterialIds}
                                disabled={isApprovalMode || isViewOnly || selectedCategoryIds.length === 0}
                                loading={loadingMaterials}
                                hasMore={hasMoreMaterials}
                                loadingMore={loadingMoreMaterials}
                                onLoadMore={handleLoadMoreMaterials}
                                onSearch={handleMaterialSearch}
                                hasError={Boolean(materialError)}
                                placeholder={
                                    selectedCategoryIds.length === 0 && !isViewOnly && !isApprovalMode
                                        ? 'Select Category first'
                                        : 'Select Raw Materials...'
                                }
                                loadingPlaceholder="Loading materials..."
                                allLabel="All Materials"
                                allSelectedLabel={`All Materials (${filteredRawMaterials.length})`}
                                emptyText="No raw materials found."
                                fallbackLabelPrefix="Material"
                                resolveFallbackName={(id) => {
                                    const cached = cachedMaterialsRef.current.get(String(id));
                                    return cached?.nameEnglish || cached?.name || '';
                                }}
                                onChange={(newIds) => {
                                    setSelectedMaterialIds(newIds);
                                    setMaterialError('');
                                }}
                            />
                            {materialError && (
                                <p className="text-red-500 text-xs mt-1 font-medium">{materialError}</p>
                            )}
                        </div>

                        {!isViewOnly && !isApprovalMode && (
                            <div className="min-w-0">
                                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                    Vendor
                                </label>
                                <Popover
                                    open={supplierDropdownOpen}
                                    onOpenChange={(nextOpen) => {
                                        setSupplierDropdownOpen(nextOpen);
                                        if (!nextOpen) setSupplierSearch('');
                                    }}
                                    modal={false}
                                >
                                    <PopoverTrigger asChild>
                                        <div className="w-full">
                                            <SearchBar
                                                value={supplierSearch}
                                                placeholder="Search and select vendor..."
                                                onClick={() => setSupplierDropdownOpen(true)}
                                                onChange={(e) => {
                                                    setSupplierSearch(e.target.value);
                                                    setSupplierDropdownOpen(true);
                                                }}
                                                onClear={() => setSupplierSearch('')}
                                            />
                                        </div>
                                    </PopoverTrigger>

                                    <PopoverContent
                                        side="bottom"
                                        align="start"
                                        sideOffset={4}
                                        onOpenAutoFocus={(e) => e.preventDefault()}
                                        className="p-0 w-(--radix-popover-trigger-width) min-w-60 overflow-hidden z-100 bg-white"
                                    >
                                        <div className="max-h-60 overflow-y-auto">
                                            {filteredSuppliers.map((item) => {
                                                const isChecked = isVendorAddedForSelectedMaterials(item.id);
                                                return (
                                                    <button
                                                        key={item.id}
                                                        type="button"
                                                        onClick={() => handleToggleVendor(item.id)}
                                                        className={`w-full flex items-center gap-2 text-left px-3 py-2.5 text-sm hover:bg-blue-50 cursor-pointer ${isChecked ? 'bg-blue-50 text-[#00376C] font-medium' : 'text-gray-700'
                                                            }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            readOnly
                                                            className="pointer-events-none accent-[#00376C]"
                                                        />
                                                        <span className="flex-1 min-w-0 truncate">
                                                            {item.fullName || item.name}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                            {filteredSuppliers.length === 0 && (
                                                <div className="px-3 py-3 text-sm text-gray-500 text-center">
                                                    No vendors found
                                                </div>
                                            )}
                                        </div>
                                    </PopoverContent>
                                </Popover>
                            </div>
                        )}
                    </div>
                </div>



                <div className="rounded-xl overflow-hidden">
                    {supplierRows.length > 0 ? (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-[#EEF4FF] text-[#00376C]">
                                    <tr>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[130px] whitespace-nowrap">Raw Material</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[140px] whitespace-nowrap">Vendor Name</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[170px] whitespace-nowrap">Brand</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[180px] whitespace-nowrap">Units</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[130px] w-[130px] whitespace-nowrap">From</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[130px] w-[130px] whitespace-nowrap">To</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[120px] w-[120px] whitespace-nowrap">Price</th>
                                        <th className="text-left px-4 py-2.5 font-medium min-w-[110px] whitespace-nowrap">Status</th>
                                        {!isViewOnly && !isApprovalMode && <th className="px-4 py-2.5 w-12" />}
                                    </tr>
                                </thead>
                                <tbody>
                                    {supplierRows.map((row) => {
                                        const isPending = isRowPending(row);
                                        const isRejectedSelected = String(row.status).toUpperCase() === 'REJECTED';
                                        const isRejectedRow = String(row.initialStatus || row.status).toUpperCase() === 'REJECTED';

                                        const visibleOutletIds = userAccessibleOutletIds
                                            ? (row.outletIds || []).filter((oid) => userAccessibleOutletIds.has(String(oid)))
                                            : (row.outletIds || []);

                                        const rowUnitOptions = getOutletOptionsForRow(row);
                                        const hasMultiUnits = !isOutletUser && !isViewOnly && !isApprovalMode && visibleOutletIds.length > 1;

                                        return (
                                            <React.Fragment key={row.rowId}>
                                                <tr className={`border-t border-gray-100 ${isRejectedRow && !hasMultiUnits ? 'bg-red-50/20 hover:bg-red-50/30' : 'hover:bg-gray-50/50'}`}>
                                                    <td className="px-2.5 py-2 font-medium text-gray-800 min-w-0">
                                                        <span
                                                            className="block font-semibold text-[#00376C] whitespace-nowrap truncate"
                                                            title={row.rawMaterialName}
                                                        >
                                                            {row.rawMaterialName}
                                                        </span>
                                                    </td>

                                                    <td className="px-4 py-2.5 font-medium">{row.name}</td>
                                                    <td className="px-4 py-2.5 min-w-[170px]">
                                                        <BrandDropdown
                                                            rawMaterialId={row.rawMaterialId}
                                                            outletId={visibleOutletIds.length === 1 ? visibleOutletIds[0] : undefined}
                                                            value={row.brandId}
                                                            savedBrandName={row.brandName}
                                                            readOnly={isViewOnly || isApprovalMode}
                                                            onChange={(brandId, brand) => updateSupplierBrand(row.rowId, brandId, brand)}
                                                        />
                                                    </td>
                                                    <td className="px-4 py-2.5 min-w-55">
                                                        {isOutletUser && row.isNotMappedForUser ? (
                                                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-50 text-red-700 text-xs font-medium border border-red-200">
                                                                <AlertCircle size={14} className="shrink-0 text-red-500" />
                                                                <span>Not Mapped with this Outlet</span>
                                                            </div>
                                                        ) : isOutletUser || isViewOnly || isApprovalMode ? (
                                                            <div className="w-full border rounded-md px-2.5 py-1.5 bg-gray-100 text-gray-600 text-xs">
                                                                {visibleOutletIds.length > 0 ? (
                                                                    visibleOutletIds
                                                                        .map((oid) => {
                                                                            const fromList = outletList.find((o) => String(o.id) === String(oid))?.name;
                                                                            const name = fromList || `Outlet #${oid}`;
                                                                            const mapped = isVendorMappedToOutlet(row.supplierId, oid);
                                                                            return mapped ? name : `${name} (Not Mapped)`;
                                                                        })
                                                                        .join(', ')
                                                                ) : (
                                                                    <span className="text-red-500 font-medium">Not Mapped</span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <TableOutletMultiSelect
                                                                options={rowUnitOptions}
                                                                selected={visibleOutletIds}
                                                                onChange={(newOutlets) => updateSupplierOutlets(row.rowId, newOutlets)}
                                                                disabled={outletsLoading}
                                                                error={Boolean(supplierErrors[row.rowId])}
                                                            />
                                                        )}
                                                        {supplierErrors[row.rowId] && (
                                                            <p className="mt-1 text-xs text-red-500 font-medium">
                                                                {supplierErrors[row.rowId]}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-1.5 py-2">
                                                        {hasMultiUnits ? (
                                                            <input
                                                                type="date"
                                                                title="Apply From date to all selected units"
                                                                value={row.bulkFrom || ''}
                                                                onChange={(e) => updateBulkOutletField(row.rowId, 'from', e.target.value)}
                                                                className="w-full border border-dashed border-[#084E92]/40 bg-[#F8FAFC] rounded-md px-1.5 py-1.5 outline-none text-xs focus:border-[#00376C] focus:bg-white"
                                                            />
                                                        ) : (
                                                            <input
                                                                type="date"
                                                                disabled={isViewOnly || isApprovalMode}
                                                                value={row.from}
                                                                onChange={(e) => updateSupplierRow(row.rowId, 'from', e.target.value)}
                                                                className="w-full border border-[#C3C6D1] rounded-md px-1.5 py-1.5 outline-none text-xs disabled:bg-gray-100 disabled:text-gray-800"
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="px-1.5 py-2">
                                                        {hasMultiUnits ? (
                                                            <input
                                                                type="date"
                                                                title="Apply To date to all selected units"
                                                                value={row.bulkTo || ''}
                                                                onChange={(e) => updateBulkOutletField(row.rowId, 'to', e.target.value)}
                                                                className="w-full border border-dashed border-[#084E92]/40 bg-[#F8FAFC] rounded-md px-1.5 py-1.5 outline-none text-xs focus:border-[#00376C] focus:bg-white"
                                                            />
                                                        ) : (
                                                            <input
                                                                type="date"
                                                                disabled={isViewOnly || isApprovalMode}
                                                                value={row.to}
                                                                onChange={(e) => updateSupplierRow(row.rowId, 'to', e.target.value)}
                                                                className="w-full border border-[#C3C6D1] rounded-md px-1.5 py-1.5 outline-none text-xs disabled:bg-gray-100 disabled:text-gray-800"
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="px-1.5 py-2">
                                                        {hasMultiUnits ? (
                                                            <div className="relative w-full" title="Apply Price to all selected units">
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    step="any"
                                                                    value={row.bulkPrice ?? ''}
                                                                    onWheel={blurOnWheel}
                                                                    onChange={(e) => updateBulkOutletField(row.rowId, 'price', e.target.value)}
                                                                    placeholder="All units"
                                                                    className="w-full border border-dashed border-[#084E92]/40 bg-[#F8FAFC] rounded-md pl-5 pr-1.5 py-1.5 outline-none text-xs font-semibold focus:border-[#00376C] focus:bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                />
                                                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none font-medium">
                                                                    ₹
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <>
                                                                <div className="relative w-full">
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        step="any"
                                                                        disabled={isViewOnly || isApprovalMode}
                                                                        value={row.price}
                                                                        onWheel={blurOnWheel}
                                                                        onChange={(e) => updateSupplierRow(row.rowId, 'price', e.target.value)}
                                                                        placeholder="0.00"
                                                                        className={`w-full border rounded-md pl-5 pr-1.5 py-1.5 outline-none text-xs font-semibold disabled:bg-gray-100 disabled:text-gray-800 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${supplierErrors[`${row.rowId}_price`]
                                                                            ? 'border-red-500! bg-red-50/20 ring-1 ring-red-400'
                                                                            : 'border-[#C3C6D1]'
                                                                            }`}
                                                                    />
                                                                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none font-medium">
                                                                        ₹
                                                                    </span>
                                                                </div>
                                                                {supplierErrors[`${row.rowId}_price`] && (
                                                                    <p className="text-[10px] text-red-500 font-medium mt-0.5">
                                                                        {supplierErrors[`${row.rowId}_price`]}
                                                                    </p>
                                                                )}
                                                            </>
                                                        )}
                                                    </td>

                                                    <td className="px-2 py-2 min-w-0">
                                                        {hasMultiUnits ? (
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#EEF4FF] text-[#084E92] whitespace-nowrap">
                                                                {visibleOutletIds.length} Units
                                                            </span>
                                                        ) : (
                                                            <div className={`flex flex-col ${isApprovalMode && isPending && isRejectedSelected && 'flex-row'} gap-1.5 items-start`}>
                                                                {isApprovalMode && isPending ? (
                                                                    <StatusSelect
                                                                        status={row.status}
                                                                        onChange={(value) => updateSupplierRow(row.rowId, 'status', value)}
                                                                    />
                                                                ) : (
                                                                    <StatusBadge status={row.status} />
                                                                )}

                                                                {/* Input box when Reject is selected in approval mode */}
                                                                {isApprovalMode && isPending && isRejectedSelected && (
                                                                    <div className="w-full flex flex-col gap-1">
                                                                        <input
                                                                            type="text"
                                                                            value={row.rejectReason || ''}
                                                                            onChange={(e) => updateSupplierRow(row.rowId, 'rejectReason', e.target.value)}
                                                                            onBlur={() => updateSupplierRow(row.rowId, 'rejectReason', formatRemarks(row.rejectReason || ''))}
                                                                            placeholder="Enter reason..."
                                                                            className="w-full text-xs border py-1.5 px-2.5 border-red-400 rounded-md outline-none bg-white placeholder:text-gray-400"
                                                                        />
                                                                        {supplierErrors[`${row.rowId}_reason`] && (
                                                                            <span className="text-[10px] text-red-500 font-medium">
                                                                                {supplierErrors[`${row.rowId}_reason`]}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                )}

                                                                {/* Display reason when already rejected */}
                                                                {(!isApprovalMode || !isPending) && (isRejectedRow || isRejectedSelected) && (
                                                                    <span
                                                                        className="text-[11px] text-gray-600 max-w-40 truncate"
                                                                        title={row.remarks || row.rejectReason || 'No reason provided'}
                                                                    >
                                                                        - {row.remarks?.trim() || row.rejectReason?.trim() || 'No reason provided'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>

                                                    {!isViewOnly && !isApprovalMode && (
                                                        <td className="px-2 py-2 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeSupplierRow(row.rowId)}
                                                                className="text-gray-400 hover:text-red-500 cursor-pointer"
                                                                title="Remove row"
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        </td>
                                                    )}
                                                </tr>

                                                {hasMultiUnits && visibleOutletIds.map((oid) => {
                                                    const unitIdStr = String(oid);
                                                    const unitObj = outletList.find((o) => String(o.id) === unitIdStr);
                                                    const unitName = unitObj?.name || `Unit #${unitIdStr}`;
                                                    const unitEntry = row.outletPricing?.[unitIdStr] || {};
                                                    const unitStatus = String(unitEntry.status || row.status || 'PENDING').toUpperCase();
                                                    const unitRemarks = unitEntry.remarks || '';
                                                    const unitPriceErr = supplierErrors[`${row.rowId}_${unitIdStr}_price`];

                                                    return (
                                                        <tr
                                                            key={`${row.rowId}-unit-${unitIdStr}`}
                                                            className={`border-t border-gray-100/80 ${unitStatus === 'REJECTED' ? 'bg-red-50/20' : 'bg-[#F8FAFC]/80'} hover:bg-[#EFF4FF]/40`}
                                                        >
                                                            <td colSpan={2} className="px-2.5 py-2" />
                                                            <td className="px-2.5 py-2 min-w-0">
                                                                <div className="flex items-center gap-2 pl-2 border-l-2 border-[#084E92]/35 min-w-0 overflow-hidden">
                                                                    <span className="block text-xs font-medium text-[#1E293B] truncate" title={unitName}>
                                                                        {unitName}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="px-1.5 py-2">
                                                                <input
                                                                    type="date"
                                                                    value={unitEntry.from ?? ''}
                                                                    onChange={(e) => updateUnitPricingField(row.rowId, unitIdStr, 'from', e.target.value)}
                                                                    className="w-full border border-[#C3C6D1] bg-white rounded-md px-1.5 py-1.5 outline-none text-xs"
                                                                />
                                                            </td>
                                                            <td className="px-1.5 py-2">
                                                                <input
                                                                    type="date"
                                                                    value={unitEntry.to ?? ''}
                                                                    onChange={(e) => updateUnitPricingField(row.rowId, unitIdStr, 'to', e.target.value)}
                                                                    className="w-full border border-[#C3C6D1] bg-white rounded-md px-1.5 py-1.5 outline-none text-xs"
                                                                />
                                                            </td>
                                                            <td className="px-1.5 py-2">
                                                                <div className="relative w-full">
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        step="any"
                                                                        value={unitEntry.price ?? ''}
                                                                        onWheel={blurOnWheel}
                                                                        onChange={(e) => updateUnitPricingField(row.rowId, unitIdStr, 'price', e.target.value)}
                                                                        placeholder="0.00"
                                                                        className={`w-full border bg-white rounded-md pl-5 pr-1.5 py-1.5 outline-none text-xs font-semibold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${unitPriceErr
                                                                            ? 'border-red-500! bg-red-50/20 ring-1 ring-red-400'
                                                                            : 'border-[#C3C6D1]'
                                                                            }`}
                                                                    />
                                                                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none font-medium">
                                                                        ₹
                                                                    </span>
                                                                </div>
                                                                {unitPriceErr && (
                                                                    <p className="text-[10px] text-red-500 font-medium mt-0.5">
                                                                        {unitPriceErr}
                                                                    </p>
                                                                )}
                                                            </td>
                                                            <td className="px-2 py-2">
                                                                <div className="flex flex-col gap-1 items-start">
                                                                    <StatusBadge status={unitStatus} />
                                                                    {unitStatus === 'REJECTED' && (
                                                                        <span
                                                                            className="text-[11px] text-gray-600 max-w-32 truncate"
                                                                            title={unitRemarks || 'No reason provided'}
                                                                        >
                                                                            - {unitRemarks.trim() || 'No reason provided'}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-2 py-2 text-center">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        updateSupplierOutlets(
                                                                            row.rowId,
                                                                            visibleOutletIds.filter((id) => String(id) !== unitIdStr)
                                                                        )
                                                                    }
                                                                    className="text-gray-400 hover:text-red-500 cursor-pointer p-1 rounded hover:bg-red-50 transition-colors"
                                                                    title={`Remove ${unitName}`}
                                                                >
                                                                    <X size={14} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="h-36 rounded-xl bg-[#F8FAFC] flex flex-col justify-center items-center p-4">
                            <h4 className="font-semibold text-[#00376C]">No records found</h4>
                        </div>
                    )}
                </div>


                <div className="border-t p-4 flex justify-end gap-3 border-[#C3C6D1]">
                    <HeaderActionButton
                        variant="outline"
                        onClick={() => navigate(-1)}
                        label={isViewOnly ? 'Close' : 'Cancel'}
                        icon={null}
                    />

                    {isApprovalMode && (
                        <HeaderActionButton
                            onClick={handleApprovalDecision}
                            disabled={isSubmitting || supplierRows.length === 0}
                            label={isSubmitting ? 'Submitting...' : 'Submit Decision'}
                            icon={Check}
                        />
                    )}

                    {!isViewOnly && !isApprovalMode && (
                        <HeaderActionButton
                            onClick={handleSaveBulkPricing}
                            disabled={isSubmitting || selectedMaterialIds.length === 0 || supplierRows.length === 0}
                            label={isSubmitting ? 'Saving...' : 'Save Bulk Vendor Prices'}
                            icon={Save}
                        />
                    )}
                </div>
            </div>
        </Container>
    );
};

export default VendorPriceAssociation;