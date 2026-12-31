import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { getOrgIdFromToken } from '@/utils/auth';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Loader2,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { SearchBar } from '@/components/common/SearchBar';
import SearchableSelect from '../../../utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { notify } from '@/utils/toast';
import BrandUnitMappingFormModal from './BrandUnitMappingFormModal';
import {
  deleteBrandMappingById,
  deleteBrandMappingByOutletAndSubOutlet,
  getAllActiveRawMaterialBrand,
  getAllSubOutletsByOrganization,
  getBrandMappingByOutlet,
  getBrandMappingBySubOutlet,
} from '../../../services/apiServices';

const extractArray = (res) => {
  if (!res) return [];
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res)) return res;
  return [];
};

const TruncatedCell = ({
  value,
  widthClass = 'max-w-[180px]',
  className = 'text-gray-600',
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value || '-'}
  </span>
);

/*  Modal: View & Remove individual brands mapped to an outlet- */
const AssignedBrandsModal = ({
  isOpen,
  onClose,
  target,
  onRemoveBrand,
  canDelete,
}) => {
  const [search, setSearch] = useState('');

  if (!isOpen || !target) return null;

  const filtered = (target.brands || []).filter((b) =>
    (b.name || '').toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md bg-white rounded-2xl p-6 shadow-xl border border-gray-100">
        <DialogHeader className="space-y-1 pb-3 border-b border-gray-100 pr-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                <Tag size={16} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-gray-900 truncate">
                  Assigned Brands
                </DialogTitle>
                <p className="text-xs text-gray-500 truncate">
                  {target.outletName} {target.subOutletName ? `(${target.subOutletName})` : ''}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-blue-50 text-[#084E92] border border-blue-100 rounded-full shrink-0">
              {target.brands?.length || 0} Brands
            </span>
          </div>
        </DialogHeader>

        <div className="my-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assigned brands..."
              className="w-full pl-8.5 pr-3 py-2 text-xs border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#084E92]/20 focus:border-[#084E92]"
            />
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-8">
              {search ? 'No matching brands found.' : 'No brands assigned.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filtered.map((b) => (
                <div
                  key={b.mappingId || b.id}
                  className="flex items-center gap-1.5 bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-3 py-1.5 rounded-full group transition hover:bg-[#E0EDFA]"
                >
                  <span>{b.name}</span>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onRemoveBrand(b)}
                      className="p-0.5 text-gray-400 hover:text-red-600 rounded-full cursor-pointer transition"
                      title={`Remove ${b.name}`}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* Main Screen */
const BrandUnitMapping = () => {
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Brand Unit Mapping');

  const {
    loading: orgScopeLoading,
    showUnitDropdown,
    effectiveOutletId,
    isOutletUser,
    units: scopeUnits,
    selfOrg,
  } = useOrgScope();

  // Add / Edit modal: null when closed, otherwise { mode: 'add' | 'edit', target }
  const [formModal, setFormModal] = useState(null);

  // Master Catalogs
  const [brands, setBrands] = useState([]);
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [filterSubOutlets, setFilterSubOutlets] = useState([]);

  // Table & Mappings
  const [mappings, setMappings] = useState([]);
  const [mappingsLoading, setMappingsLoading] = useState(false);
  const [mappingsError, setMappingsError] = useState(null);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [outletFilter, setOutletFilter] = useState('');
  const [subOutletFilter, setSubOutletFilter] = useState('');

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  // Delete & Modal States
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [viewingTargetModal, setViewingTargetModal] = useState(null);

  // Format Outlet options from useOrgScope
  const outletOptions = useMemo(() => {
    let list = Array.isArray(scopeUnits) ? scopeUnits : [];
    list = list.filter((u) => u?.id != null && String(u.id).toUpperCase() !== 'ALL');

    if (list.length === 0 && selfOrg?.id) {
      list = [selfOrg];
    }

    return list.map((unit) => {
      const name =
        unit.companyNameEnglish ||
        unit.companyName ||
        unit.name ||
        `Outlet #${unit.id}`;
      return {
        value: String(unit.id),
        label: name,
      };
    });
  }, [scopeUnits, selfOrg]);

  // Synchronize outlet selection and filter based on user scope
  useEffect(() => {
    if (orgScopeLoading) return;

    const loggedInOutlet =
      (effectiveOutletId ? String(effectiveOutletId) : '') ||
      (selfOrg?.id ? String(selfOrg.id) : '') ||
      (getOrgIdFromToken() ? String(getOrgIdFromToken()) : '');

    if (isOutletUser || !showUnitDropdown) {
      if (loggedInOutlet) {
        setOutletFilter(loggedInOutlet);
      }
    }
  }, [orgScopeLoading, isOutletUser, showUnitDropdown, effectiveOutletId, selfOrg]);

  // Load Sub Outlets for Filter Bar when outletFilter changes
  useEffect(() => {
    if (!outletFilter) {
      setFilterSubOutlets([]);
      setSubOutletFilter('');
      return;
    }

    let isMounted = true;
    const fetchFilterSubOutlets = async () => {
      try {
        const res = await getAllSubOutletsByOrganization(outletFilter);
        if (!isMounted) return;
        setFilterSubOutlets(extractArray(res));
      } catch (err) {
        console.error('Failed to load filter sub outlets:', err);
        if (isMounted) setFilterSubOutlets([]);
      }
    };
    fetchFilterSubOutlets();

    return () => {
      isMounted = false;
    };
  }, [outletFilter]);

  // Load Brands Catalog
  useEffect(() => {
    const fetchBrands = async () => {
      setBrandsLoading(true);
      try {
        const res = await getAllActiveRawMaterialBrand();
        const list = extractArray(res);
        setBrands(
          list.map((b) => ({
            id: b.id,
            name: b.nameEnglish || b.name || `Brand #${b.id}`,
          }))
        );
      } catch (err) {
        console.error('Failed to load brands:', err);
      } finally {
        setBrandsLoading(false);
      }
    };
    fetchBrands();
  }, []);

  // Group flat mappings by Outlet and SubOutlet
  const groupBrandMappings = (rawRows) => {
    if (!Array.isArray(rawRows)) return [];

    const groupMap = new Map();

    for (const row of rawRows) {
      if (!row || row.isDelete) continue;

      const rowOutletId = row.outletId ?? row.organizationId;
      const rowSubOutletId = row.subOutletId ?? null;
      const groupKey = `${rowOutletId}_${rowSubOutletId || 'none'}`;

      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          id: groupKey,
          outletId: rowOutletId,
          subOutletId: rowSubOutletId,
          outletName: row.outletName || row.organizationName || `Outlet #${rowOutletId}`,
          subOutletName: row.subOutletName || row.subUnitName || (rowSubOutletId ? `Sub Outlet #${rowSubOutletId}` : '—'),
          brands: [],
        });
      }

      const brandId = row.brandId ?? row.rawMaterialBrandId;
      const brandName = row.brandName ?? row.rawMaterialBrandName ?? `Brand #${brandId}`;

      groupMap.get(groupKey).brands.push({
        mappingId: row.id,
        id: brandId,
        name: brandName,
      });
    }

    return Array.from(groupMap.values());
  };

  // Fetch mappings
  const fetchMappings = useCallback(async () => {
    const targetOrgId =
      outletFilter ||
      (isOutletUser && effectiveOutletId ? String(effectiveOutletId) : '') ||
      (selfOrg?.id ? String(selfOrg.id) : '') ||
      (getOrgIdFromToken() ? String(getOrgIdFromToken()) : '');

    if (!targetOrgId) {
      setMappings([]);
      setMappingsLoading(false);
      return;
    }

    setMappingsLoading(true);
    setMappingsError(null);

    try {
      let res;
      if (subOutletFilter) {
        res = await getBrandMappingBySubOutlet(Number(targetOrgId), Number(subOutletFilter));
      } else {
        res = await getBrandMappingByOutlet(Number(targetOrgId));
      }

      const rawList = extractArray(res);
      const grouped = groupBrandMappings(rawList);
      setMappings(grouped);
    } catch (err) {
      console.error('Failed to load brand mappings:', err);
      setMappingsError(err?.response?.data?.message || err?.message || 'Failed to load brand mappings.');
      setMappings([]);
    } finally {
      setMappingsLoading(false);
    }
  }, [outletFilter, subOutletFilter, isOutletUser, effectiveOutletId, selfOrg]);

  // Trigger fetch when scope is resolved or filter changes
  useEffect(() => {
    if (!orgScopeLoading) {
      fetchMappings();
    }
  }, [orgScopeLoading, fetchMappings]);

  // In-memory filter for search and brand filter
  const filteredMappings = useMemo(() => {
    const term = searchText.trim().toLowerCase();

    return mappings.filter((m) => {
      const outletName = (m.outletName || '').toLowerCase();
      const subOutletName = (m.subOutletName || '').toLowerCase();
      const brandNames = (m.brands || []).map((b) => b.name.toLowerCase()).join(', ');

      const matchesSearch =
        !term ||
        outletName.includes(term) ||
        subOutletName.includes(term) ||
        brandNames.includes(term);

      const matchesBrand =
        !brandFilter || (m.brands || []).some((b) => String(b.id) === String(brandFilter));

      return matchesSearch && matchesBrand;
    });
  }, [mappings, searchText, brandFilter]);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [searchText, brandFilter, outletFilter, subOutletFilter]);

  const openAddModal = () => setFormModal({ mode: 'add', target: null });
  const openEditModal = (row) => setFormModal({ mode: 'edit', target: row });
  const closeFormModal = () => setFormModal(null);

  const handleFormSaved = async () => {
    setFormModal(null);
    await fetchMappings();
  };

  /* -----------------------------------------------------------------------
   * Delete Handlers (Row vs Single Brand)
   * -------------------------------------------------------------------- */
  const openDeleteRowConfirm = (row) => {
    setDeleteTarget({
      type: 'row',
      outletId: row.outletId,
      subOutletId: row.subOutletId,
      name: `${row.outletName}${row.subOutletName ? ` (${row.subOutletName})` : ''}`,
    });
    setShowDeleteConfirm(true);
  };

  const openRemoveBrandConfirm = (brand) => {
    setDeleteTarget({
      type: 'single',
      mappingId: brand.mappingId,
      name: brand.name,
    });
    setShowDeleteConfirm(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setDeleteLoading(true);
    try {
      if (deleteTarget.type === 'row') {
        // Delete all mappings for this outlet and subOutlet using the bulk delete API
        await deleteBrandMappingByOutletAndSubOutlet(
          Number(deleteTarget.outletId),
          Number(deleteTarget.subOutletId)
        );
      } else {
        // Delete individual brand mapping by its specific ID
        await deleteBrandMappingById(deleteTarget.mappingId);

        if (viewingTargetModal) {
          setViewingTargetModal((prev) => ({
            ...prev,
            brands: (prev.brands || []).filter((b) => b.mappingId !== deleteTarget.mappingId),
          }));
        }
      }

      await fetchMappings();
    } catch (err) {
      console.error('Failed to delete mapping:', err);
      notify.error(err?.response?.data?.message || err?.message || 'Failed to delete mapping.');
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
            title="S.NO"
            column={column}
            className="text-gray-500 font-semibold whitespace-nowrap"
          />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 40,
      },
      {
        id: 'outlet',
        accessorFn: (row) => row.outletName,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="whitespace-nowrap text-[#43474F] font-semibold" />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-semibold text-gray-900 leading-none truncate">
              {row.original.outletName}
            </p>
          </div>
        ),
        enableSorting: false,
        size: 190,
      },
      {
        id: 'subOutlet',
        accessorFn: (row) => row.subOutletName || '-',
        header: ({ column }) => (
          <DataGridColumnHeader title="SUB UNIT" column={column} className="whitespace-nowrap text-[#43474F] font-semibold" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.subOutletName || '-'}
            widthClass="max-w-[170px]"
          />
        ),
        enableSorting: false,
        size: 160,
      },
      {
        id: 'brands',
        header: ({ column }) => (
          <DataGridColumnHeader title="ASSIGNED BRANDS" column={column} className="text-[#43474F] font-semibold" />
        ),
        cell: ({ row }) => {
          const rowBrands = row.original.brands || [];
          const visibleBrands = rowBrands.slice(0, 4);
          const remainingBrands = rowBrands.slice(4);
          const hasMore = remainingBrands.length > 0;

          return (
            <div className="flex flex-wrap gap-1.5 items-center">
              {visibleBrands.map((b) => (
                <span
                  key={b.mappingId || b.id}
                  className="flex items-center gap-1 bg-[#F0F6FC] text-[#084E92] border border-[#E0EDFA] text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap"
                >
                  {b.name}
                  {canDelete && (
                    <X
                      size={12}
                      className="cursor-pointer hover:text-red-500"
                      onClick={() => openRemoveBrandConfirm(b)}
                    />
                  )}
                </span>
              ))}

              {hasMore && (
                <button
                  type="button"
                  onClick={() => setViewingTargetModal(row.original)}
                  className="inline-flex items-center bg-[#F0F6FC] hover:bg-[#E0EDFA] text-[#084E92] border border-[#E0EDFA] text-xs font-semibold px-2 py-0.5 rounded-full cursor-pointer transition whitespace-nowrap"
                >
                  +{remainingBrands.length} more
                </button>
              )}
            </div>
          );
        },
        enableSorting: false,
        size: 300,
      },
      {
        id: 'actions',
        header: () => (
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">
            ACTIONS
          </span>
        ),
        cell: ({ row }) =>
          canEdit || canDelete ? (
            <div className="flex items-center gap-3">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEditModal(row.original)}
                  className="text-[#084E92] hover:text-[#073e77] cursor-pointer transition"
                  title="Edit Mapping (add brands)"
                  aria-label="Edit mapping"
                >
                  <Pencil size={16} />
                </button>
              )}
              {canDelete && (
                <Trash2
                  size={18}
                  className="text-red-300 cursor-pointer hover:text-red-700"
                  onClick={() => openDeleteRowConfirm(row.original)}
                  title="Delete All Mappings for this Unit"
                />
              )}
            </div>
          ) : null,
        enableSorting: false,
        size: 80,
      },
    ],
    [canEdit, canDelete, pagination]
  );

  const table = useReactTable({
    data: filteredMappings,
    columns,
    state: { pagination },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Brand & Unit Mapping" />;
  }

  const isOutletFilterLocked = !showUnitDropdown || isOutletUser;
  const loggedInOutletId =
    (effectiveOutletId ? String(effectiveOutletId) : '') ||
    (selfOrg?.id ? String(selfOrg.id) : '') ||
    (getOrgIdFromToken() ? String(getOrgIdFromToken()) : '');

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Page Header */}
        <PageHeader
          title="Brand & Unit Mapping"
          description="Map raw material brands to units and sub units for inventory management."
          actions={
            canAdd ? (
              <HeaderActionButton icon={Plus} onClick={openAddModal}>
                Add Mapping
              </HeaderActionButton>
            ) : null
          }
        />

        {mappingsError && (
          <p className="text-xs text-red-500 bg-red-50 p-2.5 rounded-lg border border-red-100">
            {mappingsError}
          </p>
        )}

        {/* Filters Row: Search + Brand + Outlet + Sub Outlet */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center mb-6">
          <div className="lg:col-span-4">
            <SearchBar
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onClear={() => setSearchText('')}
              placeholder="Search by brand, unit, or sub unit..."
            />
          </div>

          <div className="lg:col-span-3">
            <SearchableSelect
              name="brandFilter"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              options={brands.map((b) => ({
                value: String(b.id),
                label: b.name,
              }))}
              placeholder="Filter by Brand"
              isClearable
              clearable
            />
          </div>

          <div className="lg:col-span-2">
            <CompanyScopeFilter className="w-full" />
          </div>

          <div className="lg:col-span-3">
            <SearchableSelect
              name="outletFilter"
              value={outletFilter}
              disabled={isOutletFilterLocked || orgScopeLoading}
              onChange={(e) => {
                setOutletFilter(e.target.value);
                setSubOutletFilter('');
              }}
              options={outletOptions}
              placeholder="Filter by Unit"
              isClearable={!isOutletFilterLocked}
              clearable={!isOutletFilterLocked}
            />
          </div>

          <div className="lg:col-span-2">
            <SearchableSelect
              name="subOutletFilter"
              value={subOutletFilter}
              disabled={!outletFilter}
              onChange={(e) => setSubOutletFilter(e.target.value)}
              options={filterSubOutlets.map((so) => ({
                value: String(so.id),
                label: so.subOutletName || so.name || `Sub Outlet #${so.id}`,
              }))}
              placeholder="Filter by Sub Unit"
              isClearable
              clearable
            />
          </div>
        </div>

        {/* Listing Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden shadow-xs">
          {!outletFilter && !isOutletUser && mappings.length === 0 ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2.5 text-gray-400">
              <Tag size={38} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                Please select an Outlet to view brand mappings.
              </p>
            </div>
          ) : mappingsLoading || orgScopeLoading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-sm text-gray-400">
              <Loader2 size={16} className="animate-spin" />
              Loading brand mappings...
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={filteredMappings.length}
              emptyMessage={
                mappings.length === 0
                  ? 'No brand mappings yet. Use "Add Mapping" to create one.'
                  : 'No mappings match the current filters.'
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
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      {/* Add / Edit Mapping Modal */}
      <BrandUnitMappingFormModal
        open={!!formModal}
        mode={formModal?.mode}
        target={formModal?.target}
        onClose={closeFormModal}
        onSaved={handleFormSaved}
        brands={brands}
        brandsLoading={brandsLoading}
        outletOptions={outletOptions}
        outletLocked={isOutletFilterLocked}
        defaultOutletId={outletFilter || (isOutletFilterLocked ? loggedInOutletId : '')}
        orgScopeLoading={orgScopeLoading}
      />

      {/* "+X More Brands" Modal */}
      <AssignedBrandsModal
        isOpen={!!viewingTargetModal}
        onClose={() => setViewingTargetModal(null)}
        target={viewingTargetModal}
        onRemoveBrand={openRemoveBrandConfirm}
        canDelete={canDelete}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => {
          if (deleteLoading) return;
          setShowDeleteConfirm(false);
          setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        itemLabel={deleteTarget?.name}
        saving={deleteLoading}
      />
    </Container>
  );
};

export default BrandUnitMapping;