import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, X } from 'lucide-react';

/**
 * Searchable multi-select dropdown for Brands with selected chips.
 * Disabled until a Category is chosen.
 */
const BrandMultiSelect = ({
  label = 'Brands',
  placeholder = 'Select brands...',
  disabledPlaceholder = 'Select a category first',
  options = [],
  selected = [],
  onChange,
  loading = false,
  disabled = false,
  required = false,
  headerAction = null,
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

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery('');
    }
  }, [disabled]);

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name ?? '').toLowerCase().includes(term));
  }, [options, query]);

  const isSelected = (id) => selected.some((s) => Number(s.id) === Number(id));

  const toggleOption = (option) => {
    if (disabled) return;
    if (isSelected(option.id)) {
      onChange(selected.filter((s) => Number(s.id) !== Number(option.id)));
    } else {
      onChange([...selected, option]);
    }
    setQuery('');
    inputRef.current?.focus();
  };

  const removeOption = (id) => {
    if (disabled) return;
    onChange(selected.filter((s) => Number(s.id) !== Number(id)));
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
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-semibold text-[#1B1B1F] block">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        <div className="flex items-center gap-2">
          {selected.length > 0 && (
            <span className="text-[11px] font-semibold text-[#084E92] bg-[#EFF4FF] px-1.5 py-0.5 rounded-md">
              {selected.length} selected
            </span>
          )}
          {headerAction}
        </div>
      </div>

      <div
        role="combobox"
        aria-expanded={open}
        aria-disabled={disabled}
        aria-label={label}
        onClick={() => {
          if (disabled) return;
          setOpen(true);
          inputRef.current?.focus();
        }}
        className={`min-h-10.5 w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition ${
          disabled
            ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
            : 'bg-white border-[#C3C6D1] hover:border-gray-400 focus-within:border-[#084E92] focus-within:ring-2 focus-within:ring-[#084E92]/15 cursor-text'
        }`}
      >
        {selected.map((item) => (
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
            disabled
              ? disabledPlaceholder
              : loading
                ? 'Loading brands...'
                : selected.length === 0
                  ? placeholder
                  : ''
          }
          className="flex-1 min-w-24 text-xs sm:text-sm outline-none py-0.5 bg-transparent placeholder:text-gray-400 disabled:cursor-not-allowed"
        />

        <div className="flex items-center gap-1 ml-auto shrink-0">
          {loading && <Loader2 size={14} className="animate-spin text-[#084E92]" />}
          {selected.length > 0 && !disabled && (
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
              <span>Loading category brands...</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <p className="px-3 py-3 text-xs text-gray-400 text-center">
              {options.length === 0
                ? 'No brands mapped to this category.'
                : 'No matching brands found.'}
            </p>
          ) : (
            <div className="divide-y divide-gray-50">
              {options.length > 1 && !query.trim() && (
                <label className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#084E92] hover:bg-[#F4F7FF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="accent-[#084E92] rounded"
                  />
                  <span>Select All ({options.length})</span>
                </label>
              )}

              {filteredOptions.map((option) => {
                const checked = isSelected(option.id);
                return (
                  <label
                    key={option.id}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#F4F7FF] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOption(option)}
                      className="accent-[#084E92] rounded"
                    />
                    <span className={checked ? 'font-semibold text-[#084E92]' : ''}>
                      {option.name}
                    </span>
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

export default BrandMultiSelect;

