import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import BrandDropdown, { toBrandIdPayload } from '@/components/common/BrandDropdown';

/**
 * Editor for a raw-material row's `brandSplits[]`: rows of { brandId, <qtyKey> }.
 *
 * Value contract per split row:
 *   - brandId: number > 0, or null for "Without Brand" (same contract as BrandDropdown)
 *   - <qtyKey>: quantity (string while editing is fine; normalize on save)
 *
 * The sum of split quantities must equal the row quantity; use
 * `validateBrandSplits` before saving and `toBrandSplitsPayload` to build the request.
 */

const round = (n) => Math.round(Number(n || 0) * 1e6) / 1e6;

/** Sum of split quantities. */
export const sumBrandSplits = (splits = [], qtyKey = 'qty') =>
  round((splits || []).reduce((acc, s) => acc + (Number(s?.[qtyKey]) || 0), 0));

/**
 * Returns an error message when splits are invalid, otherwise null.
 * Rules: at least one row, every qty > 0, no duplicate brand, sum equals totalQty.
 */
export const validateBrandSplits = (splits = [], totalQty, qtyKey = 'qty') => {
  const list = splits || [];
  if (list.length === 0) return 'Add at least one brand split';
  const seen = new Set();
  for (const s of list) {
    if (!(Number(s?.[qtyKey]) > 0)) return 'Each brand split needs a quantity greater than 0';
    const key = String(toBrandIdPayload(s?.brandId));
    if (seen.has(key)) return 'The same brand is used in more than one split';
    seen.add(key);
  }
  const total = round(totalQty);
  const sum = sumBrandSplits(list, qtyKey);
  if (Math.abs(sum - total) > 1e-6) return `Brand split total (${sum}) must equal quantity (${total})`;
  return null;
};

/** Normalizes splits for the API: [{ brandId: number|null, [qtyKey]: number }], dropping empty rows. */
export const toBrandSplitsPayload = (splits = [], qtyKey = 'qty') =>
  (splits || [])
    .filter((s) => Number(s?.[qtyKey]) > 0)
    .map((s) => ({ ...s, brandId: toBrandIdPayload(s?.brandId), [qtyKey]: Number(s[qtyKey]) }));

const BrandSplitEditor = ({
  rawMaterialId,
  outletId,
  subOutletId,
  brandMappings,
  splits = [],
  onChange,
  totalQty,
  qtyKey = 'qty',
  unitSymbol = '',
  disabled = false,
  className = '',
}) => {
  const list = splits || [];
  const sum = sumBrandSplits(list, qtyKey);
  const total = round(totalQty);
  const mismatch = list.length > 0 && Math.abs(sum - total) > 1e-6;

  const updateRow = (idx, patch) =>
    onChange?.(list.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  const removeRow = (idx) => onChange?.(list.filter((_, i) => i !== idx));
  const addRow = () => {
    const remaining = round(total - sum);
    onChange?.([...list, { brandId: undefined, [qtyKey]: remaining > 0 ? String(remaining) : '' }]);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {list.map((s, idx) => (
        <div key={idx} className="flex items-center gap-1.5">
          <div className="flex-1 min-w-35">
            <BrandDropdown
              rawMaterialId={rawMaterialId}
              outletId={outletId}
              subOutletId={subOutletId}
              brandMappings={brandMappings}
              value={s.brandId}
              savedBrandName={s.brandName || ''}
              autoSelectDefault={idx === 0}
              onChange={(brandId, brand) =>
                updateRow(idx, { brandId, brandName: brand?.name || '' })
              }
              disabled={disabled}
            />
          </div>
          <input
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            value={s?.[qtyKey] ?? ''}
            onWheel={(e) => e.currentTarget.blur()}
            onChange={(e) => updateRow(idx, { [qtyKey]: e.target.value })}
            className="w-20 h-9 px-2 text-xs border border-[#C3C6D1] rounded-lg disabled:bg-gray-100"
            placeholder="Qty"
          />
          {!disabled && (
            <button
              type="button"
              onClick={() => removeRow(idx)}
              className="p-1.5 text-red-500 hover:bg-red-50 rounded"
              title="Remove split"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        {!disabled ? (
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00376C] hover:underline"
          >
            <Plus size={12} /> Add brand split
          </button>
        ) : (
          <span />
        )}
        <span className={`text-[11px] ${mismatch ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
          {sum} / {total} {unitSymbol}
        </span>
      </div>
    </div>
  );
};

export default BrandSplitEditor;
