import { Filter } from 'lucide-react';
import {
  normalizeStockTransferItemType,
  normalizeStockTransferReferenceType,
} from '@/services/apiServices';

export const REFERENCE_TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Types' },
  { value: 'GENERAL', label: 'General' },
  { value: 'PRODUCTION_PLAN', label: 'Production Plan' },
  { value: 'LEFTOVER_TRANSFER', label: 'Leftover Transfer' },
];

export const ITEM_TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Item Types' },
  { value: 'RAW_MATERIAL', label: 'Raw Material' },
  { value: 'ASSET', label: 'Asset' },
  { value: 'SEMI_FINISHED', label: 'Semi Finished' },
  { value: 'PACKAGING', label: 'Packaging' },
  { value: 'KITCHEN_CONSUMABLE', label: 'Kitchen Consumable' },
  { value: 'MENU_ITEM', label: 'Menu Item' },
  { value: 'FINISHED_FOOD', label: 'Finished Food' },
];

const ITEM_TYPE_LABEL_MAP = {
  RAW_MATERIAL: 'Raw Material',
  ASSET: 'Asset',
  SEMI_FINISHED: 'Semi Finished',
  PACKAGING: 'Packaging',
  KITCHEN_CONSUMABLE: 'Kitchen Consumable',
  MENU_ITEM: 'Menu Item',
  FINISHED_FOOD: 'Finished Food',
};

const ITEM_TYPE_TEXT_CLASSES = {
  RAW_MATERIAL: 'text-blue-700',
  ASSET: 'text-amber-700',
  SEMI_FINISHED: 'text-purple-700',
  PACKAGING: 'text-cyan-700',
  KITCHEN_CONSUMABLE: 'text-orange-700',
  MENU_ITEM: 'text-indigo-700',
  FINISHED_FOOD: 'text-emerald-700',
};

/**
 * Format an ITEM_TYPE enum key into a human-readable label.
 */
