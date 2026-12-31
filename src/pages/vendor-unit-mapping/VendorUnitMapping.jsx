import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getEmailFromToken } from '@/utils/auth';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Building2,
  Check,
  ChevronDown,
  Link2,
  Loader2,
  Pencil,
  Plus,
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { SearchBar } from '@/components/common/SearchBar';
import { getApiErrorMessage, notify } from '@/utils/toast';
import { OrgTypes } from '../../constants/orgTypes';
import { filterActiveApprovedVendors } from '../vendors/vendorHelper';
import VendorUnitMappingFormModal from './VendorUnitMappingFormModal';
import {
  assignVendorOutletMapping,
  deleteVendorOutletMapping,
  deleteVendorOutletMappingByVendor,
  getAllActiveVendors,
  getAllVendorOutletMappings,
  getOrganizationByType,
} from '../../services/apiServices';
import { useNavigate } from 'react-router';

// Truncates long text within a fixed-width box, revealing the full value on hover
const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-xs text-gray-800 font-medium',
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value}
  </span>
);

const StatCard = ({
  icon: Icon,
  iconBg = 'bg-[#D5E3FF]',
  iconColor = 'text-[#00376C]',
  label,
  value,
  valueColor = 'text-[#1B1B1F]',
}) => (
  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
    <div
      className={`w-9 h-9 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0`}
    >
      <Icon className="w-5 h-5" />
    </div>
    <div className="flex flex-col items-end text-right">
      <span className="text-xs font-semibold text-[#00376C]">{label}</span>
      <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
        {value}
      </span>
    </div>
  </div>
);

