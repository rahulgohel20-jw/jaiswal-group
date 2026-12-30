import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, BookOpen, ChevronDown, Loader2 } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  getAllKitchenMenuItem,
  getKitchenMenuItemsByFilter,
  getEligibleSlotRecipes,
  getKitchenMenuItemRecipe,
  getRecipeCosting,
} from '@/services/apiServices';
import { notify } from '@/utils/toast';
import { mergePaginatedItems } from '@/utils/rawMaterialPagination';
import { getShortUnit } from './menuPlanUtils';

const KITCHEN_ITEMS_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 350;

const pickValidItemId = (...candidates) => {
  for (const val of candidates) {
    if (val !== undefined && val !== null && String(val).trim() !== '' && Number(val) !== 0) {
      return val;
    }
  }
  return undefined;
};

const normalizeKitchenItem = (item) => {
  const resolvedId = pickValidItemId(
    item?.kitchenMenuItemId,
    item?.menuItemId,
    item?.id
  );
  return {
    ...item,
    id: resolvedId,
    nameEnglish:
      item?.nameEnglish ||
      item?.kitchenMenuItemNameEnglish ||
      item?.kitchenMenuItemName ||
      item?.recipeName ||
      item?.menuItemNameEnglish ||
      item?.menuItemName ||
      item?.itemName ||
      item?.name ||
      (resolvedId != null ? `Item #${resolvedId}` : ''),
  };
};

const extractKitchenMenuItemsPage = (res, page = 1, pageSize = KITCHEN_ITEMS_PAGE_SIZE) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  const rawList = Array.isArray(payload?.['Menu Item Details'])
    ? payload['Menu Item Details']
    : Array.isArray(payload?.['Kitchen Menu Item Details'])
      ? payload['Kitchen Menu Item Details']
      : Array.isArray(payload?.['Kitchen MenuItem Details'])
        ? payload['Kitchen MenuItem Details']
        : Array.isArray(payload?.headers)
          ? payload.headers
          : Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload?.content)
              ? payload.content
              : Array.isArray(payload?.data)
                ? payload.data
                : Array.isArray(payload?.recipes)
                  ? payload.recipes
                  : Array.isArray(payload)
                    ? payload
                    : [];

  const items = rawList
    .filter((m) => m?.isActive !== false)
    .map(normalizeKitchenItem)
    .filter((m) => m?.id != null);

  const totalPages = Number(payload?.totalPages ?? 0);
  const totalItems = Number(
    payload?.totalItems ??
      payload?.totalCount ??
      payload?.totalElements ??
      payload?.total ??
      0
  );

  let hasMore = false;
  if (totalPages > 0) {
    hasMore = page < totalPages;
  } else if (totalItems > 0) {
    hasMore = page * pageSize < totalItems;
  } else {
    hasMore = rawList.length >= pageSize;
  }

  return { items, hasMore };
};

const formatRecipeHeaderLabel = (header) => {
  if (!header) return 'Standard / Default Recipe';
  const org = header.orgName || (header.orgId ? `Unit #${header.orgId}` : 'Standard');
  const parts = [`${org} Recipe`];
  if (header.weight) {
    parts.push(`(${header.weight} ${header.unitName || header.uomSymbol || 'Kg'})`);
  }
  return parts.join(' ');
};

const extractRecipeHeaders = (res) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  return Array.isArray(payload.headers)
    ? payload.headers
    : Array.isArray(payload)
      ? payload
      : [];
};

