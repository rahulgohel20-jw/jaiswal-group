import React, { useMemo } from 'react';
import SearchableSelect from '@/utils/searchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';

/**
 * Single-select Company dropdown for Create / Update forms when the user
 * logged in without selecting a single company (multi-company mode).
 * Selecting a company filters the Unit/Outlet dropdown to that company's units.
 */
export const CompanyFormSelect = ({
  value = '',
  onChange,
  disabled = false,
  required = false,
  label = 'Company',
  placeholder = 'Select company...',
  className = '',
  labelClassName = 'block text-xs font-semibold text-gray-700 mb-1',
}) => {
  const { isMultiCompanyMode, isOutletUser, companies } = useOrgScope();

  const options = useMemo(
    () =>
      (companies || []).map((c) => ({
        value: String(c.id),
        label: c.name || c.companyNameEnglish || `Company #${c.id}`,
      })),
    [companies]
  );

  if (isOutletUser || !isMultiCompanyMode || options.length <= 1) {
    return null;
  }

  return (
    <div className={className}>
      {label && (
        <label className={labelClassName}>
          {label} {required && <span className="text-red-500">*</span>}
        </label>
      )}
      <SearchableSelect
        name="formCompanyId"
        value={value ? String(value) : ''}
        onChange={(e) => onChange?.(e.target.value ? Number(e.target.value) : null)}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
      />
    </div>
  );
};

export default CompanyFormSelect;
