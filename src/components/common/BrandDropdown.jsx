import React, { useEffect, useMemo, useRef, useState } from 'react';
import SearchableSelect from '@/utils/SearchableSelect';
import {
  getAllActiveRawMaterialBrand,
  getRawMaterialBrandsByScope,
  getRawMaterialById,
} from '@/services/apiServices';

/**
 * Shared Brand selector for raw-material line items.
 *
 * Value contract (used by every form that sends `brandId`):
 *   - `undefined` → brand not chosen yet. Once brands load, the raw material's
 *                    default brand (if any) is auto-selected via `onChange`.
 *   - `null`      → "Without Brand" (sent to the API as `brandId: null`).
 *   - number > 0  → selected brand id.
 *
 * When the raw material on a line changes, set the line's `brandId` back to
 * `undefined` so the new material's default brand is pre-selected.
 *
 * Brands come from GET /rawmaterialbrandmapping/getbyrawmaterial, scoped by
 * outletId / subOutletId so restricted brands are excluded by the server. When
 * that returns nothing, the raw material's brandMappings[] from
 * GET /rawmaterial/getbyid are used instead.
 */

export const WITHOUT_BRAND_VALUE = '__WITHOUT_BRAND__';

/** Normalizes any UI brand value to the API shape: positive number or null. */
export const toBrandIdPayload = (val) => {
  if (val === null || val === undefined || val === '' || val === WITHOUT_BRAND_VALUE) return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Reads a saved brandId from an API line item (edit / convert flows). Returns number or null. */
export const readBrandId = (item) =>
  toBrandIdPayload(item?.brandId ?? item?.brand?.id ?? null);

/** Reads a saved brand name from an API line item, if the backend sends one. */
export const readBrandName = (item) =>
  item?.brandName || item?.brand?.name || item?.brand?.brandName || '';

const BRAND_CACHE_TTL_MS = 60000;
const brandCache = new Map(); // key -> { promise, expiresAt }
const EMPTY_BRANDS = [];

const cacheKey = (rawMaterialId, outletId, subOutletId) =>
  `${Number(rawMaterialId) || 0}|${Number(outletId) || 0}|${Number(subOutletId) || 0}`;

// Raw-material objects (e.g. "Raw Material Details" entries) carry their own brandMappings[].
// Their top-level brandId/brandName is only the item's own brand, so brandMappings wins.
const flattenMappings = (list) =>
  list.flatMap((m) => {
    if (m && Array.isArray(m.brandMappings)) return m.brandMappings;
    if (m && !m.brandId && !m.brand && Array.isArray(m.brands)) return m.brands;
    return [m];
  });

/**
 * Reads the brand-mapping list from /rawmaterialbrandmapping/getbyrawmaterial whatever
 * the envelope: a plain array, `content`, `brandMappings`, `brands`, or a named key
 * such as `data.data['Raw Material Brand Mapping Details']`.
 */
const extractList = (res) => {
  const data = res?.data?.data ?? res?.data;
  if (Array.isArray(data)) return flattenMappings(data);
  if (!data || typeof data !== 'object') return [];
  if (Array.isArray(data.brandMappings)) return data.brandMappings;
  for (const key of ['Raw Material Details', 'content', 'brands', 'items']) {
    if (Array.isArray(data[key])) return flattenMappings(data[key]);
  }
  if (data.brandId || data.brand) return [data];
  const firstArray = Object.values(data).find((v) => Array.isArray(v));
  return firstArray ? flattenMappings(firstArray) : [];
};

const normalizeBrandList = (list) => {
  const seen = new Set();
  return flattenMappings(Array.isArray(list) ? list : [])
    .map((m) => ({
      id: Number(m?.brandId ?? m?.brand?.id ?? m?.id ?? 0),
      name: m?.brandName || m?.brand?.name || m?.name || '',
      isDefault: Boolean(m?.isDefault),
      isActive: m?.isActive === undefined || m?.isActive === null ? true : Boolean(m.isActive),
    }))
    .filter((b) => {
      if (!(b.id > 0) || !b.isActive || seen.has(b.id)) return false;
      seen.add(b.id);
      return true;
    })
    .map((b) => ({ ...b, name: b.name || `Brand #${b.id}` }));
};

const normalizeBrands = (res) => normalizeBrandList(extractList(res));

/** Fetches (and briefly caches to dedupe bursts) the brands available for a raw material in the given scope. */
export const fetchRawMaterialBrands = (rawMaterialId, outletId, subOutletId) => {
  if (!(Number(rawMaterialId) > 0)) return Promise.resolve([]);
  const key = cacheKey(rawMaterialId, outletId, subOutletId);
  const cached = brandCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.promise;
  }

  // Fallback only if scoped endpoint errors; when it succeeds with [], no brands are available in scope.
  const promise = getRawMaterialBrandsByScope(rawMaterialId, outletId, subOutletId)
    .then(normalizeBrands)
    .catch(() => getRawMaterialById(rawMaterialId).then(normalizeBrands))
    .catch((err) => {
      brandCache.delete(key);
      throw err;
    });

  brandCache.set(key, {
    promise,
    expiresAt: Date.now() + BRAND_CACHE_TTL_MS,
  });
  return promise;
};

