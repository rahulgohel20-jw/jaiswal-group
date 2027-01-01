import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, X } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

/**
 * Shared popover multi-select filter with search, "All" toggle,
 * single-item chip, and multi-item count / all-selected pill.
 */
export const MultiSelectFilter = ({
  options = [],
  selected = [],
  onChange,
  disabled = false,
  hasError = false,
  loading = false,
  placeholder = 'Select options...',
  loadingPlaceholder = 'Loading...',
  allLabel = 'All',
  allSelectedLabel,
  emptyText = 'No options found.',
  resolveFallbackName,
  fallbackLabelPrefix = 'Item',
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onSearch,
  loadMoreLabel = 'Loading more...',
  className = '',
  contentClassName = '',
}) => {
  const observerRef = useRef(null);
  const scrollContainerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []);

  const sentinelCallback = useCallback(
    (node) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      if (!node || loadingMore || !hasMore) return;

      observerRef.current = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting && hasMore && !loadingMore) {
            onLoadMore?.();
          }
        },
        { root: scrollContainerRef.current, threshold: 0.1 }
      );

      observerRef.current.observe(node);
    },
    [loadingMore, hasMore, onLoadMore]
  );

  const handleScroll = useCallback(
    (e) => {
      const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
      if (scrollHeight - scrollTop - clientHeight < 80) {
        if (hasMore && !loadingMore && onLoadMore) {
          onLoadMore();
        }
      }
    },
    [hasMore, loadingMore, onLoadMore]
  );
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  const safeOptions = useMemo(() => (Array.isArray(options) ? options : []), [options]);
  const safeSelected = useMemo(
    () => (Array.isArray(selected) ? selected.map(String) : []),
    [selected]
  );

  const getOptionId = (opt) => String(opt?.id ?? opt?.value ?? '');
  const getOptionLabel = (opt) =>
    opt?.nameEnglish || opt?.name || opt?.label || '';

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return safeOptions;
    if (onSearch) {
      const localMatches = safeOptions.filter((o) =>
        getOptionLabel(o).toLowerCase().includes(term)
      );
      return localMatches.length > 0 ? localMatches : safeOptions;
    }
    return safeOptions.filter((o) =>
      getOptionLabel(o).toLowerCase().includes(term)
    );
  }, [safeOptions, query, onSearch]);

  const optionIdSet = useMemo(
    () => new Set(safeOptions.map((o) => getOptionId(o)).filter(Boolean)),
    [safeOptions]
  );

  const selectedSet = useMemo(() => new Set(safeSelected), [safeSelected]);
  const isSelected = (id) => selectedSet.has(String(id));

  const isAllSelected =
    safeOptions.length > 0 &&
    safeOptions.every((o) => selectedSet.has(getOptionId(o)));

  const toggleOption = (id) => {
    if (disabled || !onChange) return;
    const strId = String(id);
    if (isSelected(strId)) {
      onChange(safeSelected.filter((s) => s !== strId));
    } else {
      onChange([...safeSelected, strId]);
    }
  };

  const removeOption = (id) => {
    if (disabled || !onChange) return;
    const strId = String(id);
    onChange(safeSelected.filter((s) => s !== strId));
  };

  const toggleSelectAll = () => {
    if (disabled || !onChange) return;
    if (isAllSelected) {
      // Remove all currently listed options while preserving any out-of-scope selections
      onChange(safeSelected.filter((id) => !optionIdSet.has(id)));
    } else {
      const merged = new Set(safeSelected);
      safeOptions.forEach((o) => {
        const id = getOptionId(o);
        if (id) merged.add(id);
      });
      onChange(Array.from(merged));
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (disabled) return;
        setOpen(nextOpen);
        if (!nextOpen) {
          if (query) onSearch?.('');
          setQuery('');
        }
      }}
    >
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          className={`h-10 w-full border rounded-xl px-3 flex items-center gap-1.5 overflow-hidden transition-all ${
            disabled
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed pointer-events-none'
              : 'bg-white cursor-pointer hover:border-gray-400 focus-within:border-[#084E92] focus-within:ring-2 focus-within:ring-[#084E92]/15'
          } ${hasError ? 'border-red-500! bg-red-50/20' : 'border-[#C3C6D1]'} ${className}`}
        >
          {safeSelected.length > 1 ? (
            <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded shrink-0 max-w-[calc(100%-48px)]">
              <span className="truncate">
                {isAllSelected
                  ? allSelectedLabel || `${allLabel} (${safeOptions.length})`
                  : `${safeSelected.length} selected`}
              </span>
              {!disabled && (
                <X
                  size={12}
                  className="cursor-pointer hover:text-red-500 ml-0.5 shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange([]);
                  }}
                />
              )}
            </span>
          ) : (
            safeSelected.map((selectedId) => {
              const matchedObj = safeOptions.find(
                (o) => getOptionId(o) === String(selectedId)
              );
              const itemName =
                getOptionLabel(matchedObj) ||
                resolveFallbackName?.(selectedId) ||
                `${fallbackLabelPrefix} #${selectedId}`;

              return (
                <span
                  key={selectedId}
                  className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded min-w-0 max-w-[calc(100%-56px)]"
                >
                  <span className="truncate" title={itemName}>
                    {itemName}
                  </span>
                  {!disabled && (
                    <X
                      size={12}
                      className="cursor-pointer hover:text-red-500 shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeOption(selectedId);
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
              safeSelected.length === 0
                ? loading
                  ? loadingPlaceholder
                  : placeholder
                : ''
            }
            onClick={(e) => {
              e.stopPropagation();
              if (!open && !disabled) setOpen(true);
            }}
            onChange={(e) => {
              const nextQuery = e.target.value;
              setQuery(nextQuery);
              if (!open && !disabled) setOpen(true);
              onSearch?.(nextQuery);
            }}
            className="flex-1 min-w-4 bg-transparent text-sm text-gray-800 outline-none border-none p-0.5 placeholder:text-gray-400 cursor-text"
          />

          <div className="flex items-center gap-1 ml-auto shrink-0">
            {safeSelected.length > 0 && !disabled && (
              <X
                size={14}
                className="text-gray-400 hover:text-red-500 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange([]);
                  if (query) onSearch?.('');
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
        ref={scrollContainerRef}
        onScroll={handleScroll}
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={`p-1 w-(--radix-popover-trigger-width) min-w-64 max-h-60 overflow-y-auto bg-white border border-[#C3C6D1] rounded-xl shadow-xl z-50 text-xs ${contentClassName}`}
      >
        {loading ? (
          <p className="px-3 py-3 text-gray-400 text-center">
            {loadingPlaceholder}
          </p>
        ) : filteredOptions.length === 0 ? (
          <div className="px-3 py-3 text-center">
            <p className="text-gray-400">{emptyText}</p>
            {hasMore && onLoadMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={onLoadMore}
                className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#084E92] hover:underline disabled:opacity-60 cursor-pointer"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {loadMoreLabel}
                  </>
                ) : (
                  'Load more items'
                )}
              </button>
            )}
          </div>
        ) : (
          <>
            {safeOptions.length > 0 && !query.trim() && (
              <label className="flex items-center gap-2 px-3 py-2 font-semibold text-[#00376C] hover:bg-blue-50/70 rounded cursor-pointer border-b border-gray-100 mb-1">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="accent-[#00376C] rounded"
                />
                {allLabel} ({safeOptions.length})
              </label>
            )}

            {filteredOptions.map((opt) => {
              const optId = getOptionId(opt);
              return (
                <label
                  key={optId}
                  className="flex items-center gap-2 px-3 py-1.5 text-gray-700 hover:bg-blue-50/70 rounded cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={isSelected(optId)}
                    onChange={() => toggleOption(optId)}
                    className="accent-[#00376C] rounded"
                  />
                  <span className="truncate">{getOptionLabel(opt)}</span>
                </label>
              );
            })}
            {hasMore && (
              <div
                ref={sentinelCallback}
                className="px-3 py-2 flex items-center justify-center"
              >
                {loadingMore ? (
                  <span className="flex items-center gap-1.5 text-[11px] text-gray-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#084E92]" />
                    {loadMoreLabel}
                  </span>
                ) : (
                  <span className="h-1 w-full block" />
                )}
              </div>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default MultiSelectFilter;