const SingleSelectDropdown = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  disabled = false,
  required = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name ?? '').toLowerCase().includes(term));
  }, [options, query]);

  const handlePick = (option) => {
    onChange(option);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="flex items-center justify-between mb-1.5 min-h-5">
        <label className="text-xs font-semibold text-[#1B1B1F] block">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      </div>

      <div
        role="combobox"
        aria-expanded={open}
        aria-disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`h-10 w-full border rounded-xl px-3.5 flex items-center justify-between gap-2 transition ${disabled
          ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
          : open
            ? 'bg-white border-[#084E92] ring-2 ring-[#084E92]/15 cursor-pointer'
            : 'bg-white border-[#C3C6D1] hover:border-gray-400 cursor-pointer'
          }`}
      >
        <span
          className={`text-xs sm:text-sm truncate ${disabled
            ? 'text-gray-400'
            : selected
              ? 'font-medium text-gray-900'
              : 'text-gray-400'
            }`}
        >
          {selected ? selected.name : placeholder}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {loading && <Loader2 size={14} className="animate-spin text-[#084E92]" />}
          {selected && !disabled && (
            <button
              type="button"
              aria-label={`Clear ${label}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              className="text-gray-400 hover:text-rose-500 transition p-0.5 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown
            size={15}
            className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-[#C3C6D1] rounded-xl shadow-lg max-h-60 overflow-hidden flex flex-col animate-in fade-in-50 duration-100">
          <div className="relative border-b border-gray-100 bg-gray-50/70">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vendor..."
              className="w-full pl-8.5 pr-3 py-2 text-xs sm:text-sm outline-none bg-transparent"
            />
          </div>

          <div className="overflow-y-auto divide-y divide-gray-50">
            {loading && (
              <div className="px-3 py-3 text-xs text-gray-500 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-[#084E92]" />
                <span>Loading vendors...</span>
              </div>
            )}

            {!loading && filteredOptions.length === 0 && (
              <p className="px-3 py-3 text-xs text-gray-400 text-center">
                No vendors found.
              </p>
            )}

            {!loading &&
              filteredOptions.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => handlePick(option)}
                  className={`w-full text-left px-3.5 py-2 text-xs sm:text-sm transition flex items-center justify-between cursor-pointer ${selected?.id === option.id
                    ? 'bg-[#EFF4FF] text-[#084E92] font-semibold'
                    : 'text-gray-700 hover:bg-[#F4F7FF] hover:text-gray-900'
                    }`}
                >
                  <span className="truncate">{option.name}</span>
                  {selected?.id === option.id && (
                    <Check size={14} className="text-[#084E92] shrink-0" />
                  )}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

const AssignedUnitsModal = ({
  isOpen,
  onClose,
  vendor,
  units,
  onRemoveUnit,
  canDelete,
}) => {
  const [search, setSearch] = useState('');

  if (!isOpen || !vendor) return null;

  const filtered = (units || []).filter((u) =>
    (u.name || '').toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md bg-white rounded-2xl p-6 shadow-xl border border-gray-100">
        <DialogHeader className="space-y-1 pb-3 border-b border-gray-100 pr-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                <Building2 size={16} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-gray-900 truncate">
                  Assigned Units
                </DialogTitle>
                <p className="text-xs text-gray-500 truncate">{vendor.name}</p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-blue-50 text-[#084E92] border border-blue-100 rounded-full shrink-0">
              {units?.length || 0} Units
            </span>
          </div>
        </DialogHeader>

        <div className="my-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assigned units..."
              className="w-full pl-8.5 pr-3 py-2 text-xs border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#084E92]/20 focus:border-[#084E92]"
            />
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">
              {search ? 'No matching units found.' : 'No units assigned.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filtered.map((unit) => (
                <div
                  key={unit.id}
                  className="flex items-center gap-1.5 bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-3 py-1.5 rounded-full group transition hover:bg-[#E0EDFA]"
                >
                  <span>{unit.name}</span>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onRemoveUnit(vendor.id, unit)}
                      className="p-0.5 text-gray-400 hover:text-red-600 rounded-full cursor-pointer transition"
                      title={`Remove ${unit.name}`}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

const MultiSelectDropdown = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  disabled = false,
  required = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name ?? '').toLowerCase().includes(term));
  }, [options, query]);

  const isSelected = (id) => selected.some((s) => s.id === id);

  const toggleOption = (option) => {
    if (disabled) return;
    if (isSelected(option.id)) {
      onChange(selected.filter((s) => s.id !== option.id));
    } else {
      onChange([...selected, option]);
    }
  };

  const removeOption = (id) => {
    if (disabled) return;
    onChange(selected.filter((s) => s.id !== id));
  };

  const isAllSelected = options.length > 0 && selected.length === options.length;

  const toggleSelectAll = () => {
    if (disabled) return;
    if (isAllSelected) {
      onChange([]);
    } else {
      onChange([...options]);
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="flex items-center justify-between mb-1.5 min-h-5">
        <label className="text-xs font-semibold text-[#1B1B1F] block">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        {selected.length > 0 && (
          <span className="text-[11px] font-semibold text-[#084E92] bg-[#EFF4FF] border border-blue-100 px-1.5 py-0.5 rounded-md leading-none">
            {selected.length} selected
          </span>
        )}
      </div>

      <div
        role="combobox"
        aria-expanded={open}
        aria-disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`min-h-10 w-full border rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-1.5 transition ${disabled
          ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
          : open
            ? 'bg-white border-[#084E92] ring-2 ring-[#084E92]/15 cursor-pointer'
            : 'bg-white border-[#C3C6D1] hover:border-gray-400 cursor-pointer'
          }`}
      >
        {selected.length === 0 && (
          <span className="text-gray-400 text-xs sm:text-sm truncate">
            {placeholder}
          </span>
        )}

        {isAllSelected ? (
          <span className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] border border-blue-100 text-xs font-semibold px-2 py-0.5 rounded-md">
            All Units Selected ({options.length})
            {!disabled && (
              <button
                type="button"
                aria-label="Clear all selected units"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange([]);
                }}
                className="hover:text-rose-600 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </span>
        ) : (
          selected.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] border border-blue-100 text-xs font-medium px-2 py-0.5 rounded-md"
            >
              <span className="truncate max-w-32">{item.name}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeOption(item.id);
                  }}
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </span>
          ))
        )}

        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          {loading && <Loader2 size={14} className="animate-spin text-[#084E92]" />}
          {selected.length > 0 && !disabled && (
            <button
              type="button"
              aria-label="Clear selected units"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              className="text-gray-400 hover:text-rose-500 transition p-0.5 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown
            size={15}
            className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-[#C3C6D1] rounded-xl shadow-lg max-h-60 overflow-hidden flex flex-col animate-in fade-in-50 duration-100">
          <div className="relative border-b border-gray-100 bg-gray-50/70">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search units..."
              className="w-full pl-8.5 pr-3 py-2 text-xs sm:text-sm outline-none bg-transparent"
            />
          </div>

          <div className="overflow-y-auto divide-y divide-gray-50">
            {loading && (
              <div className="px-3 py-3 text-xs text-gray-500 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-[#084E92]" />
                <span>Loading units...</span>
              </div>
            )}

            {!loading && filteredOptions.length === 0 && (
              <p className="px-3 py-3 text-xs text-gray-400 text-center">
                No units found.
              </p>
            )}

            {/* "All Units" checkbox option */}
            {!loading && options.length > 0 && !query.trim() && (
              <label className="flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm font-semibold border-b border-gray-100 hover:bg-[#F4F7FF] cursor-pointer text-[#084E92]">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded accent-[#084E92] cursor-pointer"
                />
                All Units ({options.length})
              </label>
            )}

            {!loading &&
              filteredOptions.map((option) => (
                <label
                  key={option.id}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#F4F7FF] hover:text-[#084E92] cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    checked={isSelected(option.id)}
                    onChange={() => toggleOption(option)}
                    className="w-4 h-4 rounded text-[#084E92] accent-[#084E92] cursor-pointer"
                  />
                  <span className={isSelected(option.id) ? 'font-semibold text-[#084E92]' : ''}>
                    {option.name}
                  </span>
                </label>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Normalizes a raw outlet/org record from getOrganizationByType into { id, name }.
const normalizeUnit = (o) => ({
  id: o.id,
  name: o.companyNameEnglish ?? o.name,
});

// Normalizes a raw vendor record from getAllActiveVendors into { id, name, gstRegisteredName }.
const normalizeVendor = (v) => ({
  id: v.id,
  name:
    v.companyName ||
    v.fullName ||
    v.companyNameEnglish ||
    v.vendorName ||
    v.name,
  gstRegisteredName: v.gstRegisteredName ?? null,
});

// Groups flat rows from GET /vendor-outlet-mapping/get-all
const groupMappings = (rawRows, vendorsById, unitsById) => {
  const byVendor = new Map();

  for (const row of rawRows) {
    const vendorId = row.vendorId || row.vendor?.id;
    if (vendorId == null) continue;

    if (!byVendor.has(vendorId)) {
      const resolvedVendor = vendorsById.get(vendorId);
      byVendor.set(vendorId, {
        id: vendorId,
        vendor: resolvedVendor || {
          id: vendorId,
          name: row.vendorCompanyName || row.vendorName || `Vendor ${vendorId}`,
          gstRegisteredName: null,
        },
        units: [],
      });
    }

    const entry = byVendor.get(vendorId);

    const outletId = row.organizationId;
    const outletName = row.organizationName;

    if (outletId != null && !entry.units.some((u) => u.id === outletId)) {
      entry.units.push(
        unitsById.get(outletId) ?? {
          id: outletId,
          name: outletName || `Unit ${outletId}`,
        },
      );
    }
  }

  return Array.from(byVendor.values());
};

const VendorUnitMapping = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Vendor Unit Mapping');

  const [vendors, setVendors] = useState([]);
  const [vendorsLoading, setVendorsLoading] = useState(false);
  const [vendorsError, setVendorsError] = useState(null);

  const [units, setUnits] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [unitsError, setUnitsError] = useState(null);

  const [selectedVendor, setSelectedVendor] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState([]);
  const [saving, setSaving] = useState(false);

  // Add / Edit modal: null when closed, otherwise { mode: 'add' | 'edit', target }
  const [formModal, setFormModal] = useState(null);

  const [mappings, setMappings] = useState([]);
  const [mappingsLoading, setMappingsLoading] = useState(false);
  const [mappingsError, setMappingsError] = useState(null);

  const [searchText, setSearchText] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState('');

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [viewingVendorModal, setViewingVendorModal] = useState(null);

  const fetchVendors = useCallback(async () => {
    setVendorsLoading(true);
    setVendorsError(null);
    try {
      const res = await getAllActiveVendors();
      const raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
      const list = Array.isArray(raw) ? raw : Object.values(raw);
      setVendors(filterActiveApprovedVendors(list).map(normalizeVendor));
    } catch (err) {
      console.error(err);
      setVendorsError(getApiErrorMessage(err, 'Failed to load vendors.'));
    } finally {
      setVendorsLoading(false);
    }
  }, []);

  const fetchUnits = useCallback(async () => {
    setUnitsLoading(true);
    setUnitsError(null);

    try {
      const res = await getOrganizationByType(OrgTypes.OUTLET);
      const rawUnits =
        res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
      const list = Array.isArray(rawUnits)
        ? rawUnits
        : Object.values(rawUnits);
      setUnits(list.map(normalizeUnit));
    } catch (err) {
      console.error(err);
      setUnitsError(getApiErrorMessage(err, 'Failed to load units.'));
    } finally {
      setUnitsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors();
    fetchUnits();
  }, [fetchVendors, fetchUnits]);

  const retryLookups = useCallback(() => {
    if (vendorsError) fetchVendors();
    if (unitsError) fetchUnits();
  }, [vendorsError, unitsError, fetchVendors, fetchUnits]);

  const fetchMappings = async () => {
    setMappingsLoading(true);
    setMappingsError(null);
    try {
      const res = await getAllVendorOutletMappings();
      const raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
      const list = Array.isArray(raw) ? raw : Object.values(raw);

      const vendorsById = new Map(vendors.map((v) => [v.id, v]));
      const unitsById = new Map(units.map((u) => [u.id, u]));

      setMappings(groupMappings(list, vendorsById, unitsById));
    } catch (err) {
      console.error(err);
      setMappingsError('Failed to load mappings.');
    } finally {
      setMappingsLoading(false);
    }
  };

  useEffect(() => {
    if (vendors.length === 0 && units.length === 0) return;
    fetchMappings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendors, units]);

  const filteredMappings = useMemo(() => {
    const term = searchText.trim().toLowerCase();

    return mappings.filter((m) => {
      const vendorName = m.vendor?.name?.toLowerCase() ?? '';
      const unitNames = (m.units || [])
        .map((u) => u.name.toLowerCase())
        .join(', ');

      const matchesSearch =
        !term || vendorName.includes(term) || unitNames.includes(term);
      const matchesVendor =
        !vendorFilter || String(m.vendor?.id) === String(vendorFilter);
      const matchesUnit =
        !unitFilter ||
        (m.units || []).some((u) => String(u.id) === String(unitFilter));

      return matchesSearch && matchesVendor && matchesUnit;
    });
  }, [mappings, searchText, vendorFilter, unitFilter]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchText, vendorFilter, unitFilter]);

  const openEditModal = (row) =>
    setFormModal({
      mode: 'edit',
      target: { vendor: row.vendor, units: row.units || [] },
    });
  const closeFormModal = () => setFormModal(null);

  const handleFormSaved = async () => {
    setFormModal(null);
    await fetchMappings();
  };

  const handleSaveMapping = async () => {
    if (!selectedVendor || selectedUnits.length === 0) return;

    setSaving(true);
    setMappingsError(null);
    try {
      await assignVendorOutletMapping({
        outletIds: selectedUnits.map((u) => u.id),
        username: getEmailFromToken(),
        vendorId: selectedVendor.id,
      });

      await fetchMappings();
      setSelectedVendor(null);
      setSelectedUnits([]);
      notify.success('Vendor unit mapping saved successfully.');
    } catch (err) {
      console.error(err);
      const msg = getApiErrorMessage(err, 'Failed to save mapping.');
      setMappingsError(msg);
      notify.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const openDeleteConfirm = (row) => {
    setDeleteTarget({
      type: 'row',
      vendorId: row.vendor.id,
      name: `${row.vendor?.name} - ${(row.units || []).map((u) => u.name).join(', ')}`,
    });
    setShowDeleteConfirm(true);
  };

  const openRemoveUnitConfirm = (vendorId, unit) => {
    setDeleteTarget({
      type: 'unit',
      vendorId,
      unitId: unit.id,
      name: unit.name,
    });
    setShowDeleteConfirm(true);
  };

  const closeDeleteConfirm = () => {
    if (deleteLoading) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setDeleteLoading(true);
    try {
      if (deleteTarget.type === 'unit') {
        await deleteVendorOutletMapping(
          deleteTarget.vendorId,
          deleteTarget.unitId,
        );
        if (viewingVendorModal && viewingVendorModal.vendor?.id === deleteTarget.vendorId) {
          setViewingVendorModal((prev) => ({
            ...prev,
            units: (prev.units || []).filter((u) => u.id !== deleteTarget.unitId),
          }));
        }
      } else {
        await deleteVendorOutletMappingByVendor(deleteTarget.vendorId);
        if (viewingVendorModal && viewingVendorModal.vendor?.id === deleteTarget.vendorId) {
          setViewingVendorModal(null);
        }
      }
      await fetchMappings();
    } catch (err) {
      console.error(err);
      setMappingsError('Failed to delete mapping.');
    } finally {
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      setDeleteLoading(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="text-gray-500 font-semibold whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-500">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 36,
      },
      {
        id: 'vendor',
        accessorFn: (row) => row.vendor?.name,
        header: ({ column }) => (
          <DataGridColumnHeader title="Vendor Name" column={column} className="whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-medium text-xs text-gray-800 leading-none truncate">
              {row.original.vendor?.name}
            </p>
          </div>
        ),
        enableSorting: false,
        size: 190,
      },
      {
        id: 'gstRegisteredName',
        accessorFn: (row) => row.vendor?.gstRegisteredName,
        header: ({ column }) => (
          <DataGridColumnHeader title="Registered Company Name" column={column} className="whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.vendor?.gstRegisteredName || '—'}
          />
        ),
        enableSorting: false,
        size: 220,
      },
      {
        id: 'units',
        header: ({ column }) => (
          <DataGridColumnHeader title="Assigned Units" column={column} className="whitespace-nowrap" />
        ),
        cell: ({ row }) => {
          const rowUnits = row.original.units || [];

          const visibleUnits = rowUnits.slice(0, 4);
          const remainingUnits = rowUnits.slice(4);
          const hasMore = remainingUnits.length > 0;

          return (
            <div className="flex flex-wrap gap-1.5 items-center">
              {visibleUnits.map((u) => (
                <span
                  key={u.id}
                  className="flex items-center gap-1 bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap"
                >
                  {u.name}

                  {canDelete && (
                    <X
                      size={12}
                      className="cursor-pointer hover:text-red-500"
                      onClick={() =>
                        openRemoveUnitConfirm(row.original.vendor.id, u)
                      }
                    />
                  )}
                </span>
              ))}

              {hasMore && (
                <button
                  type="button"
                  onClick={() =>
                    setViewingVendorModal({
                      vendor: row.original.vendor,
                      units: rowUnits,
                    })
                  }
                  className="inline-flex items-center bg-[#F0F6FC] hover:bg-[#E0EDFA] text-[#084E92] border border-[#E0EDFA] text-xs font-semibold px-2 py-0.5 rounded-full cursor-pointer transition whitespace-nowrap"
                >
                  +{remainingUnits.length} more
                </button>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 280,
      },
      {
        id: 'actions',
        header: () => (
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">
            Actions
          </span>
        ),
        cell: ({ row }) =>
          canEdit || canDelete ? (
            <div className="flex items-center gap-3">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEditModal(row.original)}
                  className="text-[#084E92] hover:text-[#073e77] cursor-pointer transition"
                  title="Edit Mapping (add units)"
                  aria-label="Edit mapping"
                >
                  <Pencil size={16} />
                </button>
              )}
              {canDelete && (
                <Trash2
                  size={18}
                  className="text-red-300 cursor-pointer hover:text-red-700"
                  onClick={() => openDeleteConfirm(row.original)}
                />
              )}
            </div>
          ) : null,
        enableSorting: false,
        size: 80,
      },
    ],
    [canEdit, canDelete, pagination, units],
  );

  const table = useReactTable({
    data: filteredMappings,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Vendor & Unit Mapping" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-5">
        {/* Page header */}
        <PageHeader
          title="Vendor Unit Mapping"
          description=""
        />

        <PageErrorAlert
          error={unitsError || vendorsError}
          onRetry={retryLookups}
          className="mb-0"
        />
        <PageErrorAlert
          error={mappingsError}
          onRetry={fetchMappings}
          className="mb-0"
        />

        {/* Vendor Mapping Details */}
        {(canAdd || canEdit) && (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-2xs">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-3.5 items-end">
              <SingleSelectDropdown
                label="Vendor Name"
                placeholder={
                  vendorsLoading
                    ? 'Loading vendors...'
                    : vendorsError
                      ? 'Unable to load vendors'
                      : 'Select vendor...'
                }
                options={vendors}
                selected={selectedVendor}
                onChange={setSelectedVendor}
                loading={vendorsLoading}
                disabled={Boolean(vendorsError) && vendors.length === 0}
                required
              />

              <MultiSelectDropdown
                label="Unit Selection"
                placeholder={
                  unitsLoading
                    ? 'Loading units...'
                    : unitsError
                      ? 'Unable to load units'
                      : 'Select units...'
                }
                options={units}
                selected={selectedUnits}
                onChange={setSelectedUnits}
                loading={unitsLoading}
                disabled={Boolean(unitsError) && units.length === 0}
                required
              />

              <button
                type="button"
                onClick={handleSaveMapping}
                disabled={saving || !selectedVendor || selectedUnits.length === 0}
                className="h-10 px-5 bg-[#084E92] hover:bg-[#073e77] active:scale-[0.99] text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-2xs disabled:bg-slate-200/80 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Link2 size={15} />
                )}
                {saving ? 'Saving...' : 'Save Mapping'}
              </button>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <SearchBar
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onClear={() => setSearchText('')}
              placeholder="Search by vendor, registered company, or unit..."
            />
          </div>

          <Select
            value={vendorFilter || 'all'}
            onValueChange={(value) =>
              setVendorFilter(value === 'all' ? '' : value)
            }
          >
            <SelectTrigger className="w-full sm:w-48 h-10 border-[#C3C6D1] rounded-xl bg-white text-sm">
              <SelectValue placeholder="Filter by Vendor" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Vendors</SelectItem>
              {vendors.map((v) => (
                <SelectItem key={v.id} value={String(v.id)}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <CompanyScopeFilter className="w-full sm:w-56" />

          <Select
            value={unitFilter || 'all'}
            onValueChange={(value) =>
              setUnitFilter(value === 'all' ? '' : value)
            }
          >
            <SelectTrigger className="w-full sm:w-48 h-10 border-[#C3C6D1] rounded-xl bg-white text-sm">
              <SelectValue placeholder="Filter by Unit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Units</SelectItem>
              {units.map((u) => (
                <SelectItem key={u.id} value={String(u.id)}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Listing Table */}
        <div className="w-full border border-gray-200 rounded-2xl overflow-hidden shadow-2xs bg-white">
          {mappingsLoading && (
            <div className="flex items-center gap-2 text-xs text-gray-500 px-4 py-3 border-b border-gray-100">
              <Loader2 size={14} className="animate-spin text-[#084E92]" />
              <span>Loading mappings...</span>
            </div>
          )}

          <DataGrid
            table={table}
            recordCount={filteredMappings.length}
            isLoading={mappingsLoading}
            emptyMessage={
              mappings.length === 0
                ? 'No vendor mappings yet. Use "Add Mapping" to create one.'
                : 'No mappings match the current filters.'
            }
            className="rounded-2xl"
            tableLayout={{
              dense: true,
              width: 'fixed',
              cellBorder: true,
              headerBorder: true,
              rowBorder: true,
            }}
          >
            <Card className="border-0 shadow-none rounded-2xl">
              <CardTable className="w-full overflow-x-hidden">
                <DataGridTable />
              </CardTable>
              <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                <DataGridPagination />
              </CardFooter>
            </Card>
          </DataGrid>

        </div>
      </div>

      <VendorUnitMappingFormModal
        open={!!formModal}
        mode={formModal?.mode}
        target={formModal?.target}
        onClose={closeFormModal}
        onSaved={handleFormSaved}
        vendors={vendors}
        vendorsLoading={vendorsLoading}
        units={units}
        unitsLoading={unitsLoading}
        mappings={mappings}
      />

      <AssignedUnitsModal
        isOpen={!!viewingVendorModal}
        onClose={() => setViewingVendorModal(null)}
        vendor={viewingVendorModal?.vendor}
        units={viewingVendorModal?.units}
        onRemoveUnit={openRemoveUnitConfirm}
        canDelete={canDelete}
      />

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.name}
        saving={deleteLoading}
      />
    </Container>
  );
};

export default VendorUnitMapping;