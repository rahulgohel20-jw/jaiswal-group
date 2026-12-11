import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  LayoutList,
  SlidersHorizontal,
  Trash2,
  Loader2,
  AlertTriangle,
  FileText
} from 'lucide-react';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload, readBrandId } from '@/components/common/BrandDropdown';
import RawMaterialSearchPicker from '@/components/common/RawMaterialSearchPicker';
import { useNavigate } from 'react-router';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
  saveAdjustment,
  getCurrentStockListGet,
  getCurrentStockBrandWise,
} from '@/services/apiServices';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { formatRemarks } from '@/utils/textUtils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';

// ---- Per-line, brand-aware actual stock ----
// Key identifying the stock a row shows: scope + item + brand (null = Without Brand).
const lineStockKey = (orgId, subOutletId, subLocationId, itemId, brandId) =>
  `${Number(orgId) || 0}|${Number(subOutletId) || 0}|${Number(subLocationId) || 0}|${Number(itemId) || 0}|${
    brandId === null ? 'none' : Number(brandId) || 0
  }`;

const stockListFromResponse = (res) => {
  const data = res?.data?.data ?? res?.data ?? [];
  if (Array.isArray(data)) return data;
  for (const key of ['content', 'list', 'items', 'Current Stock Details']) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return [];
};

const stockQtyOf = (s) => {
  if (typeof s?.currentStock === 'object' && s.currentStock !== null) return Number(s.currentStock.currentStock ?? 0);
  if (s?.currentStock != null) return Number(s.currentStock);
  if (s?.availableStock != null) return Number(s.availableStock);
  if (s?.stock != null) return Number(s.stock);
  if (s?.quantity != null) return Number(s.quantity);
  return 0;
};

const brandStockInFlight = new Map();

/**
 * Stock of one item for one brand in the selected scope.
 * brandId number → /current-stock/list?brandId=N; null (Without Brand) → /current-stock/brand-wise?brandId=0.
 * Concurrent requests for the same item+brand+scope are deduped.
 */
const fetchItemBrandStock = ({ itemId, brandId, organizationId, subOutletId, subLocationId }) => {
  const key = lineStockKey(organizationId, subOutletId, subLocationId, itemId, brandId);
  if (brandStockInFlight.has(key)) return brandStockInFlight.get(key);
  const withoutBrand = brandId === null;
  const params = {
    itemIds: [Number(itemId)],
    itemType: 'RAW_MATERIAL',
    organizationId: Number(organizationId),
    ...(subOutletId ? { subOutletId: Number(subOutletId) } : {}),
    ...(subLocationId ? { subLocationId: Number(subLocationId) } : {}),
    brandId: withoutBrand ? 0 : Number(brandId),
  };
  const request = (withoutBrand ? getCurrentStockBrandWise({ ...params, itemId: Number(itemId) }) : getCurrentStockListGet(params))
    .then((res) => {
      let rows = stockListFromResponse(res).filter(
        (s) => Number(s.itemId || s.rawMaterialId || s.rawMaterial?.id || s.id) === Number(itemId)
      );
      // The server filters by brand; if it still returns rows for several brands, keep the requested one.
      if (new Set(rows.map(readBrandId)).size > 1) {
        const target = withoutBrand ? null : Number(brandId);
        rows = rows.filter((s) => readBrandId(s) === target);
      }
      return { stock: rows.reduce((sum, s) => sum + stockQtyOf(s), 0), row: rows[0] || null };
    })
    .finally(() => brandStockInFlight.delete(key));
  brandStockInFlight.set(key, request);
  return request;
};

const extractStockInfo = (item) => {
  const stockObj = item?.currentStock;
  let currentStock = 0;
  let unitName =
    item?.currentStock?.unitName ||
    item?.currentStock?.unitSymbol ||
    item?.unit?.nameEnglish ||
    item?.unitName ||
    item?.unit ||
    'Units';
  let unitId =
    item?.currentStock?.unitId ??
    item?.unitId ??
    item?.unit?.id ??
    0;

  if (typeof stockObj === 'object' && stockObj !== null) {
    currentStock = Number(stockObj.currentStock ?? 0);
  } else if (typeof stockObj === 'number') {
    currentStock = stockObj;
  } else if (item?.availableStock != null) {
    currentStock = Number(item.availableStock);
  } else if (item?.actualStock != null) {
    currentStock = Number(item.actualStock);
  } else {
    currentStock = 0;
  }

  return { currentStock, unitName, unitId };
};

const extractRateInfo = (item) => {
  const rate =
    item?.unitRate ??
    item?.supplierRate ??
    item?.rate ??
    item?.price ??
    item?.currentStock?.unitRate ??
    item?.currentStock?.rate ??
    '';
  return rate !== '' && rate !== null && rate !== undefined ? Number(rate) : '';
};

const mapCategory = (item) => ({
  value: String(item.id),
  label: item.nameEnglish || item.categoryName || item.name || item.label,
});

