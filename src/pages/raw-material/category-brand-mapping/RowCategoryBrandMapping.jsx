import React, { useEffect, useMemo, useState } from 'react';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Container } from '@/components/common/container';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { getApiErrorMessage, notify } from '@/utils/toast';
import {
  deleteRawMaterialCategoryBrandById,
  getAllActiveRawMaterialBrand,
  getAllRawMaterialCategory,
  getAllRawMaterialCategoryBrands,
} from '../../../services/apiServices';
import { useNavigate } from 'react-router';
import SearchableSelect from '../../../utils/SearchableSelect';
import CategoryBrandMappingModal from './CategoryBrandMappingModal';

const RowCategoryBrandMapping = () => {
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Category Brand Mapping');
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [brandsLoading, setBrandsLoading] = useState(false);

  // Add / Edit modal: editingMapping = null -> Add, grouped row -> Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState(null);

  const [mappings, setMappings] = useState([]); // grouped-by-category, see loadMappings
  const [mappingsLoading, setMappingsLoading] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [rowSelection, setRowSelection] = useState({});

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null); // { mappingId, name }
  const [deleteLoading, setDeleteLoading] = useState(false);

  // ---- Normalizers for master lists (Category / Brand dropdowns) ----
  const normalizeCategoryOption = (c) => ({
    id: c?.id,
    name: c?.nameEnglish ?? c?.name ?? '',
  });

  const normalizeBrandOption = (b) => ({
    id: b?.id,
    name: b?.nameEnglish ?? b?.name ?? '',
  });

  // ---- Normalizers for mapping rows (getall) ----
  // Shape: { id, categoryId, categoryName, brandId, brandName, createdAt }
  const normalizeMappingCategory = (row) => ({
    id: row?.categoryId,
    name: row?.categoryName ?? '',
  });

  const normalizeMappingBrand = (row) => ({
    id: row?.brandId,
    name: row?.brandName ?? '',
  });

  // Each brand tag carries its own mappingId so it can be deleted individually.
  const groupMappings = (flatRows) => {
    const byCategory = new Map();

    flatRows.forEach((row) => {
      const category = normalizeMappingCategory(row);
      const brand = normalizeMappingBrand(row);
      if (!category.id || !brand.id) return;

      if (!byCategory.has(category.id)) {
        byCategory.set(category.id, {
          groupId: `cat-${category.id}`,
          category,
          brands: [],
        });
      }
      byCategory.get(category.id).brands.push({
        id: brand.id,
        name: brand.name,
        mappingId: row.id,
      });
    });

    return Array.from(byCategory.values());
  };

  // ---- Data loading ----
  const loadMappings = async () => {
    try {
      setMappingsLoading(true);
      const res = await getAllRawMaterialCategoryBrands();
      const raw =
        res?.data?.data?.['Raw Material Category Brand Details'] ??
        res?.data?.data ??
        res?.data ??
        [];
      const flatRows = Array.isArray(raw) ? raw : Object.values(raw);
      setMappings(groupMappings(flatRows));
    } catch (err) {
      console.error(err);
      notify.error(
        getApiErrorMessage(err, 'Failed to load category brand mappings.'),
      );
    } finally {
      setMappingsLoading(false);
    }
  };

  useEffect(() => {
    const fetchOptions = async () => {
      try {
        setOptionsLoading(true);
        const categoryRes = await getAllRawMaterialCategory(0);
        const rawCategories =
          categoryRes?.data?.data?.['Raw Material Category Details'] ??
          categoryRes ??
          [];
        const normalizedCategories = (
          Array.isArray(rawCategories)
            ? rawCategories
            : Object.values(rawCategories)
        ).map(normalizeCategoryOption);
        setCategories(normalizedCategories);
      } catch (err) {
        console.error(err);
      } finally {
        setOptionsLoading(false);
      }
    };

    const fetchBrands = async () => {
      try {
        setBrandsLoading(true);
        const brandRes = await getAllActiveRawMaterialBrand();
        const rawBrands =
          brandRes?.data?.data ?? brandRes?.data ?? brandRes ?? [];
        const normalizedBrands = (
          Array.isArray(rawBrands) ? rawBrands : Object.values(rawBrands)
        ).map(normalizeBrandOption);
        setBrands(normalizedBrands);
      } catch (err) {
        console.error(err);
      } finally {
        setBrandsLoading(false);
      }
    };

    fetchOptions();
    fetchBrands();
    loadMappings();
  }, []);

  const filteredMappings = useMemo(() => {
    const term = searchText.trim().toLowerCase();

    return mappings.filter((m) => {
      const categoryName = m.category?.name?.toLowerCase() ?? '';
      const brandNames = (m.brands || [])
        .map((b) => b.name.toLowerCase())
        .join(', ');

      const matchesSearch =
        !term || categoryName.includes(term) || brandNames.includes(term);

      const matchesCategory =
        !categoryFilter || String(m.category?.id) === String(categoryFilter);

      const matchesBrand =
        !brandFilter ||
        (m.brands || []).some((b) => String(b.id) === String(brandFilter));

      return matchesSearch && matchesCategory && matchesBrand;
    });
  }, [mappings, searchText, categoryFilter, brandFilter]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchText, categoryFilter, brandFilter]);

  const openAddModal = () => {
    setEditingMapping(null);
    setModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingMapping(row);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
  };

  const handleModalSaved = async () => {
    setModalOpen(false);
    await loadMappings();
  };

  const hasActiveFilters = Boolean(searchText || categoryFilter || brandFilter);

  // Opens the confirm modal for removing a single brand from a category.
  const openDeleteConfirm = (category, brand) => {
    setDeleteTarget({
      mappingIds: [brand.mappingId],
      name: `${category?.name} - ${brand.name}`,
    });
    setShowDeleteConfirm(true);
  };

  const openRowDeleteConfirm = (row) => {
    setDeleteTarget({
      mappingIds: (row.brands || []).map((b) => b.mappingId),
      name: `${row.category?.name} (${(row.brands || []).map((b) => b.name).join(', ')})`,
    });
    setShowDeleteConfirm(true);
  };

  const closeDeleteConfirm = () => {
    if (deleteLoading) return;
    setShowDeleteConfirm(false);
    setDeleteTarget(null);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setDeleteLoading(true);
    try {
      await Promise.all(
        deleteTarget.mappingIds.map((id) =>
          deleteRawMaterialCategoryBrandById(id),
        ),
      );
      await loadMappings();
    } catch (err) {
      console.error(err);
    } finally {
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      setDeleteLoading(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="SR. NO"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {pagination.pageIndex * pagination.pageSize + row.index + 1}
          </span>
        ),
        enableSorting: false,
        size: 80,
      },
      {
        id: 'category',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="RAW MATERIAL CATEGORY"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span
            className="font-medium text-xs text-gray-800 capitalize truncate max-w-full block"
            title={row.original.category?.name}
          >
            {row.original.category?.name}
          </span>
        ),
      },
      {
        id: 'brand',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="RAW MATERIAL BRAND"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-2 py-1">
            {(row.original.brands || []).map((brand) => (
              <span
                key={brand.mappingId}
                className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-1 rounded-md"
              >
                {brand.name}
                {(canDelete || canEdit) && (
                  <X
                    size={12}
                    className="cursor-pointer hover:text-red-500"
                    onClick={() => openDeleteConfirm(row.original.category, brand)}
                  />
                )}
              </span>
            ))}
          </div>
        ),
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="ACTION"
            column={column}
            className="text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            {canEdit && (
              <button
                type="button"
                onClick={() => openEditModal(row.original)}
                title="Edit Mapping"
                aria-label="Edit Mapping"
                className="text-[#084E92]/60 hover:text-[#084E92] cursor-pointer"
              >
                <Pencil size={16} />
              </button>
            )}
            {canDelete && (
              <Trash2
                size={18}
                className="text-red-300 cursor-pointer hover:text-red-700"
                onClick={() => openRowDeleteConfirm(row.original)}
                title="Delete Mapping"
              />
            )}
          </div>
        ),
        enableSorting: false,
        size: 100,
      },
    ],
    [canDelete, canEdit, pagination],
  );

  const table = useReactTable({
    data: filteredMappings,
    columns,
    state: { pagination, rowSelection },
    onPaginationChange: setPagination,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Category Brand Mapping" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        <PageHeader
          title="Category Brand Mapping"
          description=""
          actions={
            (canAdd || canEdit) && (
              <HeaderActionButton icon={Plus} onClick={openAddModal}>
                Add Mapping
              </HeaderActionButton>
            )
          }
        />

        {/* Search / Filters */}
        <div className="mt-4 flex flex-col xl:flex-row items-stretch xl:items-center gap-3">
          <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* <div className="relative border border-[#C3C6D1] rounded-lg h-11 flex items-center flex-1 min-w-[170px] bg-white">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                size={18}
              />
              <input
                placeholder="Search mappings..."
                className="w-full pl-10 pr-3 py-2 outline-none rounded-lg text-sm bg-transparent"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div> */}

            <div className="flex-1 min-w-[170px]">
              <SearchableSelect
                name="categoryFilter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                options={categories.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                }))}
                placeholder="Filter by Category"
              />
            </div>

            <div className="flex-1 min-w-[170px]">
              <SearchableSelect
                name="brandFilter"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                options={brands.map((b) => ({
                  value: String(b.id),
                  label: b.name,
                }))}
                placeholder="Filter by Brand"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="w-full my-6 border border-[#C3C6D1] rounded-2xl overflow-hidden">
          <DataGrid
            table={table}
            recordCount={filteredMappings.length}
            isLoading={mappingsLoading}
            loadingMessage="Loading mappings..."
            emptyMessage={
              hasActiveFilters
                ? 'No mappings match the selected filters.'
                : canAdd || canEdit
                  ? 'No category brand mappings yet. Click "Add Mapping" to create one.'
                  : 'No category brand mappings yet.'
            }
            className="rounded-2xl"
            tableLayout={{
              dense: true,
              width: 'fixed',
              cellBorder: true,
              headerBorder: true,
              rowBorder: true,
            }}
          >
            <Card className="rounded-t-none border-t-0 rounded-2xl">
              <CardTable>
                <ScrollArea>
                  <DataGridTable />
                  <ScrollBar orientation="horizontal" />
                </ScrollArea>
              </CardTable>
              <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                <DataGridPagination />
              </CardFooter>
            </Card>
          </DataGrid>
        </div>
      </div>

      <CategoryBrandMappingModal
        open={modalOpen}
        onClose={closeModal}
        mapping={editingMapping}
        categories={categories}
        brands={brands}
        categoriesLoading={optionsLoading}
        brandsLoading={brandsLoading}
        existingMappings={mappings}
        onSaved={handleModalSaved}
      />

      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={closeDeleteConfirm}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.name}
        saving={deleteLoading}
      />
    </Container>
  );
};

export default RowCategoryBrandMapping;
