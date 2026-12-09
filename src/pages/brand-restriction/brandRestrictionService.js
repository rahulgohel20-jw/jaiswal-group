import { DELETE, GET, PUT } from '@/services/axiosInstance';

/**
 * Additional Brand Mapping endpoints not already exported in `@/services/apiServices`.
 * Existing methods (`createBrandMapping`, `getAllBrandMappings`, `deleteBrandMappingById`,
 * `getBrandMappingByOutlet`, `getBrandMappingBySubOutlet`) are reused directly from `@/services/apiServices`.
 */

export const updateBrandRestriction = (payload) => {
  return PUT('/brand-mapping/update', payload);
};

export const getBrandRestrictionById = (id) => {
  return GET('/brand-mapping/get', { id: Number(id) });
};

export const deleteBrandRestrictionsByScope = (outletId, subOutletId = null) => {
  const params = { outletId: Number(outletId) };
  if (subOutletId !== null && subOutletId !== undefined && subOutletId !== '') {
    params.subOutletId = Number(subOutletId);
  }
  return DELETE('/brand-mapping/deletebyoutletidandsuboutletid', params);
};

