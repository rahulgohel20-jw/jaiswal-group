import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Lock, X } from 'lucide-react';

/**
 * Multi-select combobox: type directly in the field, no need to open first.
 * (Moved out of RowCategoryBrandMapping.jsx so the Add/Edit modal can reuse it.)
 *
 * - `lockedIds`: ids that are shown as selected but cannot be removed
 *   (used in Edit mode for brands that are already mapped).
 * - `hasError`: renders a red border.
 * - `onTouched`: called when the user leaves the dropdown after opening it.
 */
const BrandMultiSelectDropdown = ({
  id,
  label,
  placeholder,
  options,
  selected,
  onChange,
  loading,
  lockedIds = [],
  hasError = false,
  disabled = false,
  onTouched,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);
  const openRef = useRef(false);
  const onTouchedRef = useRef(onTouched);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    onTouchedRef.current = onTouched;
  }, [onTouched]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        if (openRef.current) onTouchedRef.current?.();
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const lockedSet = useMemo(
    () => new Set(lockedIds.map((v) => String(v))),
    [lockedIds],
  );
  const isLocked = (optionId) => lockedSet.has(String(optionId));

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((o) => (o.name ?? '').toLowerCase().includes(term));
  }, [options, query]);

  const isSelected = (optionId) =>
    selected.some((s) => String(s.id) === String(optionId));

  const toggleOption = (option) => {
    if (isLocked(option.id)) return;
    if (isSelected(option.id)) {
      onChange(selected.filter((s) => String(s.id) !== String(option.id)));
    } else {
      onChange([...selected, option]);
    }
    setQuery('');
    inputRef.current?.focus();
  };

  const removeOption = (optionId) => {
    if (isLocked(optionId)) return;
    onChange(selected.filter((s) => String(s.id) !== String(optionId)));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Backspace' && !query && selected.length > 0) {
      const last = selected[selected.length - 1];
      if (!isLocked(last.id)) removeOption(last.id);
    }
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      {label && (
        <label
          htmlFor={id}
          className="text-sm font-medium text-[#1B1B1F] mb-1.5 block"
        >
          {label}
        </label>
      )}

      <div
        onClick={() => {
          if (disabled) return;
          setOpen(true);
          inputRef.current?.focus();
        }}
        className={`min-h-11 w-full border rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 bg-white transition ${
          hasError ? 'border-red-400' : 'border-[#C3C6D1]'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-text'}`}
      >
        {selected.map((item) => {
          const locked = isLocked(item.id);
          return (
            <span
              key={item.id}
              className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-1 rounded-md"
              title={locked ? 'Already mapped' : undefined}
            >
              {item.name}
              {locked ? (
                <Lock size={10} className="opacity-60" />
              ) : (
                !disabled && (
                  <X
                    size={12}
                    className="cursor-pointer hover:text-red-500"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeOption(item.id);
                    }}
                  />
                )
              )}
            </span>
          );
        })}

        <input
          id={id}
          ref={inputRef}
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={selected.length === 0 ? placeholder : ''}
          className="flex-1 min-w-[80px] text-sm outline-none py-1 bg-transparent disabled:cursor-not-allowed"
          autoComplete="off"
        />

        <ChevronDown size={16} className="ml-auto text-gray-400 shrink-0" />
      </div>

      {open && !disabled && (
        <div className="absolute z-20 mt-1 w-full bg-white border border-[#C3C6D1] rounded-lg shadow-lg max-h-56 overflow-y-auto">
          {loading && (
            <p className="px-3 py-2 text-sm text-gray-400">Loading...</p>
          )}

          {!loading && filteredOptions.length === 0 && (
            <p className="px-3 py-2 text-sm text-gray-400">No results found.</p>
          )}

          {!loading &&
            filteredOptions.map((option) => {
              const locked = isLocked(option.id);
              return (
                <label
                  key={option.id}
                  className={`flex items-center gap-2 px-3 py-2 text-sm ${
                    locked
                      ? 'text-gray-400 cursor-not-allowed'
                      : 'hover:bg-[#F4F7FF] cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected(option.id)}
                    disabled={locked}
                    onChange={() => toggleOption(option)}
                    className="accent-[#084E92]"
                  />
                  <span className="flex-1">{option.name}</span>
                  {locked && (
                    <span className="text-[10px] uppercase tracking-wide">
                      Mapped
                    </span>
                  )}
                </label>
              );
            })}
        </div>
      )}
    </div>
  );
};

export default BrandMultiSelectDropdown;
