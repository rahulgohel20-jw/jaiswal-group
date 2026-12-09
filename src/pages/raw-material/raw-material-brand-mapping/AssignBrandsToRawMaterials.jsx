import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { AccessDenied } from '@/components/common/AccessDenied';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import SearchableSelect from '@/utils/SearchableSelect';
import { usePagePermissions } from '@/utils/permissions';
import { getUserIdFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';
import {
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
  getAllRawMaterialUnits,
  getRawMaterialByCategory,
  getRawMaterialCategoryBrandsByCategoryId,
} from '@/services/apiServices';
import BrandMultiSelect from './BrandMultiSelect';
import RawMaterialSelectionTable from './RawMaterialSelectionTable';
import ManageBrandsDrawer from './ManageBrandsDrawer';
import {
  assignRawMaterialBrands,
  getRawMaterialBrandMappings,
} from './rawMaterialBrandMappingService';
import {
  buildAssignPayload,
  extractCategoryBrandsList,
  extractCategoryList,
  extractMappingArray,
  extractRawMaterialList,
  normalizeRawMaterialRow,
} from './rawMaterialBrandMappingModel';

const AssignBrandsToRawMaterials = () => {
  const { canView, canAdd, canEdit } = usePagePermissions([
    'Assign Brands to Raw Materials',
    'Category Brand Mapping',
    'Raw Material Items',
  ]);

  // Categories
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [categoriesError, setCategoriesError] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  // Brands (for selected category)
  const [brands, setBrands] = useState([]);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [brandsError, setBrandsError] = useState(null);
  const [selectedBrands, setSelectedBrands] = useState([]);

  // Raw Materials (for selected category)
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [materialsError, setMaterialsError] = useState(null);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');

  // Allocation confirmation & request state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [allocating, setAllocating] = useState(false);

  // Manage Brands drawer
  const [manageMaterial, setManageMaterial] = useState(null);

  const unitMapRef = useRef(new Map());
  const categoryLoadSeqRef = useRef(0);

  // Load Categories (+ Units dictionary for unit names when preferred endpoint returns unitId)
  const loadCategories = useCallback(async () => {
    setLoadingCategories(true);
    setCategoriesError(null);
    try {
      const [catRes, unitRes] = await Promise.all([
        getAllRawMaterialCategory(0),
        getAllRawMaterialUnits().catch(() => null),
      ]);

      const unitList =
        unitRes?.data?.data?.['Unit Details'] ?? unitRes?.data?.data ?? [];
      if (Array.isArray(unitList)) {
        const map = new Map();
        unitList.forEach((u) => {
          const uId = Number(u?.id ?? 0);
          if (uId > 0) {
            map.set(uId, u.symbolEnglish || u.nameEnglish || '');
          }
        });
        unitMapRef.current = map;
      }

      const list = extractCategoryList(catRes);
      setCategories(list);
    } catch (err) {
      console.error('Failed to load raw material categories:', err);
      setCategoriesError(getApiErrorMessage(err, 'Failed to load categories.'));
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // Load Category Brands & Raw Materials when selectedCategoryId changes
  const loadCategoryData = useCallback(async (categoryId) => {
    if (!categoryId) {
      setBrands([]);
      setRawMaterials([]);
      setBrandsError(null);
      setMaterialsError(null);
      return;
    }

    const seq = ++categoryLoadSeqRef.current;
    setLoadingBrands(true);
    setLoadingMaterials(true);
    setBrandsError(null);
    setMaterialsError(null);

    try {
      // Brands by Category (API 2)
      const brandsPromise = getRawMaterialCategoryBrandsByCategoryId(categoryId)
        .then((res) => ({ ok: true, data: extractCategoryBrandsList(res) }))
        .catch((err) => ({ ok: false, error: err }));

      // Raw Materials by Category (API 3 Preferred, fallback API 3 Fallback)
      const materialsPromise = (async () => {
        let preferredRows = [];
        try {
          const prefRes = await getRawMaterialByCategory({
            cat_id_list: categoryId,
            page: 0,
            size: 1000,
          });
          preferredRows = extractRawMaterialList(prefRes);
        } catch {
          preferredRows = [];
        }

        // Enrich or fallback using getall so Unit names and brandMappings are accurate
        let fullRows = [];
        try {
          const allRes = await getAllRawMaterialItems(categoryId, 0, '', '', 1, 1000);
          fullRows = extractRawMaterialList(allRes).filter((item) => {
            const cId = Number(
              item?.rawMaterialCatId ??
                item?.rawMaterialCat?.id ??
                item?.rawMaterialCategory?.id ??
                0
            );
            return cId === 0 || cId === Number(categoryId);
          });
        } catch {
          fullRows = [];
        }

        let mappingRows = [];
        try {
          const mapRes = await getRawMaterialBrandMappings({ categoryId });
          mappingRows = extractMappingArray(mapRes);
        } catch {
          mappingRows = [];
        }

        const fullItemMap = new Map(fullRows.map((r) => [Number(r.id), r]));
        const mappingsByRmId = new Map();
        mappingRows.forEach((m) => {
          const rmId = Number(m?.rawMaterialId ?? 0);
          if (!rmId) return;
          if (!mappingsByRmId.has(rmId)) mappingsByRmId.set(rmId, []);
          mappingsByRmId.get(rmId).push(m);
        });

        const baseRows = preferredRows.length > 0 ? preferredRows : fullRows;
        return baseRows.map((item) =>
          normalizeRawMaterialRow(item, {
            unitNameById: unitMapRef.current,
            fullItemMap,
            mappingsByRmId,
          })
        );
      })();

      const [brandsResult, materialsList] = await Promise.all([
        brandsPromise,
        materialsPromise,
      ]);

      if (seq !== categoryLoadSeqRef.current) return;

      if (brandsResult.ok) {
        setBrands(brandsResult.data);
      } else {
        setBrands([]);
        setBrandsError(
          getApiErrorMessage(brandsResult.error, 'Failed to load brands for category.')
        );
      }

      setRawMaterials(materialsList);
    } catch (err) {
      if (seq !== categoryLoadSeqRef.current) return;
      console.error('Failed to load category data:', err);
      setRawMaterials([]);
      setMaterialsError(
        getApiErrorMessage(err, 'Failed to load raw materials for this category.')
      );
    } finally {
      if (seq === categoryLoadSeqRef.current) {
        setLoadingBrands(false);
        setLoadingMaterials(false);
      }
    }
  }, []);

  const handleCategoryChange = (e) => {
    const nextCatId = String(e?.target?.value ?? '');
    setSelectedCategoryId(nextCatId);
    setSelectedBrands([]);
    setSelectedMaterialIds([]);
    setSearchTerm('');
    loadCategoryData(nextCatId);
  };

  const canAllocate =
    !allocating &&
    Boolean(selectedCategoryId) &&
    selectedBrands.length > 0 &&
    selectedMaterialIds.length > 0;

  const handleConfirmAllocate = async () => {
    if (!canAllocate) return;
    setAllocating(true);

    const payload = buildAssignPayload({
      rawMaterialIds: selectedMaterialIds,
      brandIds: selectedBrands.map((b) => b.id),
      userId: getUserIdFromToken(),
    });

    try {
      const res = await assignRawMaterialBrands(payload);
      const body = res?.data || {};
      const msg = body.msg || body.message || '';

      if (body.success === false) {
        if (/already\s*mapped|already\s*exists/i.test(msg)) {
          notify.info(msg);
          setSelectedMaterialIds([]);
          setConfirmOpen(false);
          await loadCategoryData(selectedCategoryId);
          return;
        }
        notify.error(msg || 'Failed to assign brands to raw materials.');
        return;
      }

      if (/already/i.test(msg)) {
        notify.info(msg);
      } else {
        notify.success(
          msg ||
            `Assigned ${selectedBrands.length} brand(s) to ${selectedMaterialIds.length} raw material(s).`
        );
      }

      setSelectedMaterialIds([]);
      setConfirmOpen(false);
      await loadCategoryData(selectedCategoryId);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to assign brands to raw materials.');
      if (/already\s*mapped|already\s*exists|duplicate/i.test(msg)) {
        notify.info(msg);
        setSelectedMaterialIds([]);
        setConfirmOpen(false);
        await loadCategoryData(selectedCategoryId);
      } else {
        console.error('Assign brands failed:', err);
        notify.error(msg);
      }
    } finally {
      setAllocating(false);
    }
  };

  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: c.value,
        label: c.name,
      })),
    [categories]
  );

  const selectedCategoryName = useMemo(
    () => categories.find((c) => c.value === selectedCategoryId)?.name || '',
    [categories, selectedCategoryId]
  );

  if (!canView) {
    return <AccessDenied pageTitle="Assign Brands to Raw Materials" />;
  }

  const showAllocateControls = canAdd || canEdit;

  return (
    <Container>
      <div className="pt-2 pb-8 mx-auto space-y-5">
        <PageHeader
          title="Assign Brands to Raw Materials"
          description="Select a category, pick one or more brands, check raw materials, and allocate brands in single or bulk."
        />

        <PageErrorAlert
          error={categoriesError}
          onRetry={loadCategories}
          className="mb-2"
        />
        <PageErrorAlert
          error={brandsError || materialsError}
          onRetry={() => loadCategoryData(selectedCategoryId)}
          className="mb-2"
        />

        {/* Top Filter & Allocation Bar */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-end gap-3.5">
            <div className="w-full lg:w-72">
              <label
                htmlFor="category-select"
                className="text-xs font-semibold text-[#1B1B1F] mb-1 block"
              >
                Category <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="categoryId"
                value={selectedCategoryId}
                onChange={handleCategoryChange}
                options={categoryOptions}
                placeholder={loadingCategories ? 'Loading categories...' : 'Select Category...'}
                loading={loadingCategories}
              />
            </div>

            <div className="flex-1 min-w-0">
              <BrandMultiSelect
                label="Brands"
                required
                options={brands}
                selected={selectedBrands}
                onChange={setSelectedBrands}
                loading={loadingBrands}
                disabled={!selectedCategoryId}
              />
            </div>

            {showAllocateControls && (
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={!canAllocate}
                  className="h-10.5 px-5 bg-[#084E92] hover:bg-[#073e77] text-white rounded-xl inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed w-full lg:w-auto"
                >
                  {allocating ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Link2 size={15} />
                  )}
                  <span>{allocating ? 'Allocating...' : 'Allocate'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Raw Material Selection Table */}
        <RawMaterialSelectionTable
          categorySelected={Boolean(selectedCategoryId)}
          rawMaterials={rawMaterials}
          loading={loadingMaterials}
          selectedIds={selectedMaterialIds}
          onSelectionChange={setSelectedMaterialIds}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onManageBrands={(row) => setManageMaterial(row)}
        />
      </div>

      {/* Allocation Confirmation Dialog */}
      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !allocating) setConfirmOpen(false);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl p-6 bg-white">
          <DialogTitle className="text-base font-bold text-gray-900">
            Confirm Brand Allocation
          </DialogTitle>
          <DialogDescription className="text-sm text-gray-600 mt-1">
            Assign <strong>{selectedBrands.length}</strong> brand(s) to{' '}
            <strong>{selectedMaterialIds.length}</strong> raw material(s)
            {selectedCategoryName ? ` in "${selectedCategoryName}"` : ''}?
          </DialogDescription>

          <div className="mt-3 space-y-2 text-xs">
            <div>
              <span className="font-semibold text-gray-500 block mb-1">
                Selected Brands:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedBrands.map((b) => (
                  <span
                    key={b.id}
                    className="px-2 py-0.5 rounded-md bg-[#EFF4FF] text-[#084E92] font-medium"
                  >
                    {b.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={allocating}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmAllocate}
              disabled={allocating}
              className="bg-[#084E92] hover:bg-[#073e77] text-white cursor-pointer"
            >
              {allocating ? (
                <>
                  <Loader2 size={14} className="animate-spin mr-1.5" />
                  Allocating...
                </>
              ) : (
                'Confirm Allocate'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage Mapped Brands Drawer */}
      <ManageBrandsDrawer
        isOpen={Boolean(manageMaterial)}
        rawMaterial={manageMaterial}
        onClose={() => setManageMaterial(null)}
        onChanged={() => loadCategoryData(selectedCategoryId)}
      />
    </Container>
  );
};

export default AssignBrandsToRawMaterials;

