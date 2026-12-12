import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

/* -----------------------------------------------------------------------
 * Searchable Multi-Select for Brands
 * -------------------------------------------------------------------- */
const BrandMultiSelect = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  required = false,
  hasError = false,
  disabled = false,
  emptyText = 'No brands found.',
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

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name ?? o.label ?? '').toLowerCase().includes(term));
  }, [options, query]);

  const isSelected = (id) => selected.some((s) => s.id === id);

  const toggleOption = (option) => {
    if (isSelected(option.id)) {
      onChange(selected.filter((s) => s.id !== option.id));
    } else {
      onChange([...selected, option]);
    }
    setQuery('');
    inputRef.current?.focus();
  };

  const removeOption = (id) => {
    onChange(selected.filter((s) => s.id !== id));
  };

  const isAllSelected = options.length > 0 && selected.length === options.length;

  const toggleSelectAll = () => {
    if (isAllSelected) {
      onChange([]);
    } else {
      onChange([...options]);
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs font-semibold text-gray-700 block">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
        {selected.length > 0 && (
          <span className="text-[11px] font-semibold text-[#084E92] bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded-md">
            {selected.length} selected
          </span>
        )}
      </div>

      <div
        onClick={() => {
          if (disabled) return;
          setOpen(true);
          inputRef.current?.focus();
        }}
        className={`min-h-10 w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 bg-white transition shadow-2xs ${
          hasError ? 'border-red-400' : 'border-gray-200 hover:border-gray-300'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-text'}`}
      >
        {isAllSelected ? (
          <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2.5 py-1 rounded-md">
            All Brands Selected ({options.length})
            <X
              size={12}
              className="cursor-pointer hover:text-red-500 ml-1"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
            />
          </span>
        ) : selected.length > 3 ? (
          <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2.5 py-1 rounded-md">
            {selected.length} brands selected
            <X
              size={12}
              className="cursor-pointer hover:text-red-500 ml-1"
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
            />
          </span>
        ) : (
          selected.map((item) => (
            <span
              key={item.id}
              className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded"
            >
              <span className="truncate max-w-28">{item.name}</span>
              <X
                size={12}
                className="cursor-pointer hover:text-red-500 shrink-0"
                onClick={(e) => {
                  e.stopPropagation();
                  removeOption(item.id);
                }}
              />
            </span>
          ))
        )}

        <input
          ref={inputRef}
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={selected.length === 0 ? placeholder : ''}
          className="flex-1 min-w-22.5 text-xs sm:text-sm outline-none py-1 bg-transparent placeholder:text-gray-400 disabled:cursor-not-allowed"
        />

        <ChevronDown
          size={15}
          className={`ml-auto text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-[#C3C6D1] rounded-xl shadow-xl max-h-60 overflow-hidden flex flex-col animate-in fade-in-50 duration-100">
          <div className="overflow-y-auto divide-y divide-gray-50 text-xs">
            {loading && (
              <p className="px-3 py-2.5 text-gray-400">Loading brands...</p>
            )}

            {!loading && filteredOptions.length === 0 && (
              <p className="px-3 py-2.5 text-gray-400 text-center">
                {query.trim() ? 'No brands found.' : emptyText}
              </p>
            )}

            {!loading && options.length > 0 && !query.trim() && (
              <label className="flex items-center gap-2 px-3 py-2 font-semibold text-[#084E92] hover:bg-blue-50/70 border-b border-gray-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="accent-[#084E92] rounded"
                />
                All Brands ({options.length})
              </label>
            )}

            {!loading &&
              filteredOptions.map((option) => (
                <label
                  key={option.id}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-gray-700 hover:bg-blue-50/70 cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    checked={isSelected(option.id)}
                    onChange={() => toggleOption(option)}
                    className="accent-[#084E92] rounded"
                  />
                  <span className={`truncate ${isSelected(option.id) ? 'font-semibold text-[#084E92]' : ''}`}>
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

export default BrandMultiSelect;