/** Returns the default brand id for a raw material in scope, or null. */
export const fetchDefaultBrandId = async (rawMaterialId, outletId, subOutletId) => {
  const brands = await fetchRawMaterialBrands(rawMaterialId, outletId, subOutletId);
  return brands.find((b) => b.isDefault)?.id ?? null;
};

export const clearBrandCache = () => brandCache.clear();

export const useRawMaterialBrands = (rawMaterialId, outletId, subOutletId, options = {}) => {
  const { brandMappings, skip = false } = options || {};
  const hasPrefetched = Array.isArray(brandMappings);
  const prefetchedBrands = useMemo(
    () => (hasPrefetched ? normalizeBrandList(brandMappings) : EMPTY_BRANDS),
    [hasPrefetched, brandMappings]
  );

  const key = cacheKey(rawMaterialId, outletId, subOutletId);
  const [state, setState] = useState({ key: null, brands: [], loading: false, error: null });

  useEffect(() => {
    if (hasPrefetched || skip) {
      return undefined;
    }
    let active = true;
    if (!(Number(rawMaterialId) > 0)) {
      setState({ key, brands: [], loading: false, error: null });
      return undefined;
    }
    setState((prev) => ({ ...prev, loading: true, error: null }));
    fetchRawMaterialBrands(rawMaterialId, outletId, subOutletId)
      .then((brands) => active && setState({ key, brands, loading: false, error: null }))
      .catch((error) => active && setState({ key, brands: [], loading: false, error }));
    return () => {
      active = false;
    };
  }, [key, rawMaterialId, outletId, subOutletId, hasPrefetched, skip]);

  // Until the fetch for the current key settles, report loading so callers never
  // act on brands that belong to a previous raw material / scope.
  const isCurrent = hasPrefetched || skip || state.key === key;
  const brands = hasPrefetched
    ? prefetchedBrands
    : skip
      ? EMPTY_BRANDS
      : isCurrent
        ? state.brands
        : EMPTY_BRANDS;

  const defaultBrandId = useMemo(() => brands.find((b) => b.isDefault)?.id ?? null, [brands]);

  return {
    brands,
    loading: hasPrefetched || skip ? false : !isCurrent || state.loading,
    error: hasPrefetched || skip ? null : isCurrent ? state.error : null,
    defaultBrandId,
  };
};

/**
 * @param {object}   props
 * @param {number}   props.rawMaterialId
 * @param {number}  [props.outletId]
 * @param {number}  [props.subOutletId]
 * @param {number|null|undefined} props.value  see value contract above
 * @param {(brandId: number|null, brand: object|null) => void} props.onChange
 * @param {string}  [props.savedBrandName]  label for a saved brand no longer in the list (edit mode)
 * @param {boolean} [props.autoSelectDefault=true]
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.readOnly]  render plain text instead of a select
 */
const BrandDropdown = ({
  rawMaterialId,
  outletId,
  subOutletId,
  value,
  onChange,
  savedBrandName = '',
  brandMappings,
  autoSelectDefault = true,
  disabled = false,
  readOnly = false,
  hasError = false,
  name = 'brandId',
  placeholder,
  className = '',
}) => {
  const skipFetch = Boolean(readOnly && (value !== undefined || !autoSelectDefault));
  const { brands, loading, error, defaultBrandId } = useRawMaterialBrands(
    rawMaterialId,
    outletId,
    subOutletId,
    { brandMappings, skip: skipFetch }
  );

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Pre-select the raw material's default brand when the line has no brand chosen yet.
  useEffect(() => {
    if (!autoSelectDefault || loading || error || value !== undefined) return;
    if (!(Number(rawMaterialId) > 0)) return;
    const def = brands.find((b) => b.id === defaultBrandId) || null;
    onChangeRef.current?.(def ? def.id : null, def);
  }, [autoSelectDefault, loading, error, value, rawMaterialId, brands, defaultBrandId]);

  const options = useMemo(() => {
    const list = [
      { value: WITHOUT_BRAND_VALUE, label: 'Without Brand' },
      ...brands.map((b) => ({
        value: String(b.id),
        label: b.isDefault ? `${b.name} (Default)` : b.name,
      })),
    ];
    const selectedId = toBrandIdPayload(value);
    if (selectedId && !brands.some((b) => b.id === selectedId)) {
      list.push({ value: String(selectedId), label: savedBrandName || `Brand #${selectedId}` });
    }
    return list;
  }, [brands, value, savedBrandName]);

  const selectValue =
    value === undefined ? '' : value === null ? WITHOUT_BRAND_VALUE : String(value);

  if (readOnly) {
    const label = options.find((o) => o.value === selectValue)?.label;
    return <span className="text-sm text-gray-800">{label || savedBrandName || 'Without Brand'}</span>;
  }

  const handleChange = (e) => {
    const raw = e?.target?.value ?? '';
    const brandId = toBrandIdPayload(raw);
    onChange?.(brandId, brandId ? brands.find((b) => b.id === brandId) || null : null);
  };

  return (
    <SearchableSelect
      name={name}
      value={selectValue}
      onChange={handleChange}
      options={options}
      placeholder={
        placeholder ||
        (!(Number(rawMaterialId) > 0)
          ? 'Select material first'
          : loading
            ? 'Loading brands...'
            : 'Select Brand')
      }
      loading={loading}
      disabled={disabled || !(Number(rawMaterialId) > 0)}
      hasError={hasError}
      isClearable={false}
      className={className}
    />
  );
};

