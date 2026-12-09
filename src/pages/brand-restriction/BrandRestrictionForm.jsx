import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, ShieldBan, X } from 'lucide-react';
import SearchableSelect from '@/utils/SearchableSelect';
import { ALL_SUB_OUTLETS_VALUE } from './brandRestrictionModel';

const BrandRestrictionMultiSelect = ({
  options = [],
  selectedIds = [],
  restrictedBrandIds = new Set(),
  onChange,
  loading = false,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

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

  const selectedSet = useMemo(
    () => new Set(selectedIds.map(Number)),
    [selectedIds]
  );

  const selectedObjects = useMemo(
    () => options.filter((o) => selectedSet.has(Number(o.id))),
    [options, selectedSet]
  );

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name || '').toLowerCase().includes(term));
  }, [options, query]);

  const toggleOption = (option) => {
    const id = Number(option.id);
    if (disabled || restrictedBrandIds.has(id)) return;
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => Number(x) !== id));
    } else {
      onChange([...selectedIds, id]);
    }
    setQuery('');
    inputRef.current?.focus();
  };

  const removeOption = (id) => {
    if (disabled) return;
    onChange(selectedIds.filter((x) => Number(x) !== Number(id)));
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-semibold text-[#1B1B1F] block">
          Brands to Restrict <span className="text-rose-500">*</span>
        </label>
        {selectedIds.length > 0 && (
          <span className="text-[11px] font-semibold text-[#084E92] bg-[#EFF4FF] px-1.5 py-0.5 rounded-md">
            {selectedIds.length} selected
          </span>
        )}
      </div>

      <div
        role="combobox"
        aria-expanded={open}
        aria-disabled={disabled}
        aria-label="Brands to Restrict"
        onClick={() => {
          if (disabled) return;
          setOpen(true);
          inputRef.current?.focus();
        }}
        className={`min-h-10.5 w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition ${disabled
            ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
            : 'bg-white border-[#C3C6D1] hover:border-gray-400 focus-within:border-[#084E92] focus-within:ring-2 focus-within:ring-[#084E92]/15 cursor-text'
          }`}
      >
        {selectedObjects.map((item) => (
          <span
            key={item.id}
            className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded-md border border-blue-100"
          >
            <span className="truncate max-w-28">{item.name}</span>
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
        ))}

        <input
          ref={inputRef}
          type="text"
          value={query}
          disabled={disabled}
          onFocus={() => !disabled && setOpen(true)}
          onChange={(e) => {
            if (disabled) return;
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={
            loading
              ? 'Loading brands...'
              : selectedObjects.length === 0
                ? 'Select brands to restrict...'
                : ''
          }
          className="flex-1 min-w-28 text-xs sm:text-sm outline-none py-0.5 bg-transparent placeholder:text-gray-400"
        />

        <div className="flex items-center gap-1 ml-auto shrink-0">
          {loading && <Loader2 size={14} className="animate-spin text-[#084E92]" />}
          {selectedIds.length > 0 && !disabled && (
            <button
              type="button"
              aria-label="Clear selected brands"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
                setQuery('');
              }}
              className="text-gray-400 hover:text-rose-500 cursor-pointer p-0.5"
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
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-[#C3C6D1] rounded-xl shadow-lg max-h-60 overflow-y-auto">
          {loading ? (
            <div className="px-3 py-3 text-xs text-gray-500 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-[#084E92]" />
              <span>Loading active brands...</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <p className="px-3 py-3 text-xs text-gray-400 text-center">No brands found.</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {filteredOptions.map((option) => {
                const isAlreadyRestricted = restrictedBrandIds.has(Number(option.id));
                const checked = selectedSet.has(Number(option.id));
                return (
                  <label
                    key={option.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm ${isAlreadyRestricted
                        ? 'bg-gray-50 text-gray-400 cursor-not-allowed'
                        : 'text-gray-700 hover:bg-[#F4F7FF] cursor-pointer'
                      }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked || isAlreadyRestricted}
                        disabled={isAlreadyRestricted}
                        onChange={() => toggleOption(option)}
                        className="accent-[#084E92] rounded disabled:cursor-not-allowed"
                      />
                      <span
                        className={`truncate ${checked && !isAlreadyRestricted ? 'font-semibold text-[#084E92]' : ''
                          }`}
                      >
                        {option.name}
                      </span>
                    </span>
                    {isAlreadyRestricted && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                        Already restricted
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const BrandRestrictionForm = ({
  outlets = [],
  loadingOutlets = false,
  selectedOutletId = '',
  onOutletChange,
  subOutlets = [],
  loadingSubOutlets = false,
  selectedSubOutletId = ALL_SUB_OUTLETS_VALUE,
  onSubOutletChange,
  brands = [],
  loadingBrands = false,
  selectedBrandIds = [],
  onBrandsChange,
  restrictedBrandIds = new Set(),
  saving = false,
  onSave,
}) => {
  const outletOptions = useMemo(
    () => outlets.map((o) => ({ value: String(o.id), label: o.name })),
    [outlets]
  );

  const subOutletOptions = useMemo(
    () => [
      { value: ALL_SUB_OUTLETS_VALUE, label: 'All Sub Units' },
      ...subOutlets.map((s) => ({ value: String(s.id), label: s.name })),
    ],
    [subOutlets]
  );

  const canSave = !saving && Boolean(selectedOutletId) && selectedBrandIds.length > 0;

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
        <div className="lg:col-span-3">
          <label className="text-xs font-semibold text-[#1B1B1F] mb-1 block">
            Unit <span className="text-rose-500">*</span>
          </label>
          <SearchableSelect
            name="outletId"
            value={selectedOutletId}
            onChange={(e) => onOutletChange(String(e?.target?.value ?? ''))}
            options={outletOptions}
            placeholder={loadingOutlets ? 'Loading units...' : 'Select Unit...'}
            loading={loadingOutlets}
          />
        </div>

        <div className="lg:col-span-3">
          <label className="text-xs font-semibold text-[#1B1B1F] mb-1 block">
            Sub Unit
          </label>
          <SearchableSelect
            name="subOutletId"
            value={selectedSubOutletId}
            onChange={(e) =>
              onSubOutletChange(String(e?.target?.value || ALL_SUB_OUTLETS_VALUE))
            }
            options={subOutletOptions}
            placeholder={
              !selectedOutletId
                ? 'Select a unit first'
                : loadingSubOutlets
                  ? 'Loading sub units...'
                  : 'All Sub Units'
            }
            disabled={!selectedOutletId || loadingSubOutlets}
            loading={loadingSubOutlets}
            isClearable={false}
          />
        </div>

        <div className="lg:col-span-4">
          <BrandRestrictionMultiSelect
            options={brands}
            selectedIds={selectedBrandIds}
            restrictedBrandIds={restrictedBrandIds}
            onChange={onBrandsChange}
            loading={loadingBrands}
          />
        </div>

        <div className="lg:col-span-2">
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            className="h-10.5 w-full px-4 bg-[#084E92] hover:bg-[#073e77] text-white rounded-xl inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <ShieldBan size={15} />
            )}
            <span>{saving ? 'Saving...' : 'Save Restriction'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default BrandRestrictionForm;