import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Info, Plus } from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { getApiErrorMessage, notify } from '@/utils/toast';
import { getUnits, getSubUnits } from '@/utils/orgHierarchyCache';
import {
  deleteBrandMappingById,
  getAllActiveRawMaterialBrand,
  getAllOutletsWithSubOutlets,
  getAllSubOutletsByOrganization,
  getBrandMappingByOutlet,
  getBrandMappingBySubOutlet,
} from '@/services/apiServices';
import BrandRestrictionForm from './BrandRestrictionForm';
import BrandRestrictionTable from './BrandRestrictionTable';
import BrandRestrictionModal from './BrandRestrictionModal';
import { deleteBrandRestrictionsByScope } from './brandRestrictionService';
import {
  ALL_SUB_OUTLETS_VALUE,
  extractBrands,
  extractOutlets,
  extractRestrictions,
  extractSubOutlets,
} from './brandRestrictionModel';

const BrandRestriction = () => {
  const [outlets, setOutlets] = useState([]);
  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [outletsError, setOutletsError] = useState(null);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  // true when units came from session storage (sub units then also come from it)
  const [unitsFromCache, setUnitsFromCache] = useState(false);

  const [subOutlets, setSubOutlets] = useState([]);
  const [loadingSubOutlets, setLoadingSubOutlets] = useState(false);
  const [selectedSubOutletId, setSelectedSubOutletId] = useState(ALL_SUB_OUTLETS_VALUE);

  const [brands, setBrands] = useState([]);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [brandsError, setBrandsError] = useState(null);

  const [restrictions, setRestrictions] = useState([]);
  const [loadingRestrictions, setLoadingRestrictions] = useState(false);
  const [restrictionsError, setRestrictionsError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Add / Edit modal: null = closed, otherwise { mode, outletId, subOutletId, brandIds }
  const [modalState, setModalState] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingRow, setDeletingRow] = useState(false);
  const [confirmRemoveAllOpen, setConfirmRemoveAllOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const restrictionSeqRef = useRef(0);

  const loadInitialLookups = useCallback(async () => {
    setLoadingBrands(true);
    setOutletsError(null);
    setBrandsError(null);

    // Units: session storage first
    const cachedUnits = getUnits();
    const needUnitsApi = cachedUnits.length === 0;

    if (!needUnitsApi) {
      setOutlets(cachedUnits);
      setUnitsFromCache(true);
      setLoadingOutlets(false);
    } else {
      setLoadingOutlets(true);
      setUnitsFromCache(false);
    }

    const [outletRes, brandRes] = await Promise.allSettled([
      needUnitsApi ? getAllOutletsWithSubOutlets() : Promise.resolve(null),
      getAllActiveRawMaterialBrand(),
    ]);

    if (needUnitsApi) {
      if (outletRes.status === 'fulfilled') {
        setOutlets(extractOutlets(outletRes.value));
      } else {
        setOutlets([]);
        setOutletsError(getApiErrorMessage(outletRes.reason, 'Failed to load units.'));
      }
      setLoadingOutlets(false);
    }

    if (brandRes.status === 'fulfilled') {
      setBrands(extractBrands(brandRes.value));
    } else {
      setBrands([]);
      setBrandsError(getApiErrorMessage(brandRes.reason, 'Failed to load active brands.'));
    }
    setLoadingBrands(false);
  }, []);

  useEffect(() => {
    loadInitialLookups();
  }, [loadInitialLookups]);

  const loadSubOutletsForOutlet = useCallback(
    async (outletId) => {
      if (!outletId) {
        setSubOutlets([]);
        return;
      }

      // Session storage (synchronous)
      if (unitsFromCache) {
        setSubOutlets(getSubUnits(outletId));
        return;
      }

      // API fallback
      setLoadingSubOutlets(true);
      try {
        const res = await getAllSubOutletsByOrganization(Number(outletId));
        setSubOutlets(extractSubOutlets(res));
      } catch (err) {
        console.error('Failed to load sub-outlets:', err);
        setSubOutlets([]);
      } finally {
        setLoadingSubOutlets(false);
      }
    },
    [unitsFromCache]
  );

  // Restrictions that apply to a scope. A sub unit is also covered by outlet-wide
  // restrictions (subOutletId = null), so those are included for a specific sub unit.
  const fetchScopeRestrictions = useCallback(async (outletId, subOutletId) => {
    const isSpecificSubOutlet = subOutletId && subOutletId !== ALL_SUB_OUTLETS_VALUE;
    if (!isSpecificSubOutlet) {
      return extractRestrictions(await getBrandMappingByOutlet(Number(outletId)));
    }
    const [subRes, outletRes] = await Promise.all([
      getBrandMappingBySubOutlet(Number(outletId), Number(subOutletId)),
      getBrandMappingByOutlet(Number(outletId)).catch(() => null),
    ]);
    const subRows = extractRestrictions(subRes);
    const outletWideRows = extractRestrictions(outletRes).filter((r) => r.subOutletId === null);
    const seen = new Set();
    return [...subRows, ...outletWideRows].filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
  }, []);

  const loadRestrictions = useCallback(async (outletId, subOutletId) => {
    if (!outletId) {
      setRestrictions([]);
      setRestrictionsError(null);
      return;
    }

    const seq = ++restrictionSeqRef.current;
    setLoadingRestrictions(true);
    setRestrictionsError(null);

    try {
      const rows = await fetchScopeRestrictions(outletId, subOutletId);

      if (seq !== restrictionSeqRef.current) return;
      setRestrictions(rows);
    } catch (err) {
      if (seq !== restrictionSeqRef.current) return;
      console.error('Failed to load brand restrictions:', err);
      setRestrictions([]);
      setRestrictionsError(
        getApiErrorMessage(err, 'Failed to load restrictions for selected unit.')
      );
    } finally {
      if (seq === restrictionSeqRef.current) {
        setLoadingRestrictions(false);
      }
    }
  }, [fetchScopeRestrictions]);

  const handleOutletChange = (nextOutletId) => {
    setSelectedOutletId(nextOutletId);
    setSelectedSubOutletId(ALL_SUB_OUTLETS_VALUE);
    setRestrictions([]);
    setSearchTerm('');

    if (nextOutletId) {
      loadSubOutletsForOutlet(nextOutletId);
      loadRestrictions(nextOutletId, ALL_SUB_OUTLETS_VALUE);
    } else {
      setSubOutlets([]);
    }
  };

  const handleSubOutletChange = (nextSubOutletId) => {
    setSelectedSubOutletId(nextSubOutletId);
    if (selectedOutletId) {
      loadRestrictions(selectedOutletId, nextSubOutletId);
    }
  };

  const selectedOutletName = useMemo(
    () => outlets.find((o) => String(o.id) === String(selectedOutletId))?.name || '',
    [outlets, selectedOutletId]
  );

  const selectedSubOutletName = useMemo(() => {
    if (!selectedSubOutletId || selectedSubOutletId === ALL_SUB_OUTLETS_VALUE) {
      return 'All Sub Units';
    }
    return (
      subOutlets.find((s) => String(s.id) === String(selectedSubOutletId))?.name ||
      `Sub Unit #${selectedSubOutletId}`
    );
  }, [subOutlets, selectedSubOutletId]);

  // Sub units for any unit (used by the modal).
  const getSubOutletsFor = useCallback(
    async (outletId) => {
      if (!outletId) return [];
      if (unitsFromCache) return getSubUnits(outletId) || [];
      const res = await getAllSubOutletsByOrganization(Number(outletId));
      return extractSubOutlets(res);
    },
    [unitsFromCache]
  );

  const openAddModal = () => {
    setModalState({
      mode: 'add',
      outletId: selectedOutletId || '',
      subOutletId: selectedOutletId ? selectedSubOutletId : ALL_SUB_OUTLETS_VALUE,
      brandIds: [],
    });
  };

  // Edit = the row's exact scope (unit + sub unit), with all brands restricted for it pre-selected.
  const openEditModal = (row) => {
    const scopeSubId = row.subOutletId ? String(row.subOutletId) : ALL_SUB_OUTLETS_VALUE;
    const brandIds = restrictions
      .filter((r) => r.outletId === row.outletId && r.subOutletId === row.subOutletId)
      .map((r) => r.brandId);
    setModalState({
      mode: 'edit',
      outletId: String(row.outletId),
      subOutletId: scopeSubId,
      brandIds,
    });
  };

  const handleModalSaved = async ({ outletId, subOutletId }) => {
    setModalState(null);
    // Show the scope that was just saved.
    if (String(outletId) !== String(selectedOutletId)) {
      setSelectedOutletId(String(outletId));
      setSelectedSubOutletId(subOutletId || ALL_SUB_OUTLETS_VALUE);
      loadSubOutletsForOutlet(String(outletId));
      await loadRestrictions(String(outletId), subOutletId);
      return;
    }
    await loadRestrictions(selectedOutletId, selectedSubOutletId);
  };

  const handleConfirmDeleteRow = async () => {
    if (!deleteTarget?.id) return;
    setDeletingRow(true);
    try {
      const res = await deleteBrandMappingById(deleteTarget.id);
      if (res?.data?.success === false) {
        notify.error(res?.data?.msg || res?.data?.message || 'Failed to remove restriction.');
        return;
      }
      notify.success(`Removed "${deleteTarget.brandName}" restriction.`);
      setDeleteTarget(null);
      await loadRestrictions(selectedOutletId, selectedSubOutletId);
    } catch (err) {
      console.error('Delete restriction failed:', err);
      notify.error(err, 'Failed to remove restriction.');
    } finally {
      setDeletingRow(false);
    }
  };

  const handleConfirmRemoveAll = async () => {
    if (!selectedOutletId) return;
    setDeletingAll(true);
    const subId =
      selectedSubOutletId && selectedSubOutletId !== ALL_SUB_OUTLETS_VALUE
        ? Number(selectedSubOutletId)
        : null;

    try {
      const res = await deleteBrandRestrictionsByScope(selectedOutletId, subId);
      if (res?.data?.success === false) {
        notify.error(res?.data?.msg || res?.data?.message || 'Failed to remove restrictions.');
        return;
      }
      notify.success(
        `Removed all restrictions for ${selectedOutletName || 'unit'} / ${selectedSubOutletName}.`
      );
      setConfirmRemoveAllOpen(false);
      await loadRestrictions(selectedOutletId, selectedSubOutletId);
    } catch (err) {
      console.error('Remove all restrictions failed:', err);
      notify.error(err, 'Failed to remove restrictions.');
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <Container>
      <div className="pt-2 pb-8 mx-auto space-y-5">
        <PageHeader
          title="Brand Restriction"
          description="Restrict specific raw material brands per unit or sub unit."
          actions={
            <HeaderActionButton onClick={openAddModal} icon={Plus} label="Add Restriction" />
          }
        />

        <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100 flex items-center gap-2.5 text-xs text-[#084E92]">
          <Info size={16} className="shrink-0" />
          <span>
            Brands restricted for a unit will be hidden from brand dropdowns. If no sub unit is
            selected, the restriction applies to all its sub units.
          </span>
        </div>

        <PageErrorAlert
          error={outletsError || brandsError}
          onRetry={loadInitialLookups}
          className="mb-2"
        />
        <PageErrorAlert
          error={restrictionsError}
          onRetry={() => loadRestrictions(selectedOutletId, selectedSubOutletId)}
          className="mb-2"
        />

        <BrandRestrictionForm
          outlets={outlets}
          loadingOutlets={loadingOutlets}
          selectedOutletId={selectedOutletId}
          onOutletChange={handleOutletChange}
          subOutlets={subOutlets}
          loadingSubOutlets={loadingSubOutlets}
          selectedSubOutletId={selectedSubOutletId}
          onSubOutletChange={handleSubOutletChange}
        />

        <BrandRestrictionTable
          outletSelected={Boolean(selectedOutletId)}
          restrictions={restrictions}
          loading={loadingRestrictions}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onDeleteRow={(row) => setDeleteTarget(row)}
          onEditRow={openEditModal}
          onAdd={openAddModal}
          onRemoveAll={() => setConfirmRemoveAllOpen(true)}
          deletingAll={deletingAll}
        />
      </div>

      {/* Add / Edit restriction */}
      <BrandRestrictionModal
        isOpen={Boolean(modalState)}
        mode={modalState?.mode}
        initialOutletId={modalState?.outletId}
        initialSubOutletId={modalState?.subOutletId}
        initialBrandIds={modalState?.brandIds}
        outlets={outlets}
        loadingOutlets={loadingOutlets}
        brands={brands}
        loadingBrands={loadingBrands}
        getSubOutlets={getSubOutletsFor}
        fetchScopeRestrictions={fetchScopeRestrictions}
        onClose={() => setModalState(null)}
        onSaved={handleModalSaved}
      />

      {/* Per-row delete confirmation */}
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deletingRow && setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteRow}
        title="Remove Brand Restriction"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.brandName} for ${deleteTarget.outletName}`
            : ''
        }
        saving={deletingRow}
      />

      {/* Remove all restrictions confirmation */}
      <DeleteConfirmModal
        isOpen={confirmRemoveAllOpen}
        onClose={() => !deletingAll && setConfirmRemoveAllOpen(false)}
        onConfirm={handleConfirmRemoveAll}
        title="Remove All Restrictions"
        description={`Remove all restrictions for ${selectedOutletName || 'this unit'} / ${selectedSubOutletName}?`}
        saving={deletingAll}
      />
    </Container>
  );
};

export default BrandRestriction;