/** Brand id for a filter / query param: positive number, 0 ("Without Brand" where supported) or undefined (all brands). */
export const toBrandFilterParam = (val) => {
  if (val === null || val === undefined || val === '') return undefined;
  if (val === WITHOUT_BRAND_VALUE) return 0;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

let allBrandsPromise = null;
const fetchAllActiveBrands = () => {
  if (!allBrandsPromise) {
    allBrandsPromise = getAllActiveRawMaterialBrand()
      .then((res) => {
        const seen = new Set();
        return extractList(res)
          .map((b) => ({
            id: Number(b?.brandId ?? b?.id ?? 0),
            name: b?.nameEnglish || b?.brandName || b?.name || '',
          }))
          .filter((b) => b.id > 0 && !seen.has(b.id) && seen.add(b.id))
          .map((b) => ({ ...b, name: b.name || `Brand #${b.id}` }));
      })
      .catch((err) => {
        allBrandsPromise = null;
        throw err;
      });
  }
  return allBrandsPromise;
};

/**
 * Brand filter for list / report screens (stock ledger, barcode list, stock queries).
 * With one `rawMaterialId` it lists that material's mapped brands (scoped by outlet);
 * otherwise it lists all active brands. Empty selection = "All Brands".
 *
 * `value` / `onChange` use strings: '' = all, WITHOUT_BRAND_VALUE = without brand, '12' = brand id.
 * Convert to the API with `toBrandFilterParam(value)`.
 */
export const BrandFilterSelect = ({
  rawMaterialId,
  rawMaterialIds,
  outletId,
  subOutletId,
  value = '',
  onChange,
  allowWithoutBrand = false,
  placeholder = 'All Brands',
  disabled = false,
  className = '',
}) => {
  // Selected items: a single rawMaterialId or a list of rawMaterialIds.
  const itemIds = useMemo(() => {
    const list = Array.isArray(rawMaterialIds) ? rawMaterialIds : [rawMaterialId];
    return [...new Set(list.map(Number).filter((id) => id > 0))];
  }, [rawMaterialId, rawMaterialIds]);
  const itemKey = itemIds.join(',');
  const singleId = itemIds.length === 1 ? itemIds[0] : undefined;

  const scoped = useRawMaterialBrands(singleId, outletId, subOutletId);
  const [multiState, setMultiState] = useState({ key: null, brands: EMPTY_BRANDS });
  const [allBrands, setAllBrands] = useState(EMPTY_BRANDS);
  const [allLoading, setAllLoading] = useState(false);
  const useScoped = itemIds.length > 0;
  const multiKey = `${itemKey}|${Number(outletId) || 0}|${Number(subOutletId) || 0}`;

  // Several items selected: union of the brands mapped to each selected item.
  useEffect(() => {
    if (itemIds.length < 2) return undefined;
    let active = true;
    Promise.all(
      itemIds.map((id) => fetchRawMaterialBrands(id, outletId, subOutletId).catch(() => []))
    ).then((lists) => {
      if (!active) return;
      const seen = new Set();
      const merged = [];
      lists.flat().forEach((b) => {
        if (b && !seen.has(b.id)) {
          seen.add(b.id);
          merged.push(b);
        }
      });
      merged.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      setMultiState({ key: multiKey, brands: merged });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiKey]);

  useEffect(() => {
    if (useScoped) return undefined;
    let active = true;
    setAllLoading(true);
    fetchAllActiveBrands()
      .then((list) => active && setAllBrands(list))
      .catch(() => active && setAllBrands(EMPTY_BRANDS))
      .finally(() => active && setAllLoading(false));
    return () => {
      active = false;
    };
  }, [useScoped]);

  const multiReady = multiState.key === multiKey;
  const brands = !useScoped
    ? allBrands
    : singleId
    ? scoped.brands
    : multiReady
    ? multiState.brands
    : EMPTY_BRANDS;
  const loading = !useScoped ? allLoading : singleId ? scoped.loading : !multiReady;

  const options = useMemo(
    () => [
      ...(allowWithoutBrand ? [{ value: WITHOUT_BRAND_VALUE, label: 'Without Brand' }] : []),
      ...brands.map((b) => ({ value: String(b.id), label: b.name })),
    ],
    [brands, allowWithoutBrand]
  );

  return (
    <SearchableSelect
      name="brandFilter"
      value={value}
      onChange={(e) => onChange?.(e?.target?.value ?? '')}
      options={options}
      placeholder={loading ? 'Loading brands...' : placeholder}
      loading={loading}
      disabled={disabled}
      className={className}
    />
  );
};

export default BrandDropdown;