const ItemMultiSelect = ({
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
  emptyText = 'No eligible recipes for this slot.',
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
    return options.filter((o) =>
      (o.nameEnglish || o.name || o.menuItemName || '').toLowerCase().includes(term)
    );
  }, [options, query]);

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
          className={`min-h-10 max-h-28 overflow-y-auto w-full border rounded-xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition-all ${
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
              itemObj?.menuItemName ||
              resolveItemName?.(selectedId) ||
              `Item #${selectedId}`;

            return (
              <span
                key={selectedId}
                className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded-md"
              >
                <span className="truncate max-w-40" title={name}>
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
                  ? 'Loading items...'
                  : 'Search and select kitchen menu item...'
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
        className="p-0 w-(--radix-popover-trigger-width) min-w-64 bg-white border border-[#C3C6D1] rounded-xl shadow-xl z-[60] text-xs overflow-hidden"
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="p-1 max-h-60 overflow-y-auto"
        >
          {loading && filteredOptions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-4 text-gray-400">
              <Loader2 size={14} className="animate-spin text-[#084E92]" />
              Loading items...
            </div>
          ) : filteredOptions.length === 0 ? (
            <p className="px-3 py-3 text-gray-400 text-center">{emptyText}</p>
          ) : (
            <>
              {filteredOptions.map((opt) => {
                const optId = String(opt.id);
                const selected = isSelected(optId);
                const label = opt.nameEnglish || opt.name || opt.menuItemName;

                return (
                  <label
                    key={optId}
                    onMouseDown={(e) => e.preventDefault()}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                      selected
                        ? 'bg-blue-50 text-[#084E92] font-medium'
                        : 'text-gray-700 hover:bg-blue-50/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggle(opt)}
                      className="accent-[#084E92] rounded cursor-pointer shrink-0"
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

const getSlotKey = (slot) => {
  if (!slot) return '';
  if (slot.mealStructureDetailId && Number(slot.mealStructureDetailId) > 0) {
    return String(slot.mealStructureDetailId);
  }
  if (slot.daySlotId && Number(slot.daySlotId) > 0) {
    return String(slot.daySlotId);
  }
  if (slot.kitchenMenuCategoryId && Number(slot.kitchenMenuCategoryId) > 0) {
    return `cat-${Number(slot.kitchenMenuCategoryId)}`;
  }
  return slot.id ? String(slot.id) : '';
};

const AddKitchenItemModal = ({
  isOpen,
  onClose,
  onSaveSlotRecipes,
  slots = [],
  unitId,
  subUnitId,
  activeShift,
  preselectedSlotDetailId = null,
  initialSelectedMenuItemIds = [],
  initialSelectedItems = [],
  mode = 'add',
  excludeMenuItemIds = [],
  existingSlotItemCount,
}) => {
  const isEditMode = mode === 'edit' || initialSelectedMenuItemIds.length > 0;
  const [selectedSlotDetailId, setSelectedSlotDetailId] = useState('');
  const [showAllMenuItems, setShowAllMenuItems] = useState(false);

  const [menuItems, setMenuItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);

  // Server pagination & search state for "Show all menu items"
  const [kitchenPage, setKitchenPage] = useState(1);
  const [hasMoreKitchenItems, setHasMoreKitchenItems] = useState(false);
  const [loadingMoreKitchenItems, setLoadingMoreKitchenItems] = useState(false);
  const [kitchenSearch, setKitchenSearch] = useState('');

  const itemCacheRef = useRef(new Map());
  const recipeHeaderCacheRef = useRef(new Map());
  const inFlightHeadersRef = useRef(new Set());
  const initialHeaderByItemIdRef = useRef({});
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const kitchenSearchRef = useRef('');
  const kitchenSearchTimerRef = useRef(null);
  const loadingMoreRef = useRef(false);
  const kitchenReqKeyRef = useRef('');
  const wasOpenRef = useRef(false);
  const prevSlotInitRef = useRef('');

  const [recipeHeadersByItemId, setRecipeHeadersByItemId] = useState({});
  const [loadingHeadersByItemId, setLoadingHeadersByItemId] = useState({});
  const [selectedRecipeHeaderByItemId, setSelectedRecipeHeaderByItemId] = useState({});

  // Auto-resolve slot object and initialize selection ONLY on modal open or slot change
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      prevSlotInitRef.current = '';
      setShowAllMenuItems(false);
      setKitchenSearch('');
      setLoadingHeadersByItemId({});
      inFlightHeadersRef.current.clear();
      kitchenSearchRef.current = '';
      if (kitchenSearchTimerRef.current) clearTimeout(kitchenSearchTimerRef.current);
      return;
    }

    const resolvedSlotId = preselectedSlotDetailId
      ? String(preselectedSlotDetailId)
      : slots.length > 0
        ? getSlotKey(slots[0])
        : '';

    const justOpened = !wasOpenRef.current;
    const slotChanged = resolvedSlotId !== prevSlotInitRef.current;
    wasOpenRef.current = true;

    if (justOpened || slotChanged) {
      prevSlotInitRef.current = resolvedSlotId;
      setSelectedSlotDetailId(resolvedSlotId);

      initialHeaderByItemIdRef.current = {};
      if (Array.isArray(initialSelectedItems) && initialSelectedItems.length > 0) {
        initialSelectedItems.forEach((item) => {
          const normalized = normalizeKitchenItem(item);
          if (normalized?.id != null) {
            const key = String(normalized.id);
            itemCacheRef.current.set(key, normalized);
            if (item?.recipeHeaderId && Number(item.recipeHeaderId) > 0) {
              initialHeaderByItemIdRef.current[key] = String(item.recipeHeaderId);
            }
          }
        });
      }

      setSelectedRecipeHeaderByItemId({ ...initialHeaderByItemIdRef.current });

      if (Array.isArray(initialSelectedMenuItemIds) && initialSelectedMenuItemIds.length > 0) {
        setSelectedIds(initialSelectedMenuItemIds.map(String));
      } else {
        setSelectedIds([]);
      }
    }
  }, [isOpen, preselectedSlotDetailId, initialSelectedMenuItemIds, initialSelectedItems, slots]);

  useEffect(() => {
    return () => {
      if (kitchenSearchTimerRef.current) clearTimeout(kitchenSearchTimerRef.current);
    };
  }, []);

  const pickDefaultHeaderId = useCallback(
    (itemId, headers) => {
      if (!Array.isArray(headers) || headers.length === 0) return '';
      const initialId = initialHeaderByItemIdRef.current[String(itemId)];
      if (initialId && headers.some((h) => String(h.id) === String(initialId))) {
        return String(initialId);
      }
      if (unitId) {
        const orgMatch = headers.find((h) => Number(h.orgId) === Number(unitId));
        if (orgMatch) return String(orgMatch.id);
      }
      return String(headers[0].id);
    },
    [unitId]
  );

  // Fetch unit-wise recipe headers for selected menu items so user can pick recipeHeaderId
  useEffect(() => {
    if (!isOpen || selectedIds.length === 0) return;

    const missingIds = [];
    const cachedHeaderPatch = {};
    const defaultSelectionPatch = {};

    selectedIds.forEach((rawId) => {
      const idKey = String(rawId);
      if (recipeHeaderCacheRef.current.has(idKey)) {
        const cachedHeaders = recipeHeaderCacheRef.current.get(idKey);
        if (!recipeHeadersByItemId[idKey]) {
          cachedHeaderPatch[idKey] = cachedHeaders;
        }
        if (selectedRecipeHeaderByItemId[idKey] === undefined) {
          defaultSelectionPatch[idKey] = pickDefaultHeaderId(idKey, cachedHeaders);
        }
      } else if (!inFlightHeadersRef.current.has(idKey)) {
        missingIds.push(idKey);
      }
    });

    if (Object.keys(cachedHeaderPatch).length > 0) {
      setRecipeHeadersByItemId((prev) => ({ ...prev, ...cachedHeaderPatch }));
    }
    if (Object.keys(defaultSelectionPatch).length > 0) {
      setSelectedRecipeHeaderByItemId((prev) => ({ ...defaultSelectionPatch, ...prev }));
    }

    if (missingIds.length === 0) return;

    missingIds.forEach((idKey) => inFlightHeadersRef.current.add(idKey));
    setLoadingHeadersByItemId((prev) => {
      const next = { ...prev };
      missingIds.forEach((idKey) => {
        next[idKey] = true;
      });
      return next;
    });

    missingIds.forEach(async (idKey) => {
      let headers = [];
      try {
        const res = await getKitchenMenuItemRecipe({ menuItemId: Number(idKey) });
        headers = extractRecipeHeaders(res);
      } catch (err) {
        console.warn(`Failed to load recipe headers for item #${idKey}:`, err);
        headers = [];
      } finally {
        inFlightHeadersRef.current.delete(idKey);
      }

      recipeHeaderCacheRef.current.set(idKey, headers);
      if (!isOpenRef.current) return;

      setRecipeHeadersByItemId((prev) => ({ ...prev, [idKey]: headers }));
      setSelectedRecipeHeaderByItemId((prev) => {
        if (prev[idKey] !== undefined && prev[idKey] !== '') return prev;
        return { ...prev, [idKey]: pickDefaultHeaderId(idKey, headers) };
      });
      setLoadingHeadersByItemId((prev) => ({ ...prev, [idKey]: false }));
    });
  }, [isOpen, selectedIds, pickDefaultHeaderId, recipeHeadersByItemId, selectedRecipeHeaderByItemId]);

  const activeSlotObj = useMemo(() => {
    return (
      (slots || []).find(
        (s) => getSlotKey(s) === String(selectedSlotDetailId)
      ) || null
    );
  }, [slots, selectedSlotDetailId]);

  const activeCategoryName =
    activeSlotObj?.kitchenMenuCategoryName ||
    activeSlotObj?.mealSlotName ||
    'Category';

  const availableMenuItems = useMemo(() => {
    if (isEditMode || !Array.isArray(excludeMenuItemIds) || excludeMenuItemIds.length === 0) {
      return menuItems;
    }
    const excludedSet = new Set(excludeMenuItemIds.map(String));
    return menuItems.filter((item) => !excludedSet.has(String(item.id)));
  }, [menuItems, excludeMenuItemIds, isEditMode]);

  // Fetch eligible recipes (default mode)
  useEffect(() => {
    if (!isOpen || showAllMenuItems) return;

    const categoryId = activeSlotObj?.kitchenMenuCategoryId;
    const mealTypeId = activeShift?.mealTypeId;

    if (!categoryId || !mealTypeId || !unitId) {
      setMenuItems([]);
      setHasMoreKitchenItems(false);
      return;
    }

    let cancelled = false;

    const fetchEligibleItems = async () => {
      setLoadingItems(true);
      setHasMoreKitchenItems(false);
      try {
        const res = await getEligibleSlotRecipes({
          kitchenMenuCategoryId: Number(categoryId),
          mealTypeId: Number(mealTypeId),
          organizationId: Number(unitId),
        });

        const data = res?.data?.data ?? res?.data ?? [];
        const rawList = Array.isArray(data)
          ? data
          : data.items || data.content || data.recipes || [];

        const normalized = rawList
          .filter((m) => m?.isActive !== false)
          .map(normalizeKitchenItem)
          .filter((m) => m?.id != null);
        const seen = new Set();
        const unique = normalized.filter((it) => {
          const key = String(it.id);
          if (seen.has(key)) return false;
          seen.add(key);
          itemCacheRef.current.set(key, it);
          return true;
        });

        if (!cancelled) setMenuItems(unique);
      } catch (err) {
        console.error('Failed to load eligible slot recipes:', err);
        if (!cancelled) setMenuItems([]);
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    };

    fetchEligibleItems();
    return () => {
      cancelled = true;
    };
  }, [isOpen, showAllMenuItems, activeSlotObj, activeShift?.mealTypeId, unitId]);

  // Fetch all kitchen menu items with pagination and search (when toggled ON)
  useEffect(() => {
    if (!isOpen || !showAllMenuItems) return;

    let cancelled = false;
    const trimmedSearch = kitchenSearch.trim();
    const reqKey = `ALL::${trimmedSearch}`;
    kitchenReqKeyRef.current = reqKey;
    loadingMoreRef.current = false;
    setKitchenPage(1);
    setHasMoreKitchenItems(false);
    setLoadingMoreKitchenItems(false);

    const fetchAllKitchenItems = async () => {
      setLoadingItems(true);
      try {
        const res = trimmedSearch
          ? await getKitchenMenuItemsByFilter({
              page: 1,
              size: KITCHEN_ITEMS_PAGE_SIZE,
              itemName: trimmedSearch,
            })
          : await getAllKitchenMenuItem({
              page: 1,
              size: KITCHEN_ITEMS_PAGE_SIZE,
              isAsc: true,
            });
        if (cancelled || kitchenReqKeyRef.current !== reqKey) return;

        const { items, hasMore } = extractKitchenMenuItemsPage(
          res,
          1,
          KITCHEN_ITEMS_PAGE_SIZE
        );

        items.forEach((it) => {
          if (it?.id != null) {
            itemCacheRef.current.set(String(it.id), it);
          }
        });

        setMenuItems(mergePaginatedItems([], items, 1));
        setKitchenPage(1);
        setHasMoreKitchenItems(hasMore);
      } catch (err) {
        console.error('Failed to load kitchen menu items:', err);
        if (!cancelled) {
          setMenuItems([]);
          setHasMoreKitchenItems(false);
        }
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    };

    fetchAllKitchenItems();
    return () => {
      cancelled = true;
    };
  }, [isOpen, showAllMenuItems, kitchenSearch]);

  const handleKitchenSearch = useCallback(
    (term) => {
      if (!showAllMenuItems) return;
      const trimmed = (term ?? '').trim();
      if (kitchenSearchTimerRef.current) clearTimeout(kitchenSearchTimerRef.current);
      if (trimmed === kitchenSearchRef.current) return;
      kitchenSearchTimerRef.current = setTimeout(() => {
        kitchenSearchRef.current = trimmed;
        setKitchenSearch(trimmed);
      }, SEARCH_DEBOUNCE_MS);
    },
    [showAllMenuItems]
  );

  const handleLoadMoreKitchenItems = useCallback(async () => {
    if (
      !showAllMenuItems ||
      !hasMoreKitchenItems ||
      loadingMoreRef.current ||
      loadingItems
    ) {
      return;
    }

    const reqKey = kitchenReqKeyRef.current;
    const activeSearch = kitchenSearchRef.current;
    const nextPage = kitchenPage + 1;
    loadingMoreRef.current = true;
    setLoadingMoreKitchenItems(true);

    try {
      const res = activeSearch
        ? await getKitchenMenuItemsByFilter({
            page: nextPage,
            size: KITCHEN_ITEMS_PAGE_SIZE,
            itemName: activeSearch,
          })
        : await getAllKitchenMenuItem({
            page: nextPage,
            size: KITCHEN_ITEMS_PAGE_SIZE,
            isAsc: true,
          });
      if (kitchenReqKeyRef.current !== reqKey) return;

      const { items, hasMore } = extractKitchenMenuItemsPage(
        res,
        nextPage,
        KITCHEN_ITEMS_PAGE_SIZE
      );

      items.forEach((it) => {
        if (it?.id != null) {
          itemCacheRef.current.set(String(it.id), it);
        }
      });

      setMenuItems((prev) => mergePaginatedItems(prev, items, nextPage));
      setKitchenPage(nextPage);
      setHasMoreKitchenItems(hasMore);
    } catch (err) {
      console.error('Failed to load more kitchen menu items:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMoreKitchenItems(false);
    }
  }, [showAllMenuItems, hasMoreKitchenItems, loadingItems, kitchenPage]);

  if (!isOpen) return null;

  const minSlotItems = Number(activeSlotObj?.minimumItems) || 0;
  const maxSlotItems = Number(activeSlotObj?.maximumItems) || 0;
  const existingSlotCount = isEditMode
    ? 0
    : existingSlotItemCount !== undefined && existingSlotItemCount !== null
      ? Number(existingSlotItemCount) || 0
      : Array.isArray(excludeMenuItemIds)
        ? excludeMenuItemIds.length
        : 0;
  const effectiveSelectedCount = existingSlotCount + selectedIds.length;
  const isMaxExceeded = maxSlotItems > 0 && effectiveSelectedCount > maxSlotItems;
  const isBelowMin = minSlotItems > 0 && effectiveSelectedCount < minSlotItems;

  const handleToggle = (item) => {
    const strId = String(item.id);
    if (item?.id != null) {
      itemCacheRef.current.set(strId, item);
    }
    const alreadySelected = selectedIds.includes(strId);
    if (!alreadySelected && maxSlotItems > 0 && effectiveSelectedCount >= maxSlotItems) {
      notify.warning(
        `Maximum ${maxSlotItems} recipe${maxSlotItems > 1 ? 's' : ''} allowed for "${activeCategoryName}".${
          !isEditMode && existingSlotCount > 0 ? ` (${existingSlotCount} already added)` : ''
        }`
      );
      return;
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

  const handleConfirm = async () => {
    if (!activeSlotObj) {
      notify.warning('Slot detail is missing.');
      return;
    }
    if (selectedIds.length === 0) {
      notify.warning('Please select at least one menu item.');
      return;
    }
    if (maxSlotItems > 0 && effectiveSelectedCount > maxSlotItems) {
      notify.warning(
        `Maximum ${maxSlotItems} recipe${maxSlotItems > 1 ? 's' : ''} allowed for "${activeCategoryName}". Please remove ${effectiveSelectedCount - maxSlotItems} item(s).`
      );
      return;
    }

    const chosenItems = selectedIds
      .map(
        (id) =>
          menuItems.find((m) => String(m.id) === String(id)) ||
          itemCacheRef.current.get(String(id))
      )
      .filter(Boolean);

    setSavingSlot(true);
    try {
      const targetPaxVal = Number(activeShift?.plannedPax) || Number(activeShift?.expectedPax) || 1;

      const enrichedChosenItems = await Promise.all(
        chosenItems.map(async (item) => {
          const rawHeaderVal =
            selectedRecipeHeaderByItemId[String(item.id)] ?? item.recipeHeaderId ?? '';
          const resolvedHeaderId =
            rawHeaderVal !== '' && Number(rawHeaderVal) > 0 ? Number(rawHeaderVal) : null;
          const headersForItem = recipeHeadersByItemId[String(item.id)] || [];
          const chosenHeader = resolvedHeaderId
            ? headersForItem.find((h) => Number(h.id) === resolvedHeaderId)
            : null;
          const recipeOrgName =
            chosenHeader?.orgName ||
            chosenHeader?.organizationName ||
            chosenHeader?.outletName ||
            item?.recipeOrgName ||
            '';
          try {
            const costingRes = await getRecipeCosting(item.id, {
              isLpgRequired: false,
              isOtherCostRequired: false,
              isPerPersonConsumptionBasedCalculate: true,
              materialCenterOrgId: Number(unitId),
              organizationId: Number(unitId),
              targetPax: targetPaxVal,
              subOutletId: subUnitId ? Number(subUnitId) : undefined,
              ...(resolvedHeaderId ? { recipeHeaderId: resolvedHeaderId } : {}),
            });
            const cData = costingRes?.data?.data ?? costingRes?.data;
            if (cData) {
              const rawPortion = cData.perPersonConsumptionQuantity;
              const portionQty =
                rawPortion !== undefined && rawPortion !== null && rawPortion !== ''
                  ? String(rawPortion)
                  : '0';
              const unitSymbol = getShortUnit(
                cData.perPersonConsumptionUnitSymbol || cData.uomSymbol || 'g'
              );
              const unitIdVal = cData.perPersonPortionUnitId || cData.portionUnitId || null;

              return {
                ...item,
                recipeHeaderId: resolvedHeaderId,
                ...(recipeOrgName ? { recipeOrgName } : {}),
                costPerPortion:
                  cData.costPerPerson !== undefined && cData.costPerPerson !== null
                    ? cData.costPerPerson
                    : item.price || 0,
                portionQuantity: portionQty,
                perPersonConsumptionUnitSymbol: unitSymbol,
                portionUnitSymbol: unitSymbol,
                perPersonPortionUnitId: unitIdVal,
                portionUnitId: unitIdVal,
                portion: `${portionQty} ${unitSymbol}`.trim(),
                pricingBasis: cData.pricingBasis || 'LAST_PURCHASE',
                recipeCostingData: cData,
              };
            }
          } catch (costErr) {
            console.error(`Failed to fetch costing for item #${item.id}:`, costErr);
          }
          return {
            ...item,
            recipeHeaderId: resolvedHeaderId,
            ...(recipeOrgName ? { recipeOrgName } : {}),
            costPerPortion: item.price || 0,
            portionQuantity: '0',
            perPersonConsumptionUnitSymbol: 'g',
            portionUnitSymbol: 'g',
            perPersonPortionUnitId: null,
            portionUnitId: null,
            portion: '0 g',
            pricingBasis: 'LAST_PURCHASE',
          };
        })
      );

      const numericSlotId = Number(activeSlotObj.mealStructureDetailId || activeSlotObj.daySlotId);
      const targetSlotId = numericSlotId > 0 ? numericSlotId : getSlotKey(activeSlotObj);
      onSaveSlotRecipes({
        slotDetailId: targetSlotId,
        chosenItems: enrichedChosenItems,
        mode: isEditMode ? 'edit' : 'add',
      });
      onClose();
    } catch (err) {
      console.error('Error preparing slot recipes:', err);
    } finally {
      setSavingSlot(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-[#E5E7EB] animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB] rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center">
              <BookOpen size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {isEditMode ? 'Edit Recipe' : 'Add Recipe'}
              </h3>
              <p className="text-xs text-gray-500">
                Shift: {activeShift?.mealTypeName} • Category:{' '}
                <strong className="text-slate-800">{activeCategoryName}</strong>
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

        {/* Content Body */}
        <div className="p-6 space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-gray-700">
                  Meal Item(s) <span className="text-red-500">*</span>
                </label>
                {(minSlotItems > 0 || maxSlotItems > 0) && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                      isMaxExceeded
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : isBelowMin
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {minSlotItems > 0 && `Min: ${minSlotItems}`}
                    {minSlotItems > 0 && maxSlotItems > 0 && ' • '}
                    {maxSlotItems > 0 && `Max: ${maxSlotItems}`}
                    {` (${effectiveSelectedCount}${maxSlotItems > 0 ? `/${maxSlotItems}` : ''})`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showAllMenuItems}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShowAllMenuItems(checked);
                      if (!checked) {
                        setKitchenSearch('');
                        kitchenSearchRef.current = '';
                      }
                    }}
                    className="w-3.5 h-3.5 rounded border-gray-300 accent-[#084E92] cursor-pointer"
                  />
                  <span>Show all menu items</span>
                </label>
              </div>
            </div>

            <ItemMultiSelect
              key={showAllMenuItems ? 'all-menu-items' : 'eligible-menu-items'}
              options={availableMenuItems}
              selectedIds={selectedIds}
              resolveItemName={(id) => {
                const cached = itemCacheRef.current.get(String(id));
                return cached?.nameEnglish || cached?.name || cached?.menuItemName || '';
              }}
              onToggle={handleToggle}
              onRemove={handleRemove}
              onClear={handleClear}
              onSearch={showAllMenuItems ? handleKitchenSearch : undefined}
              onLoadMore={showAllMenuItems ? handleLoadMoreKitchenItems : undefined}
              hasMore={showAllMenuItems && hasMoreKitchenItems}
              loading={loadingItems}
              loadingMore={loadingMoreKitchenItems}
              emptyText={
                showAllMenuItems
                  ? 'No kitchen menu items found.'
                  : 'No eligible recipes for this slot.'
              }
            />
            {isMaxExceeded && (
              <p className="mt-1.5 text-[11px] font-medium text-rose-600">
                Maximum {maxSlotItems} recipe{maxSlotItems > 1 ? 's' : ''} allowed for &quot;{activeCategoryName}&quot;. Please remove {effectiveSelectedCount - maxSlotItems} item(s).
              </p>
            )}
            {!isMaxExceeded && isBelowMin && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-600">
                Minimum {minSlotItems} recipe{minSlotItems > 1 ? 's' : ''} required for &quot;{activeCategoryName}&quot; ({minSlotItems - effectiveSelectedCount} more needed).
              </p>
            )}
          </div>

          {selectedIds.length > 0 && (
            <div className="space-y-2 pt-1">
              <label className="text-xs font-semibold text-gray-700 block">
                Recipe Selection
              </label>
              <div className="max-h-48 overflow-y-auto space-y-2 pr-0.5">
                {selectedIds.map((id) => {
                  const idKey = String(id);
                  const cached =
                    menuItems.find((m) => String(m.id) === idKey) ||
                    itemCacheRef.current.get(idKey);
                  const itemLabel =
                    cached?.nameEnglish ||
                    cached?.name ||
                    cached?.menuItemName ||
                    `Item #${idKey}`;
                  const headers = recipeHeadersByItemId[idKey] || [];
                  const isLoadingHdr = Boolean(loadingHeadersByItemId[idKey]);
                  const selectedHeaderVal = selectedRecipeHeaderByItemId[idKey] ?? '';

                  return (
                    <div
                      key={idKey}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60"
                    >
                      <span
                        className="text-xs font-semibold text-slate-800 truncate flex-1 min-w-0"
                        title={itemLabel}
                      >
                        {itemLabel}
                      </span>
                      <div className="w-56 shrink-0 relative flex items-center gap-1.5">
                        {isLoadingHdr && (
                          <Loader2 size={12} className="animate-spin text-[#084E92] shrink-0" />
                        )}
                        <select
                          value={selectedHeaderVal}
                          disabled={isLoadingHdr}
                          onChange={(e) =>
                            setSelectedRecipeHeaderByItemId((prev) => ({
                              ...prev,
                              [idKey]: e.target.value,
                            }))
                          }
                          className="w-full h-8 px-2.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-800 focus:outline-none focus:border-[#084E92] cursor-pointer disabled:bg-gray-100"
                        >
                          {isLoadingHdr ? (
                            <option value="">Loading recipes...</option>
                          ) : headers.length === 0 ? (
                            <option value="">Standard / Default Recipe</option>
                          ) : (
                            headers.map((h) => (
                              <option key={h.id} value={String(h.id)}>
                                {formatRecipeHeaderLabel(h)}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#E5E7EB] bg-[#F8FAFC] rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-[#C3C6D1] rounded-xl hover:bg-gray-50 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedIds.length === 0 || savingSlot || isMaxExceeded}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-[#084E92] rounded-xl hover:bg-[#00376C] transition disabled:opacity-50 cursor-pointer"
          >
            {savingSlot ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                Calculating...
              </>
            ) : isEditMode ? (
              'Update'
            ) : (
              '+ Add'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddKitchenItemModal;