export const formatItemTypeLabel = (itemType) => {
  const key = normalizeStockTransferItemType(itemType);
  if (key && ITEM_TYPE_LABEL_MAP[key]) return ITEM_TYPE_LABEL_MAP[key];
  if (!itemType) return '—';
  return String(itemType)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

/**
 * Extract unique normalized ITEM_TYPE keys and the primary itemType from a transfer record.
 */
export const extractTransferItemTypes = (transfer, itemsArr = []) => {
  const candidates = [
    transfer?.itemType,
    ...itemsArr.map((it) => it?.itemType),
  ];
  const itemTypes = Array.from(
    new Set(candidates.map((t) => normalizeStockTransferItemType(t)).filter(Boolean))
  );
  return {
    itemTypes,
    primaryItemType: itemTypes[0] || '',
  };
};

/**
 * Client-side itemType filter matcher that preserves rows lacking itemType metadata
 * when the backend already filtered by itemType.
 */
export const matchesItemTypeFilter = (row, itemTypeFilter) => {
  if (!itemTypeFilter || itemTypeFilter === 'ALL') return true;
  if (Array.isArray(row?.itemTypes) && row.itemTypes.length > 0) {
    return row.itemTypes.includes(itemTypeFilter);
  }
  if (row?.primaryItemType) {
    return row.primaryItemType === itemTypeFilter;
  }
  return true;
};

/**
 * Dropdown filter for selecting a stock transfer ITEM_TYPE.
 */
export function ItemTypeDropdown({ value, onChange }) {
  return (
    <div className="relative w-full">
      <Filter
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
      />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Filter by Item Type"
        className="h-10 w-full pl-8 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs font-semibold text-[#101828] appearance-none focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
      >
        {ITEM_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Table cell label displaying the transfer's primary item type (and +N count if mixed) without background or border.
 */
export function ItemTypeCell({ primaryItemType, itemTypes = [] }) {
  const activeType = primaryItemType || itemTypes[0] || '';
  if (!activeType) {
    return <span className="text-xs text-gray-400 font-medium">—</span>;
  }

  const label = formatItemTypeLabel(activeType);
  const textClass = ITEM_TYPE_TEXT_CLASSES[activeType] || 'text-gray-700';
  const extraCount = itemTypes.length > 1 ? itemTypes.length - 1 : 0;
  const fullTitle =
    itemTypes.length > 1
      ? itemTypes.map(formatItemTypeLabel).join(', ')
      : label;

  return (
    <div className="flex items-center gap-1 min-w-0" title={fullTitle}>
      <span className={`text-xs font-semibold truncate max-w-full ${textClass}`}>
        {label}
      </span>
      {extraCount > 0 && (
        <span className="text-[11px] font-semibold text-gray-500 shrink-0">
          +{extraCount}
        </span>
      )}
    </div>
  );
}

/**
 * Extract originating shift metadata from a stock transfer header + line items.
 */
export const extractTransferShiftMeta = (transfer, itemsArr = []) => {
  const headerShiftId = Number(transfer?.originatingMealTypeId || 0) || null;
  const headerShiftName = transfer?.originatingMealTypeName || '';
  const summaryFromHeader = transfer?.originatingShiftsSummary || '';

  const itemShiftNames = [];
  const itemShiftIds = new Set();
  if (headerShiftId) itemShiftIds.add(headerShiftId);

  (Array.isArray(itemsArr) ? itemsArr : []).forEach((it) => {
    const id = Number(it?.originatingMealTypeId ?? it?.sourceMealTypeId ?? 0);
    if (id > 0) itemShiftIds.add(id);
    const name = it?.originatingMealTypeName || it?.sourceMealTypeName || '';
    if (name && !itemShiftNames.includes(name)) {
      itemShiftNames.push(name);
    }
  });

  const originatingShiftsSummary =
    summaryFromHeader ||
    headerShiftName ||
    itemShiftNames.join(', ');

  return {
    originatingMealTypeId: headerShiftId,
    originatingMealTypeName: headerShiftName,
    originatingShiftsSummary,
    sourceShiftClosingId: transfer?.sourceShiftClosingId || null,
    itemOriginatingMealTypeIds: Array.from(itemShiftIds),
  };
};

export const matchesReferenceTypeFilter = (row, referenceTypeFilter) => {
  if (!referenceTypeFilter || referenceTypeFilter === 'ALL') return true;
  if (!row?.referenceType) return true;
  return normalizeStockTransferReferenceType(row.referenceType) === referenceTypeFilter;
};

export const matchesOriginatingMealTypeFilter = (row, mealTypeFilter) => {
  if (!mealTypeFilter || mealTypeFilter === 'ALL') return true;
  const targetId = Number(mealTypeFilter);
  if (!targetId) return true;
  if (
    Array.isArray(row?.itemOriginatingMealTypeIds) &&
    row.itemOriginatingMealTypeIds.length > 0
  ) {
    return row.itemOriginatingMealTypeIds.includes(targetId);
  }
  return true;
};

/**
 * Dropdown filter for stock transfer referenceType (ALL | GENERAL | PRODUCTION_PLAN | LEFTOVER_TRANSFER).
 */
export function ReferenceTypeDropdown({ value, onChange }) {
  return (
    <div className="relative w-full">
      <Filter
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
      />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Filter by Reference Type"
        className="h-10 w-full pl-8 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs font-semibold text-[#101828] appearance-none focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
      >
        {REFERENCE_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Dropdown filter for originatingMealTypeId.
 */
export function OriginatingMealTypeDropdown({ value, onChange, mealTypes = [] }) {
  return (
    <div className="relative w-full">
      <Filter
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none"
      />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Filter by Originating Shift"
        className="h-10 w-full pl-8 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs font-semibold text-[#101828] appearance-none focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
      >
        <option value="ALL">All Shifts</option>
        {mealTypes.map((mt) => (
          <option key={mt.id} value={String(mt.id)}>
            {mt.name || mt.mealTypeName || `Shift #${mt.id}`}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Table cell displaying Originating Shift chip and optional "Leftover" pill.
 */
export function OriginatingShiftCell({
  originatingShiftsSummary,
  originatingMealTypeName,
  referenceType,
}) {
  const shiftLabel = originatingShiftsSummary || originatingMealTypeName || '';
  const isLeftover =
    normalizeStockTransferReferenceType(referenceType) === 'LEFTOVER_TRANSFER';

  if (!shiftLabel && !isLeftover) {
    return <span className="text-xs text-gray-400">—</span>;
  }

  return (
    <div className="flex items-center gap-1 flex-wrap min-w-0">
      {isLeftover && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
          Leftover
        </span>
      )}
      {shiftLabel ? (
        <span
          title={shiftLabel}
          className="text-xs font-semibold text-[#084E92] truncate max-w-full"
        >
          {shiftLabel}
        </span>
      ) : (
        <span className="text-xs text-gray-400">—</span>
      )}
    </div>
  );
}