const normalizeUnit = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || `Outlet #${item.id}`,
  code: item.companyCode || item.code || '',
  originalData: item,
});

const normalizeSubUnit = (item) => ({
  id: item.id,
  name: item.subOutletName || item.name || `Sub-Outlet #${item.id}`,
  code: item.subOutletCode || item.companyCode || item.code || '',
  organizationId: item.organizationId ?? item.outletId ?? item.outlet?.id,
  status: item.status || (item.isActive !== false ? 'active' : 'inactive'),
  originalData: item,
});

const UNIT_BADGE_STYLES = {
  MT: 'bg-gray-100 text-gray-700 border-gray-200',
  PCS: 'bg-blue-50 text-[#084E92] border-blue-200',
  PIECES: 'bg-blue-50 text-[#084E92] border-blue-200',
  BOX: 'bg-amber-50 text-amber-700 border-amber-200',
  KG: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  KILOGRAM: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  KILOGRAMS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LTR: 'bg-purple-50 text-purple-700 border-purple-200',
  LITRE: 'bg-purple-50 text-purple-700 border-purple-200',
  LITRES: 'bg-purple-50 text-purple-700 border-purple-200',
  MTR: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  METER: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  METERS: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  GRAM: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  GRAMS: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  G: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const UnitBadge = ({ unit }) => {
  const label = unit || 'Units';
  const key = String(label).toUpperCase().trim();
  return (
    <span
      className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-mono font-medium uppercase border whitespace-nowrap ${UNIT_BADGE_STYLES[key] || 'bg-gray-100 text-gray-600 border-gray-200'
        }`}
    >
      {label}
    </span>
  );
};

const formatQty = (value) =>
  Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const CreateManualAdjustment = () => {
  const navigate = useNavigate();

  // Role Scoping & Permissions
  const { canAdd, canView } = usePagePermissions('Manual Adjustment');
  const {
    loading: scopeLoading,
    isOutletUser,
    isCompanyUser,
    units: scopeUnits,
    effectiveOutletId,
    getSubOutlets,
    getSubLocations,
  } = useOrgScope();

  /* Header fields */
  const [manageDate, setManageDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [outlet, setOutlet] = useState('');
  const [subOutlet, setSubOutlet] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [category, setCategory] = useState('');

  /* Auxiliary data */
  const [allOutlets, setAllOutlets] = useState([]);
  const [subUnits, setSubUnits] = useState([]);
  const [subLocations, setSubLocations] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [subUnitsLoading, setSubUnitsLoading] = useState(false);
  const [subLocationsLoading, setSubLocationsLoading] = useState(false);

  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState(null);

  /* Raw Material Items for category */
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);

  /* Adjustment rows in manifest */
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);

  /* Pending Location Change Confirmation Modal */
  const [pendingOrgChange, setPendingOrgChange] = useState(null);

  // Auto-set Outlet for Outlet User once scope is resolved
  useEffect(() => {
    if (!scopeLoading) {
      if (isOutletUser && effectiveOutletId) {
        setOutlet(String(effectiveOutletId));
      } else if (!isOutletUser) {
        setOutlet('');
      }
    }
  }, [isOutletUser, effectiveOutletId, scopeLoading]);

  /* 1. Outlets from scope */
  useEffect(() => {
    if (Array.isArray(scopeUnits)) {
      setAllOutlets(scopeUnits.map(normalizeUnit));
      setUnitsLoading(false);
    }
  }, [scopeUnits]);

  /* 2. Sub-Outlets from scope */
  useEffect(() => {
    if (!outlet) {
      setSubUnits([]);
      return;
    }
    const list = getSubOutlets(outlet);
    setSubUnits((Array.isArray(list) ? list : []).map(normalizeSubUnit));
    setSubUnitsLoading(false);
  }, [outlet, getSubOutlets]);

  /* 3. Sub-Locations when Sub-Outlet changes */
  useEffect(() => {
    if (!subOutlet) {
      setSubLocations([]);
      setSubLocation('');
      return;
    }
    const locs = getSubLocations(subOutlet);
    setSubLocations(Array.isArray(locs) ? locs : []);
    setSubLocationsLoading(false);
  }, [subOutlet, getSubLocations]);

  /* Outlet Options based on Role Scope */
  const outletOptions = useMemo(() => {
    if (isCompanyUser) {
      return (scopeUnits || []).map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    if (scopeUnits && scopeUnits.length > 0) {
      return scopeUnits.map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    return allOutlets.map((unit) => ({
      value: String(unit.id),
      label: `${unit.name}${unit.code ? ` (${unit.code})` : ''}`,
    }));
  }, [isCompanyUser, scopeUnits, allOutlets]);

  /* Sub-Outlet Options based on selected Outlet / Logged-in Outlet */
  const subOutletOptions = useMemo(() => {
    const targetOutletId = outlet || (isOutletUser ? effectiveOutletId : null);
    if (!targetOutletId) return [];
    return subUnits
      .filter(
        (sub) =>
          sub.status === 'active' &&
          String(sub.organizationId) === String(targetOutletId)
      )
      .map((sub) => ({
        value: String(sub.id),
        label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
      }));
  }, [subUnits, outlet, isOutletUser, effectiveOutletId]);

  /* Sub-Location Options based on selected Sub-Outlet */
  const subLocationOptions = useMemo(() => {
    return subLocations.map((loc) => ({
      value: String(loc.id),
      label: `${loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`}${loc.locationType || loc.type ? ` (${loc.locationType || loc.type})` : ''
        }`,
    }));
  }, [subLocations]);

  /* 3. Fetch Raw Material Categories only when Outlet is selected/resolved */
  const fetchCategories = useCallback(async () => {
    const activeOutlet = outlet || (isOutletUser ? effectiveOutletId : '');
    if (!isOutletUser && !activeOutlet) {
      setCategories([]);
      return;
    }

    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const res = await getAllRawMaterialCategory(0);
      const raw = res?.data?.data?.['Raw Material Category Details'] || res?.data?.data || res?.data || [];
      const list = Array.isArray(raw) ? raw : [];
      setCategories(list.map(mapCategory));
    } catch (err) {
      console.error('Failed to load raw material categories:', err);
      setCategoriesError('Failed to load categories');
      setCategories([]);
    } finally {
      setCategoriesLoading(false);
    }
  }, [outlet, isOutletUser, effectiveOutletId]);

  useEffect(() => {
    const activeOutlet = outlet || (isOutletUser ? effectiveOutletId : '');
    if (activeOutlet) {
      fetchCategories();
    } else {
      setCategories([]);
      setCategory('');
      setItems([]);
    }
  }, [outlet, isOutletUser, effectiveOutletId, fetchCategories]);

  const categoryOptions = useMemo(() => [
    { value: '', label: 'All Categories' },
    ...categories,
  ], [categories]);

  /* 4. Fetch Raw Material Items when Category, Outlet, Sub-Outlet, or Sub-Location changes */
  const fetchItems = useCallback(async () => {
    const targetOrg = outlet || (isOutletUser ? effectiveOutletId : '') || getOrgIdFromToken() || '';
    if (!targetOrg) {
      setItems([]);
      return;
    }

    setItemsLoading(true);
    try {
      const targetSub = subOutlet || '';
      const targetSubLocation = subLocation || '';
      const catId = category && category !== 'ALL' && category !== '0' ? Number(category) : null;
      const res = await getAllRawMaterialItems(catId, 0, true, '', '', '', targetOrg, targetSub);
      const raw = res?.data?.data?.['Raw Material Details'] || res?.data?.data || res?.data || [];
      let rawList = Array.isArray(raw) ? raw : [];

      if (targetOrg && rawList.length > 0) {
        try {
          const params = {
            itemIds: rawList.map((r) => r.id),
            itemType: 'RAW_MATERIAL',
            organizationId: Number(targetOrg),
          };
          if (targetSub) {
            params.subOutletId = Number(targetSub);
          }
          if (targetSubLocation) {
            params.subLocationId = Number(targetSubLocation);
          }
          const stockRes = await getCurrentStockListGet(params);
          const stockData = stockRes?.data?.data ?? stockRes?.data ?? [];
          const stockList = Array.isArray(stockData)
            ? stockData
            : Array.isArray(stockData?.content)
              ? stockData.content
              : Array.isArray(stockData?.list)
                ? stockData.list
                : [];
          if (stockList.length > 0) {
            rawList = rawList.map((item) => {
              const matched = stockList.find((s) => Number(s.itemId || s.id) === Number(item.id));
              if (matched) {
                return {
                  ...item,
                  currentStock: matched,
                };
              }
              return item;
            });
          }
        } catch (stockErr) {
          console.error('Failed to fetch stock list in fetchItems:', stockErr);
        }
      }

      const mapped = rawList.map((item) => {
        const { currentStock, unitName, unitId } = extractStockInfo(item);
        const rate = extractRateInfo(item);
        return {
          id: item.id,
          sku: item.sku || item.itemCode || item.code || `RM-${String(item.id).padStart(4, '0')}`,
          itemName: item.nameEnglish || item.name || `Item #${item.id}`,
          nameEnglish: item.nameEnglish || item.name || `Item #${item.id}`,
          itemCode: item.sku || item.itemCode || item.code || '',
          code: item.sku || item.itemCode || item.code || '',
          category: item.rawMaterialCat?.nameEnglish || item.rawMaterialCategoryName || '',
          unit: unitName,
          unitId: unitId,
          unitRate: rate,
          price: rate,
          supplierRate: rate,
          actualStock: currentStock,
          currentStock: currentStock,
          originalData: item,
        };
      });

      setItems(mapped);

      // If rows are already added in manifest, update their actualStock & unitRate for the new organization
      setRows((prevRows) => {
        if (prevRows.length === 0) return prevRows;
        return prevRows.map((r) => {
          const matching = mapped.find((m) => Number(m.id) === Number(r.id));
          if (matching) {
            return {
              ...r,
              // Rows with a brand get their stock from the brand-aware per-row fetch.
              actualStock: r.brandId !== undefined ? r.actualStock : matching.actualStock,
              unit: matching.unit || r.unit,
              unitId: matching.unitId || r.unitId,
              unitRate: r.unitRate !== '' && r.unitRate !== undefined ? r.unitRate : matching.unitRate,
            };
          }
          return r;
        });
      });
    } catch (err) {
      console.error('Failed to load raw material items:', err);
      setItems([]);
    } finally {
      setItemsLoading(false);
    }
  }, [category, outlet, subOutlet, subLocation, isOutletUser, effectiveOutletId]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  /* Brand-aware actual stock per row: whenever a row's brand (or the outlet / sub-outlet / sub-location)
     changes, fetch that item's stock for the row's brand. Rows whose brand is still loading (undefined)
     keep the item-level stock from the bulk fetches. */
  const rowStockRequestRef = useRef({}); // item id -> stock key requested last
  const stockOrgId = outlet || (isOutletUser ? effectiveOutletId : '') || getOrgIdFromToken() || '';
  useEffect(() => {
    if (!stockOrgId) return;
    rows.forEach((line) => {
      if (line.brandId === undefined || !line.id) return;
      const key = lineStockKey(stockOrgId, subOutlet, subLocation, line.id, line.brandId);
      if (line.brandStockKey === key || rowStockRequestRef.current[line.id] === key) return;
      rowStockRequestRef.current[line.id] = key;
      fetchItemBrandStock({
        itemId: line.id,
        brandId: line.brandId,
        organizationId: stockOrgId,
        subOutletId: subOutlet,
        subLocationId: subLocation,
      })
        .then(({ stock, row: stockRow }) => {
          if (rowStockRequestRef.current[line.id] !== key) return; // superseded by a newer brand / scope
          setRows((prev) =>
            prev.map((r) =>
              r.id === line.id && r.brandId === line.brandId
                ? {
                    ...r,
                    actualStock: stock,
                    brandStockKey: key,
                    unit: r.unit || stockRow?.unitName || stockRow?.unitSymbol,
                    unitId: r.unitId || stockRow?.unitId,
                  }
                : r
            )
          );
        })
        .catch((err) => {
          console.warn('Failed to fetch brand-wise stock for item:', line.id, err);
        });
    });
  }, [rows, stockOrgId, subOutlet, subLocation]);

  /* Dynamic stock recalculation when source organization, sub-outlet, or sub-location changes */
  const handleSourceOrgChange = async (targetOrgId, targetSubOutletId, targetSubLocationId) => {
    setItemsLoading(true);
    try {
      const catId = category && category !== 'ALL' && category !== '0' ? Number(category) : null;
      const res = await getAllRawMaterialItems(
        catId,
        0,
        true,
        '',
        '',
        '',
        targetOrgId || '',
        targetSubOutletId || ''
      );
      const raw = res?.data?.data?.['Raw Material Details'] || res?.data?.data || res?.data || [];
      let rawList = Array.isArray(raw) ? raw : [];

      if (targetOrgId && rawList.length > 0) {
        try {
          const params = {
            itemIds: rawList.map((r) => r.id),
            itemType: 'RAW_MATERIAL',
            organizationId: Number(targetOrgId),
          };
          if (targetSubOutletId) {
            params.subOutletId = Number(targetSubOutletId);
          }
          if (targetSubLocationId) {
            params.subLocationId = Number(targetSubLocationId);
          }
          const stockRes = await getCurrentStockListGet(params);
          const stockData = stockRes?.data?.data ?? stockRes?.data ?? [];
          const stockList = Array.isArray(stockData)
            ? stockData
            : Array.isArray(stockData?.content)
              ? stockData.content
              : Array.isArray(stockData?.list)
                ? stockData.list
                : [];
          if (stockList.length > 0) {
            rawList = rawList.map((item) => {
              const matched = stockList.find((s) => Number(s.itemId || s.id) === Number(item.id));
              if (matched) {
                return {
                  ...item,
                  currentStock: matched,
                };
              }
              return item;
            });
          }
        } catch (stockErr) {
          console.error('Failed to fetch stock list in handleSourceOrgChange:', stockErr);
        }
      }

      const mapped = rawList.map((item) => {
        const { currentStock, unitName, unitId } = extractStockInfo(item);
        const rate = extractRateInfo(item);
        return {
          id: item.id,
          sku: item.sku || item.itemCode || item.code || `RM-${String(item.id).padStart(4, '0')}`,
          itemName: item.nameEnglish || item.name || `Item #${item.id}`,
          nameEnglish: item.nameEnglish || item.name || `Item #${item.id}`,
          itemCode: item.sku || item.itemCode || item.code || '',
          code: item.sku || item.itemCode || item.code || '',
          category: item.rawMaterialCat?.nameEnglish || item.rawMaterialCategoryName || '',
          unit: unitName,
          unitId: unitId,
          unitRate: rate,
          price: rate,
          supplierRate: rate,
          actualStock: currentStock,
          currentStock: currentStock,
          originalData: item,
        };
      });

      setItems(mapped);

      if (rows.length > 0 && targetOrgId) {
        const itemIds = rows.map((r) => r.id).filter(Boolean);
        try {
          const params = {
            itemIds,
            itemType: 'RAW_MATERIAL',
            organizationId: Number(targetOrgId),
          };
          if (targetSubOutletId) {
            params.subOutletId = Number(targetSubOutletId);
          }
          if (targetSubLocationId) {
            params.subLocationId = Number(targetSubLocationId);
          }
          const stockRes = await getCurrentStockListGet(params);
          const stockData = stockRes?.data?.data ?? stockRes?.data ?? [];
          const stockList = Array.isArray(stockData)
            ? stockData
            : Array.isArray(stockData?.content)
              ? stockData.content
              : Array.isArray(stockData?.list)
                ? stockData.list
                : [];

          setRows((prevRows) =>
            prevRows.map((r) => {
              const matchedStock = stockList.find(
                (s) => Number(s.itemId || s.id) === Number(r.id)
              );
              if (matchedStock) {
                return {
                  ...r,
                  actualStock: r.brandId !== undefined ? r.actualStock : Number(matchedStock.currentStock ?? 0),
                  unit: matchedStock.unitName || matchedStock.unitSymbol || r.unit,
                  unitId: matchedStock.unitId || r.unitId,
                };
              }
              const matchedRaw = mapped.find((m) => Number(m.id) === Number(r.id));
              if (matchedRaw) {
                return {
                  ...r,
                  actualStock: r.brandId !== undefined ? r.actualStock : matchedRaw.actualStock,
                  unit: matchedRaw.unit || r.unit,
                  unitId: matchedRaw.unitId || r.unitId,
                  unitRate: r.unitRate !== '' && r.unitRate !== undefined ? r.unitRate : matchedRaw.unitRate,
                };
              }
              return r;
            })
          );
        } catch (stockErr) {
          console.error('Failed to fetch current stock list:', stockErr);
          setRows((prevRows) =>
            prevRows.map((r) => {
              const matchedRaw = mapped.find((m) => Number(m.id) === Number(r.id));
              return matchedRaw && r.brandId === undefined ? { ...r, actualStock: matchedRaw.actualStock } : r;
            })
          );
        }
      }
    } catch (err) {
      console.error('Failed to update items and stock for new location:', err);
    } finally {
      setItemsLoading(false);
    }
  };

  const handleOutletChange = (newOutlet) => {
    if (String(newOutlet) === String(outlet)) return;
    const unitObj = allOutlets.find((u) => String(u.id) === String(newOutlet));
    const targetName = unitObj?.name || 'selected outlet';

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'outlet',
        targetOrgId: newOutlet,
        targetSubOutletId: '',
        targetSubLocationId: '',
        targetName,
      });
    } else {
      setOutlet(newOutlet);
      setSubOutlet('');
      setSubLocation('');
      handleSourceOrgChange(newOutlet, '', '');
    }
  };

  const handleSubOutletChange = (newSub) => {
    if (String(newSub) === String(subOutlet)) return;
    const subObj = subUnits.find((s) => String(s.id) === String(newSub));
    const parentOrg = outlet || (isOutletUser ? effectiveOutletId : '');
    const targetName = subObj?.name || (newSub ? 'selected sub-outlet' : 'main store');

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'subOutlet',
        targetOrgId: parentOrg,
        targetSubOutletId: newSub,
        targetSubLocationId: '',
        targetName,
      });
    } else {
      setSubOutlet(newSub);
      setSubLocation('');
      handleSourceOrgChange(parentOrg, newSub, '');
    }
  };

  const handleSubLocationChange = (newSubLoc) => {
    if (String(newSubLoc) === String(subLocation)) return;
    const parentOrg = outlet || (isOutletUser ? effectiveOutletId : '');
    const locObj = subLocations.find((l) => String(l.id) === String(newSubLoc));
    const targetName = locObj?.subLocationName || locObj?.locationName || locObj?.name || (newSubLoc ? 'selected sub-location' : 'all sub-locations');

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'subLocation',
        targetOrgId: parentOrg,
        targetSubOutletId: subOutlet,
        targetSubLocationId: newSubLoc,
        targetName,
      });
    } else {
      setSubLocation(newSubLoc);
      handleSourceOrgChange(parentOrg, subOutlet, newSubLoc);
    }
  };

  const handleConfirmOrgChange = async () => {
    if (!pendingOrgChange) return;
    const { type, targetOrgId, targetSubOutletId, targetSubLocationId } = pendingOrgChange;
    if (type === 'outlet') {
      setOutlet(targetOrgId);
      setSubOutlet('');
      setSubLocation('');
      await handleSourceOrgChange(targetOrgId, '', '');
    } else if (type === 'subOutlet') {
      setSubOutlet(targetSubOutletId);
      setSubLocation('');
      await handleSourceOrgChange(targetOrgId, targetSubOutletId, '');
    } else if (type === 'subLocation') {
      setSubLocation(targetSubLocationId);
      await handleSourceOrgChange(targetOrgId, targetSubOutletId, targetSubLocationId);
    }
    setPendingOrgChange(null);
  };

  const handleCancelOrgChange = () => {
    setPendingOrgChange(null);
  };

  /* Add an item to adjustment manifest */
  const handleAddItem = (item) => {
    if (!item) return;
    const newRow = {
      id: item.id,
      sku: item.sku,
      itemName: item.itemName,
      category: item.category,
      unit: item.unit,
      unitId: item.unitId,
      actualStock: item.actualStock,
      unitRate: item.unitRate !== undefined && item.unitRate !== null ? item.unitRate : '',
      physicalStock: '',
      remarks: '',
      brandId: undefined,
      brandName: '',
    };

    setRows((prev) => {
      if (prev.some((row) => Number(row.id) === Number(item.id))) return prev;
      return [...prev, newRow];
    });
  };

  /* Remove an item from adjustment manifest */
  const handleRemoveItem = (id) => {
    delete rowStockRequestRef.current[id]; // re-adding the item must fetch its brand stock again
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  /* Update physicalStock, unitRate, or remarks in a row */
  const updateRow = (id, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (field === 'physicalStock' && value !== '') {
          const numVal = Number(value);
          if (isNaN(numVal) || numVal < 0) {
            notify.warning('Physical stock quantity cannot be negative');
            return row;
          }
          const actual = Number(row.actualStock || 0);
          if (actual <= 0 && numVal < actual) {
            notify.warning(`Cannot decrease stock for ${row.itemName} when current stock is 0`);
            return row;
          }
        }
        return { ...row, [field]: value };
      })
    );
  };

  /* Single Adjustment Delta Calculation: Physical Stock - Actual Stock */
  const getAdjustmentDelta = (row) => {
    if (row.physicalStock === '' || row.physicalStock === null || row.physicalStock === undefined) {
      return null;
    }
    const physical = Number(row.physicalStock);
    const actual = Number(row.actualStock || 0);
    return physical - actual;
  };

  /* Cancel Action */
  const handleCancel = () => {
    navigate('/inventory/manual-adjustment-listing');
  };

  /* Save / Post Directly Action */
  const handleSave = async (postDirectly = false) => {
    const targetOutletId = outlet || (isOutletUser ? effectiveOutletId : null);
    if (!targetOutletId) {
      notify.warning('Please select an Outlet');
      return;
    }

    if (rows.length === 0) {
      notify.warning('Please add at least one item to adjust');
      return;
    }

    const adjustedRows = rows.filter(
      (row) => row.physicalStock !== '' && row.physicalStock !== null && row.physicalStock !== undefined
    );

    if (adjustedRows.length === 0) {
      notify.warning('Please enter physical stock quantity for at least one item');
      return;
    }

    // Validate non-negative quantities, decrease on zero stock, and rates
    for (const r of adjustedRows) {
      const actual = Number(r.actualStock || 0);
      const physical = Number(r.physicalStock);
      const delta = physical - actual;

      if (actual <= 0 && delta < 0) {
        notify.warning(`Cannot decrease stock for ${r.itemName} as current stock is 0`);
        return;
      }
      if (physical < 0) {
        notify.warning(`Physical stock quantity cannot be negative for ${r.itemName}`);
        return;
      }
      if (r.unitRate !== '' && r.unitRate !== null && Number(r.unitRate) < 0) {
        notify.warning(`Unit rate cannot be negative for ${r.itemName}`);
        return;
      }
    }

    setSaving(true);
    try {
      const currentUserId = Number(getUserIdFromToken() || localStorage.getItem('userId') || 0);

      const payload = {
        organizationId: Number(targetOutletId),
        subOutletId: subOutlet ? Number(subOutlet) : null,
        subLocationId: subLocation ? Number(subLocation) : null,
        adjustmentDate: manageDate,
        remarks: 'Manual Stock Adjustment',
        postDirectly: Boolean(postDirectly),
        userId: currentUserId || undefined,
        createdBy: currentUserId || undefined,
        items: adjustedRows.map((row) => {
          const actualStockVal = Number(row.actualStock ?? row.currentStock ?? 0);
          const physicalStockVal = Number(row.physicalStock ?? 0);
          const delta = physicalStockVal - actualStockVal;
          const absDelta = Math.abs(delta);
          return {
            adjustmentType: delta >= 0 ? 'ADDITION' : 'DEDUCTION',
            rawMaterialId: Number(row.id),
            itemId: Number(row.id),
            itemType: 'RAW_MATERIAL',
            brandId: toBrandIdPayload(row.brandId),
            unitId: Number(row.unitId || 0),
            unitRate: Number(row.unitRate || 0),
            currentStock: actualStockVal,
            afterAdjustmentStock: physicalStockVal,
            adjustmentQuantity: absDelta,
            remarks: formatRemarks(row.remarks || ''),
          };
        }),
      };

      await saveAdjustment(payload);
      if (postDirectly) {
        notify.success('Manual stock adjustment created and stock updated directly');
      } else {
        notify.success('Manual stock adjustment saved successfully as draft');
      }

      navigate('/inventory/manual-adjustment-listing');
    } catch (err) {
      console.error('Failed to save manual adjustment:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to save manual stock adjustment';
      notify.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  if (!canAdd) {
    return <AccessDenied pageTitle="Manual Adjustment" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-6">
        <PageHeader
          title="Manual Adjustment Creation"
          description="Reconcile physical inventory discrepancies with audit ledger entries"
          actions={
            <button
              type="button"
              onClick={() => navigate('/inventory/manual-adjustment-listing')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Listing
            </button>
          }
        />

        {/* Adjustment Details Card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm">
          <div className="flex items-center gap-3 px-6 py-4 border-b border-[#E2E8F0]">
            <div className="w-9 h-9 rounded-lg bg-[#EFF4FF] flex items-center justify-center shrink-0">
              <SlidersHorizontal size={16} className="text-[#084E92]" />
            </div>
            <div>
              <p className="font-semibold text-[#0F172A] text-sm">Adjustment Details</p>
              <p className="text-xs text-gray-400">Warehouse location and category routing parameters</p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Row 1: Date, Outlet, Sub-Outlet, Sub-Location */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${isOutletUser ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
                } gap-4`}
            >
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  MANAGE DATE <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Calendar
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="date"
                    value={manageDate}
                    onChange={(e) => setManageDate(e.target.value)}
                    className="w-full h-10 border border-[#E2E8F0] rounded-xl pl-10 pr-3.5 outline-none text-xs font-medium text-[#0F172A] focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                  />
                </div>
              </div>

              {/* Unit: Only rendered for non-unit users */}
              {!isOutletUser && (
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    UNIT <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    options={outletOptions}
                    value={outlet}
                    onChange={(e) => handleOutletChange(e.target.value)}
                    placeholder={unitsLoading ? 'Loading units...' : 'Select Unit'}
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  SUB-UNIT <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                </label>
                <SearchableSelect
                  options={subOutletOptions}
                  value={subOutlet}
                  onChange={(e) => handleSubOutletChange(e.target.value)}
                  disabled={(!isOutletUser && !outlet) || subUnitsLoading}
                  placeholder={
                    !isOutletUser && !outlet
                      ? 'Select Unit first'
                      : subUnitsLoading
                        ? 'Loading sub units...'
                        : 'Select Sub-Unit'
                  }
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  SUB-LOCATION <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                </label>
                <SearchableSelect
                  options={subLocationOptions}
                  value={subLocation}
                  onChange={(e) => handleSubLocationChange(e.target.value)}
                  disabled={!subOutlet || subLocationsLoading}
                  placeholder={
                    !subOutlet
                      ? 'Select Sub-Unit first'
                      : subLocationsLoading
                        ? 'Loading sub locations...'
                        : 'Select Sub-Location'
                  }
                />
              </div>
            </div>

            {/* Row 2: Category & Search/Add Item */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                  CATEGORY <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                </label>
                <SearchableSelect
                  options={categoryOptions}
                  value={category || ''}
                  onChange={(e) => {
                    setCategory(e.target.value);
                  }}
                  disabled={(!isOutletUser && !outlet) || categoriesLoading}
                  placeholder={
                    !isOutletUser && !outlet
                      ? 'Select Outlet first'
                      : categoriesLoading
                        ? 'Loading categories...'
                        : 'All Categories'
                  }
                />
                {categoriesError && <p className="text-xs text-red-500 mt-1">{categoriesError}</p>}
              </div>

              <div>
                <RawMaterialSearchPicker
                  items={items}
                  alreadyAddedIds={rows.map((r) => r.id)}
                  onSelect={handleAddItem}
                  disabled={(!isOutletUser && !outlet) || itemsLoading}
                  loading={itemsLoading}
                  placeholder={
                    !isOutletUser && !outlet
                      ? 'Select Outlet first'
                      : itemsLoading
                        ? 'Loading items...'
                        : 'Search raw material by SKU, name, or code...'
                  }
                  label="SEARCH & ADD ITEM"
                  isSticky={false}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Manual Adjustment Details Table Card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#EFF4FF] flex items-center justify-center shrink-0">
                <LayoutList size={16} className="text-[#084E92]" />
              </div>
              <div>
                <p className="font-semibold text-[#0F172A] text-sm">Manual Adjustment Details</p>
                <p className="text-xs text-gray-400">
                  Reconcile physical stock against actual recorded inventory
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-gray-500">
              <span className="px-3 py-1 rounded-full bg-gray-100 font-medium text-gray-700">
                Items loaded: <span className="font-bold text-[#084E92]">{rows.length} item{rows.length !== 1 ? 's' : ''}</span>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="px-6 py-3.5">ITEM NAME</th>
                  <th className="px-4 py-3.5">CATEGORY</th>
                  <th className="px-4 py-3.5 min-w-[160px]">BRAND</th>
                  <th className="px-4 py-3.5">UNIT</th>
                  <th className="px-4 py-3.5">ACTUAL STOCK</th>
                  <th className="px-4 py-3.5 min-w-[120px]">UNIT RATE (₹)</th>
                  <th className="px-4 py-3.5 min-w-[140px]">PHYSICAL STOCK</th>
                  <th className="px-4 py-3.5 min-w-[120px] text-center">ADJUSTMENT</th>
                  <th className="px-4 py-3.5 min-w-[180px]">REMARKS</th>
                  <th className="px-4 py-3.5 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-gray-400">
                      {!category
                        ? 'Select a category above and search items to start adjusting stock.'
                        : 'No items added to adjustment manifest yet. Use "SEARCH ITEM" above to add items.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const delta = getAdjustmentDelta(row);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-6 py-3.5">
                          <p className="font-bold text-[#0F172A] text-xs">{row.itemName}</p>
                        </td>
                        <td className="px-4 py-3.5 text-gray-600 font-medium">{row.category || '—'}</td>
                        <td className="px-4 py-3.5">
                          <BrandDropdown
                            rawMaterialId={row.id}
                            outletId={Number(outlet || (isOutletUser ? effectiveOutletId : '')) || undefined}
                            subOutletId={Number(subOutlet) || undefined}
                            value={row.brandId}
                            savedBrandName={row.brandName}
                            onChange={(brandId, brand) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, brandId, brandName: brand?.name || '' } : r
                                )
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <UnitBadge unit={row.unit} />
                        </td>
                        <td className="px-4 py-3.5 font-bold text-gray-800 font-mono text-xs">
                          {formatQty(row.actualStock)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="relative w-28">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-semibold pointer-events-none">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0.00"
                              value={row.unitRate ?? ''}
                              onChange={(e) => updateRow(row.id, 'unitRate', e.target.value)}
                              className="w-full h-9 border border-[#C3C6D1] rounded-lg pl-6 pr-2 outline-none text-xs font-mono font-medium focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Enter phy"
                            value={row.physicalStock}
                            onChange={(e) => updateRow(row.id, 'physicalStock', e.target.value)}
                            className="w-32 h-9 border border-[#C3C6D1] rounded-lg px-3 outline-none text-xs font-mono font-medium focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                          />
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {delta === null ? (
                            <span className="inline-block px-3 py-1 rounded-lg text-xs font-mono font-semibold bg-gray-50 text-gray-300 border border-gray-100">
                              —
                            </span>
                          ) : delta > 0 ? (
                            <span className="inline-block px-3 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              + {formatQty(delta)}
                            </span>
                          ) : delta < 0 ? (
                            <span className="inline-block px-3 py-1 rounded-lg text-xs font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              - {formatQty(Math.abs(delta))}
                            </span>
                          ) : (
                            <span className="inline-block px-3 py-1 rounded-lg text-xs font-mono font-semibold bg-gray-50 text-gray-500 border border-gray-200">
                              0.00
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <input
                            type="text"
                            placeholder="Enter remarks..."
                            value={row.remarks}
                            onChange={(e) => updateRow(row.id, 'remarks', e.target.value)}
                            onBlur={() => updateRow(row.id, 'remarks', formatRemarks(row.remarks || ''))}
                            className="w-full h-9 border border-[#C3C6D1] rounded-lg px-3 outline-none text-xs text-gray-700 focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                          />
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(row.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 flex-wrap">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="px-6 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 transition shadow-xs cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl border border-[#084E92] text-[#084E92] bg-white hover:bg-blue-50 text-xs font-semibold shadow-xs transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
            Save as Draft
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#073e77] transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            Update Stock Directly
          </button>
        </div>

        {/* Confirmation Dialog for Location Change */}
        <Dialog open={Boolean(pendingOrgChange)} onOpenChange={(open) => !open && handleCancelOrgChange()}>
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">Change Warehouse Location?</DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    Updating stock levels for manifest items
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <div className="py-2 text-xs text-gray-600 leading-relaxed">
              Changing the location to <strong className="text-gray-900">{pendingOrgChange?.targetName}</strong> will recalculate and update the current available stock for the <strong className="text-gray-900">{rows.length} item{rows.length > 1 ? 's' : ''}</strong> in your adjustment manifest. Do you want to proceed?
            </div>
            <DialogFooter className="flex items-center justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={handleCancelOrgChange}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmOrgChange}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#073e77] rounded-xl transition shadow-sm cursor-pointer"
              >
                Proceed & Update Stock
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Container>
  );
};

export default CreateManualAdjustment;
