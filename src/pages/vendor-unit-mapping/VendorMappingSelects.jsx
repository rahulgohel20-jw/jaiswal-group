import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export const SingleSelectDropdown = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  required = false,
  hasError = false,
  disabled = false,
  emptyText,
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
      <label className="text-xs font-semibold text-gray-700 mb-1.5 block">
        {label} {required && <span className="text-red-500">*</span>}
      </label>

      <div
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`h-10 w-full border rounded-xl px-3.5 flex items-center justify-between gap-2 bg-white transition shadow-2xs ${
          hasError ? 'border-red-400' : 'border-gray-200 hover:border-gray-300'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span
          className={`text-xs sm:text-sm truncate ${selected ? 'font-medium text-gray-900' : 'text-gray-400'}`}
        >
          {selected ? selected.name : placeholder}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {selected && !disabled && (
            <X
              size={14}
              className="text-gray-400 hover:text-red-500 transition"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
            />
          )}
          <ChevronDown size={15} className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-hidden flex flex-col animate-in fade-in-50 duration-100">
          <div className="relative border-b border-gray-100 bg-gray-50/50">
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
              <p className="px-3 py-2.5 text-xs text-gray-400">Loading vendors...</p>
            )}

            {!loading && filteredOptions.length === 0 && (
              <p className="px-3 py-2.5 text-xs text-gray-400">
                {query.trim() ? 'No vendors found.' : emptyText || 'No vendors found.'}
              </p>
            )}

            {!loading &&
              filteredOptions.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => handlePick(option)}
                  className={`w-full text-left px-3.5 py-2 text-xs sm:text-sm transition flex items-center justify-between ${selected?.id === option.id
                    ? 'bg-blue-50 text-[#084E92] font-semibold'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                    }`}
                >
                  <span>{option.name}</span>
                  {selected?.id === option.id && (
                    <span className="text-[#084E92] text-xs font-bold">✓</span>
                  )}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const MultiSelectDropdown = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  required = false,
  hasError = false,
  disabled = false,
  emptyText,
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
    if (isSelected(option.id)) {
      onChange(selected.filter((s) => s.id !== option.id));
    } else {
      onChange([...selected, option]);
    }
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
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`min-h-10 w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 bg-white transition shadow-2xs ${
          hasError ? 'border-red-400' : 'border-gray-200 hover:border-gray-300'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        {selected.length === 0 && (
          <span className="text-gray-400 text-xs sm:text-sm px-1">{placeholder}</span>
        )}

        {isAllSelected ? (
          <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2.5 py-1 rounded-md">
            All Units Selected ({options.length})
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
              className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-1 rounded-md"
            >
              {item.name}
              <X
                size={12}
                className="cursor-pointer hover:text-red-500"
                onClick={(e) => {
                  e.stopPropagation();
                  removeOption(item.id);
                }}
              />
            </span>
          ))
        )}

        <ChevronDown size={15} className={`ml-auto text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-hidden flex flex-col animate-in fade-in-50 duration-100">
          <div className="relative border-b border-gray-100 bg-gray-50/50">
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
              <p className="px-3 py-2.5 text-xs text-gray-400">Loading units...</p>
            )}

            {!loading && filteredOptions.length === 0 && (
              <p className="px-3 py-2.5 text-xs text-gray-400">
                {query.trim() ? 'No units found.' : emptyText || 'No units found.'}
              </p>
            )}

            {/* "All Units" checkbox option */}
            {!loading && options.length > 0 && !query.trim() && (
              <label className="flex items-center gap-2 px-3 py-2 text-sm font-semibold border-b border-gray-100 hover:bg-[#F4F7FF] cursor-pointer text-[#084E92]">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="accent-[#084E92]"
                />
                All Units ({options.length})
              </label>
            )}

            {!loading &&
              filteredOptions.map((option) => (
                <label
                  key={option.id}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-blue-50 hover:text-[#084E92] cursor-pointer transition"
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
