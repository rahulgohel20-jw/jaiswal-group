import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, BookOpen, ChevronDown, Loader2 } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import SearchableSelect from '@/utils/SearchableSelect';
import { getRecipeCosting } from '@/services/apiServices';
import {
  fetchMenuCategoryList,
  fetchFinishedFoodItemsPage,
} from '@/utils/finishedFoodCatalog';
import {
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import { notify } from '@/utils/toast';

const RecipeMultiSelect = ({
  options = [],
  selectedIds = [],
  resolveItemName,
  onToggle,
  onRemove,
  onClear,
  onSearch,
  onLoadMore,
  hasMore = false,
  loading = false,
  loadingMore = false,
  disabled = false,
  emptyText = 'No recipes found.',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const observerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (observerRef.current) observerRef.current.disconnect();
    };
  }, []);

  const sentinelCallback = useCallback(
    (node) => {
      if (observerRef.current) observerRef.current.disconnect();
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
      if (scrollHeight - scrollTop - clientHeight < 60) {
        if (hasMore && !loadingMore && onLoadMore) {
          onLoadMore();
        }
      }
    },
    [hasMore, loadingMore, onLoadMore]
  );

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    if (onSearch) {
      const localMatches = options.filter((o) =>
        (o.nameEnglish || o.name || '').toLowerCase().includes(term)
      );
      return localMatches.length > 0 ? localMatches : options;
    }
    return options.filter((o) =>
      (o.nameEnglish || o.name || '').toLowerCase().includes(term)
    );
  }, [options, query, onSearch]);

  const isSelected = (id) => selectedIds.includes(String(id));

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen && query) {
          setQuery('');
          onSearch?.('');
        }
      }}
    >
      <PopoverTrigger asChild>
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          className={`min-h-10 w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition-all ${
            disabled
              ? 'bg-gray-100 text-gray-400 cursor-not-allowed pointer-events-none'
              : 'bg-white cursor-pointer hover:border-gray-400 focus-within:border-[#084E92] focus-within:ring-2 focus-within:ring-[#084E92]/15'
          } border-[#C3C6D1]`}
        >
          {selectedIds.map((selectedId) => {
            const itemObj = options.find((o) => String(o.id) === String(selectedId));
            const name =
              itemObj?.nameEnglish ||
              itemObj?.name ||
              resolveItemName?.(selectedId) ||
              `Recipe #${selectedId}`;

            return (
              <span
                key={selectedId}
                className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded-md"
              >
                <span className="truncate max-w-44" title={name}>
                  {name}
                </span>
                {!disabled && (
                  <X
                    size={12}
                    className="cursor-pointer hover:text-red-500 shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(selectedId);
                    }}
                  />
                )}
              </span>
            );
          })}

          <input
            ref={inputRef}
            type="text"
            value={query}
            disabled={disabled}
            placeholder={
              selectedIds.length === 0
                ? loading && options.length === 0
                  ? 'Loading recipes...'
                  : 'Search and select menu recipe...'
                : ''
            }
            onClick={(e) => {
              e.stopPropagation();
              if (!open) setOpen(true);
            }}
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              onSearch?.(nextVal);
              if (!open) setOpen(true);
            }}
            className="flex-1 min-w-24 bg-transparent text-xs text-gray-800 outline-none border-none p-0.5 placeholder:text-gray-400 cursor-text"
          />

          <div className="flex items-center gap-1 ml-auto shrink-0">
            {loading && <Loader2 size={13} className="animate-spin text-[#084E92]" />}
            {selectedIds.length > 0 && !disabled && (
              <X
                size={14}
                className="text-gray-400 hover:text-red-500 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onClear();
                  setQuery('');
                  onSearch?.('');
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
        className="p-0 w-[--radix-popover-trigger-width] min-w-72 bg-white border border-[#C3C6D1] rounded-xl shadow-xl z-50 text-xs overflow-hidden"
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="p-1 max-h-60 overflow-y-auto"
        >
          {loading && filteredOptions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-4 text-gray-400">
              <Loader2 size={14} className="animate-spin text-[#084E92]" />
              Loading recipes...
            </div>
          ) : filteredOptions.length === 0 ? (
            <p className="px-3 py-3 text-gray-400 text-center">{emptyText}</p>
          ) : (
            <>
              {filteredOptions.map((opt) => {
                const optId = String(opt.id);
                const selected = isSelected(optId);
                const label = opt.nameEnglish || opt.name;

                return (
                  <label
                    key={optId}
                    className="flex items-center gap-2 px-3 py-2 text-gray-700 hover:bg-blue-50/70 rounded-lg cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggle(opt)}
                      className="accent-[#084E92] rounded"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                );
              })}

              {hasMore && (
                <div
                  ref={sentinelCallback}
                  className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-gray-400"
                >
                  {loadingMore ? (
                    <>
                      <Loader2 size={12} className="animate-spin text-[#084E92]" />
                      Loading more...
                    </>
                  ) : (
                    <span>Scroll for more</span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export const AddProductionRecipeModal = ({
  isOpen,
  onClose,
  onConfirm,
  mealStructureOptions = [],
  defaultShiftValue = 'ALL',
  defaultPax = 100,
  rateSources = [],
  organizationId,
  subOutletId,
  preselectedCategory = null,
  preselectedShiftValue = null,
  preselectedRateSource = null,
  excludeKitchenMenuItemIds = [],
}) => {
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const [selectedShiftValue, setSelectedShiftValue] = useState('');
  const [pax, setPax] = useState(String(defaultPax || 100));
  const [rateSource, setRateSource] = useState(preselectedRateSource || 'LAST_PURCHASE');

  const [menuItems, setMenuItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const itemCacheRef = useRef(new Map());
  const searchRef = useRef('');
  const searchTimerRef = useRef(null);
  const loadingMoreRef = useRef(false);
  const reqKeyRef = useRef('');

  const isCategoryLocked = Boolean(preselectedCategory?.name || preselectedCategory?.id);

  // Load menu categories once on open
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadCats = async () => {
      setLoadingCategories(true);
      try {
        const list = await fetchMenuCategoryList();
        if (!cancelled) setCategories(list);
      } catch (err) {
        console.warn('Failed to fetch menu categories:', err);
        if (!cancelled) setCategories([]);
      } finally {
        if (!cancelled) setLoadingCategories(false);
      }
    };
    loadCats();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Reset / initialize modal fields on open
  useEffect(() => {
    if (!isOpen) {
      setSelectedIds([]);
      setSearchTerm('');
      searchRef.current = '';
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      return;
    }

    const fallbackShift =
      (preselectedShiftValue &&
        mealStructureOptions.some((o) => String(o.value) === String(preselectedShiftValue)) &&
        String(preselectedShiftValue)) ||
      (defaultShiftValue &&
        defaultShiftValue !== 'ALL' &&
        mealStructureOptions.some((o) => String(o.value) === String(defaultShiftValue)) &&
        String(defaultShiftValue)) ||
      String(mealStructureOptions[0]?.value || '');

    setSelectedShiftValue(fallbackShift);
    setPax(String(defaultPax || 100));
    setRateSource(preselectedRateSource || rateSources[0]?.value || 'LAST_PURCHASE');
    setSelectedIds([]);
    setSearchTerm('');
    searchRef.current = '';
  }, [
    isOpen,
    preselectedShiftValue,
    defaultShiftValue,
    defaultPax,
    preselectedRateSource,
    mealStructureOptions,
    rateSources,
  ]);

  // Resolve preselected category ID once categories finish loading
  useEffect(() => {
    if (!isOpen) return;
    if (!preselectedCategory) {
      setSelectedCategoryId('');
      return;
    }

    if (preselectedCategory.id) {
      setSelectedCategoryId(String(preselectedCategory.id));
      return;
    }

    if (preselectedCategory.name && categories.length > 0) {
      const targetName = String(preselectedCategory.name).trim().toLowerCase();
      const matched = categories.find(
        (c) => String(c.nameEnglish || c.label || '').trim().toLowerCase() === targetName
      );
      setSelectedCategoryId(matched ? String(matched.id) : '');
    } else {
      setSelectedCategoryId('');
    }
  }, [isOpen, preselectedCategory, categories]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  const selectedCategoryObj = useMemo(() => {
    if (!selectedCategoryId) return null;
    return categories.find((c) => String(c.id) === String(selectedCategoryId)) || null;
  }, [categories, selectedCategoryId]);

  const resolvedCategoryName =
    selectedCategoryObj?.nameEnglish ||
    selectedCategoryObj?.label ||
    preselectedCategory?.name ||
    '';

  // Fetch kitchen menu items filtered by category & search
  useEffect(() => {
    if (!isOpen) return;
    // Wait briefly if preselectedCategory by name hasn't matched categories yet while loading
    if (isCategoryLocked && loadingCategories && !selectedCategoryId) return;

    let cancelled = false;
    const trimmed = searchTerm.trim();
    const catIds = selectedCategoryId ? [selectedCategoryId] : [];
    const key = `${selectedCategoryId || 'ALL'}::${trimmed}`;
    reqKeyRef.current = key;
    loadingMoreRef.current = false;
    setPage(1);
    setHasMore(false);
    setLoadingMore(false);

    const loadItems = async () => {
      setLoadingItems(true);
      try {
        const res = await fetchFinishedFoodItemsPage({
          categoryIds: catIds,
          totalMenuCategories: categories.length,
          searchTerm: trimmed,
          page: 1,
          pageSize: RAW_MATERIAL_PAGE_SIZE,
        });
        if (cancelled || reqKeyRef.current !== key) return;

        (res.items || []).forEach((it) => {
          if (it?.id != null) itemCacheRef.current.set(String(it.id), it);
        });

        setMenuItems(mergePaginatedItems([], res.items || [], 1));
        setPage(1);
        setHasMore(Boolean(res.hasMore));
      } catch (err) {
        console.error('Failed to load recipes for modal:', err);
        if (!cancelled) {
          setMenuItems([]);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    };

    loadItems();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    selectedCategoryId,
    searchTerm,
    categories.length,
    isCategoryLocked,
    loadingCategories,
  ]);

  const handleSearch = useCallback((term) => {
    const trimmed = (term ?? '').trim();
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (trimmed === searchRef.current) return;
    searchTimerRef.current = setTimeout(() => {
      searchRef.current = trimmed;
      setSearchTerm(trimmed);
    }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
  }, []);

  const handleLoadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || loadingItems) return;

    const key = reqKeyRef.current;
    const activeSearch = searchRef.current;
    const nextPage = page + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const res = await fetchFinishedFoodItemsPage({
        categoryIds: selectedCategoryId ? [selectedCategoryId] : [],
        totalMenuCategories: categories.length,
        searchTerm: activeSearch,
        page: nextPage,
        pageSize: RAW_MATERIAL_PAGE_SIZE,
      });
      if (reqKeyRef.current !== key) return;

      (res.items || []).forEach((it) => {
        if (it?.id != null) itemCacheRef.current.set(String(it.id), it);
      });

      setMenuItems((prev) => mergePaginatedItems(prev, res.items || [], nextPage));
      setPage(nextPage);
      setHasMore(Boolean(res.hasMore));
    } catch (err) {
      console.error('Failed to load more recipes:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [hasMore, loadingItems, page, selectedCategoryId, categories.length]);

  const availableMenuItems = useMemo(() => {
    if (!Array.isArray(excludeKitchenMenuItemIds) || excludeKitchenMenuItemIds.length === 0) {
      return menuItems;
    }
    const excluded = new Set(excludeKitchenMenuItemIds.map(String));
    return menuItems.filter((item) => !excluded.has(String(item.id)));
  }, [menuItems, excludeKitchenMenuItemIds]);

  const categoryOptions = useMemo(() => {
    return [
      { value: '', label: 'All Categories' },
      ...categories.map((c) => ({
        value: String(c.id),
        label: c.nameEnglish || c.label,
      })),
    ];
  }, [categories]);

  const handleToggle = (item) => {
    const strId = String(item.id);
    if (item?.id != null) {
      itemCacheRef.current.set(strId, item);
    }
    setSelectedIds((prev) =>
      prev.includes(strId) ? prev.filter((id) => id !== strId) : [...prev, strId]
    );
  };

  const handleRemove = (id) => {
    setSelectedIds((prev) => prev.filter((i) => i !== String(id)));
  };

  const handleClear = () => {
    setSelectedIds([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const paxNum = Number(pax);
    if (!paxNum || paxNum <= 0) {
      notify.warning('Please enter a valid Actual PAX greater than 0.');
      return;
    }
    if (selectedIds.length === 0) {
      notify.warning('Please select at least one recipe.');
      return;
    }

    const chosenRaw = selectedIds
      .map(
        (id) =>
          menuItems.find((m) => String(m.id) === String(id)) ||
          itemCacheRef.current.get(String(id))
      )
      .filter(Boolean);

    const shiftOpt =
      mealStructureOptions.find((o) => String(o.value) === String(selectedShiftValue)) ||
      mealStructureOptions[0] ||
      null;

    setSubmitting(true);
    try {
      const enriched = await Promise.all(
        chosenRaw.map(async (item) => {
          const itemCatName =
            resolvedCategoryName ||
            item.menuCategory?.nameEnglish ||
            item.menuCategory?.categoryName ||
            item.categoryName ||
            'General';

          let cData = {};
          try {
            const res = await getRecipeCosting(item.id, {
              isLpgRequired: false,
              isOtherCostRequired: false,
              isPerPersonConsumptionBasedCalculate: true,
              materialCenterOrgId: Number(organizationId),
              organizationId: Number(organizationId),
              pricingBasis: rateSource || 'LAST_PURCHASE',
              targetPax: paxNum,
              ...(subOutletId && Number(subOutletId) > 0
                ? {
                    subOutletId: Number(subOutletId),
                    materialCenterSubOutletId: Number(subOutletId),
                  }
                : {}),
            });
            cData = res?.data?.data ?? res?.data ?? {};
          } catch (costErr) {
            console.warn(`Failed to fetch costing for recipe #${item.id}:`, costErr);
          }

          return {
            ...item,
            categoryName: itemCatName,
            costingData: cData,
          };
        })
      );

      onConfirm({
        chosenItems: enriched,
        shiftOpt,
        pax: paxNum,
        rateSource,
      });
      onClose();
    } catch (err) {
      console.error('Failed to add recipes:', err);
      notify.error(err, 'Failed to add recipes.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-[#E5E7EB] overflow-hidden animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center">
              <BookOpen size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {resolvedCategoryName ? `Add Recipe (${resolvedCategoryName})` : 'Add Recipe'}
              </h3>
              <p className="text-xs text-gray-500">
                {resolvedCategoryName
                  ? `Adding menu recipes under category ${resolvedCategoryName}.`
                  : 'Select shift, category, and menu recipes to add.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Shift / Meal Structure */}
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Meal / Shift <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedShiftValue}
                  onChange={(e) => setSelectedShiftValue(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-medium text-gray-800 bg-white border border-[#C3C6D1] rounded-xl focus:outline-none focus:border-[#084E92]"
                >
                  {mealStructureOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category */}
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Category
                </label>
                {isCategoryLocked ? (
                  <input
                    type="text"
                    readOnly
                    value={resolvedCategoryName || 'General'}
                    className="w-full h-10 px-3 text-xs font-semibold text-[#084E92] bg-blue-50/70 border border-blue-200 rounded-xl focus:outline-none"
                  />
                ) : (
                  <SearchableSelect
                    options={categoryOptions}
                    value={selectedCategoryId}
                    onChange={(e) => {
                      setSelectedCategoryId(e.target.value);
                      setSelectedIds([]);
                    }}
                    disabled={loadingCategories}
                    placeholder={loadingCategories ? 'Loading categories...' : 'All Categories'}
                    isClearable={true}
                    className="h-10! text-xs!"
                  />
                )}
              </div>
            </div>

            {/* Menu Items Multi-Select */}
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                Menu Item(s) <span className="text-red-500">*</span>
              </label>
              <RecipeMultiSelect
                key={selectedCategoryId || 'all-categories'}
                options={availableMenuItems}
                selectedIds={selectedIds}
                resolveItemName={(id) => {
                  const cached = itemCacheRef.current.get(String(id));
                  return cached?.nameEnglish || cached?.name || '';
                }}
                onToggle={handleToggle}
                onRemove={handleRemove}
                onClear={handleClear}
                onSearch={handleSearch}
                onLoadMore={handleLoadMore}
                hasMore={hasMore}
                loading={loadingItems}
                loadingMore={loadingMore}
                emptyText={
                  resolvedCategoryName
                    ? `No menu items found in ${resolvedCategoryName}.`
                    : 'No kitchen menu items found.'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Actual PAX */}
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Actual PAX <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={pax}
                  onChange={(e) => setPax(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-semibold text-gray-800 bg-white border border-[#C3C6D1] rounded-xl focus:outline-none focus:border-[#084E92]"
                />
              </div>

              {/* Rate Source */}
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  Rate Source
                </label>
                <select
                  value={rateSource}
                  onChange={(e) => setRateSource(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-medium text-gray-800 bg-white border border-[#C3C6D1] rounded-xl focus:outline-none focus:border-[#084E92]"
                >
                  {rateSources.map((rs) => (
                    <option key={rs.value} value={rs.value}>
                      {rs.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E5E7EB] bg-[#F8FAFC]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-[#C3C6D1] rounded-xl hover:bg-gray-50 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={selectedIds.length === 0 || submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#084E92] rounded-xl hover:bg-[#063c70] transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Adding...
                </>
              ) : (
                `+ Add Recipe${selectedIds.length > 1 ? `s (${selectedIds.length})` : ''}`
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddProductionRecipeModal;
