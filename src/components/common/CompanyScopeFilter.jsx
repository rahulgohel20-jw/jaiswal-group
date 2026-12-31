import React, { useMemo } from 'react';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import { useOrgScope } from '@/hooks/useOrgScope';

/**
 * Multi-select Company filter rendered on listing screens when the user
 * logged in without selecting a single company (multi-company mode).
 * Selecting companies dynamically filters the outlets/units shown in UnitDropdown.
 */
export const CompanyScopeFilter = ({ className = 'min-w-[230px]' }) => {
  const {
    isMultiCompanyMode,
    isOutletUser,
    companies,
    selectedCompanyIds,
    setSelectedCompanyIds,
  } = useOrgScope();

  const options = useMemo(
    () =>
      (companies || []).map((c) => ({
        id: String(c.id),
        name: c.name || c.companyNameEnglish || `Company #${c.id}`,
      })),
    [companies]
  );

  if (isOutletUser || !isMultiCompanyMode || options.length <= 1) {
    return null;
  }

  return (
    <div className={className}>
      <MultiSelectFilter
        options={options}
        selected={(selectedCompanyIds || []).map(String)}
        onChange={(next) => setSelectedCompanyIds(next.map(Number))}
        placeholder="All Companies"
        allLabel="All Companies"
        allSelectedLabel="All Companies"
        emptyText="No companies available."
      />
    </div>
  );
};

export default CompanyScopeFilter;
