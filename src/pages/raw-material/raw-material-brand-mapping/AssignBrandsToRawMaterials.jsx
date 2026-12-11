import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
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
import AssignBrandsModal from './AssignBrandsModal';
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

  // Raw Materials (for selected category)
  const [rawMaterials, setRawMaterials] = useState([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [materialsError, setMaterialsError] = useState(null);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');

  // Assign Brands modal & request state
  const [assignOpen, setAssignOpen] = useState(false);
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
    setSelectedMaterialIds([]);
    setSearchTerm('');
    loadCategoryData(nextCatId);
  };

  const canOpenAssign =
    !allocating && Boolean(selectedCategoryId) && selectedMaterialIds.length > 0;

  const handleAssignSubmit = async ({ brands: selectedBrands, defaultBrandId }) => {
    if (allocating || !selectedCategoryId) return;
    if (selectedBrands.length === 0 || selectedMaterialIds.length === 0) return;
    setAllocating(true);

    const payload = buildAssignPayload({
      rawMaterialIds: selectedMaterialIds,
      brandIds: selectedBrands.map((b) => b.id),
      defaultBrandId: defaultBrandId || null,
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
          setAssignOpen(false);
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
      setAssignOpen(false);
      await loadCategoryData(selectedCategoryId);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to assign brands to raw materials.');
      if (/already\s*mapped|already\s*exists|duplicate/i.test(msg)) {
        notify.info(msg);
        setSelectedMaterialIds([]);
        setAssignOpen(false);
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

  const selectedMaterials = useMemo(() => {
    const idSet = new Set(selectedMaterialIds.map(Number));
    return rawMaterials.filter((rm) => idSet.has(Number(rm.id)));
  }, [rawMaterials, selectedMaterialIds]);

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
          description="Pick a category, select raw materials, then assign brands in single or bulk."
          actions={
            showAllocateControls ? (
              <div className="flex items-center gap-2.5">
                {!canOpenAssign && (
                  <span className="hidden md:inline text-xs text-gray-500">
                    {selectedCategoryId
                      ? 'Select raw materials to assign brands'
                      : 'Select a category to begin'}
                  </span>
                )}
                <span
                  title={
                    canOpenAssign
                      ? `Assign brands to ${selectedMaterialIds.length} selected raw material(s)`
                      : 'Select raw materials to assign brands'
                  }
                >
                  <HeaderActionButton
                    icon={Link2}
                    onClick={() => setAssignOpen(true)}
                    disabled={!canOpenAssign}
                  >
                    {selectedMaterialIds.length > 0
                      ? `Assign Brands (${selectedMaterialIds.length})`
                      : 'Assign Brands'}
                  </HeaderActionButton>
                </span>
              </div>
            ) : null
          }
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

        {/* Listing Filter */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
          <div className="w-full sm:w-80">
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

      {/* Assign Brands Modal */}
      <AssignBrandsModal
        open={assignOpen}
        onOpenChange={(open) => {
          if (!open && !allocating) setAssignOpen(false);
        }}
        categoryName={selectedCategoryName}
        selectedMaterials={selectedMaterials}
        brands={brands}
        loadingBrands={loadingBrands}
        brandsError={brandsError}
        saving={allocating}
        onSubmit={handleAssignSubmit}
      />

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

