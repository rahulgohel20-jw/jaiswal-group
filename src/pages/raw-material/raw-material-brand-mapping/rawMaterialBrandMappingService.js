import { DELETE, GET, POST, PUT } from '@/services/axiosInstance';

/**
 * Dedicated API service for the "Assign Brands to Raw Materials" page.
 * Existing endpoints (Categories, Category Brands, Raw Materials by Category / GetAll, GetById)
 * are reused directly from `@/services/apiServices`.
 */

export const assignRawMaterialBrands = (payload) => {
  return POST('/rawmaterialbrandmapping/assign', payload);
};

export const getRawMaterialBrandMappings = (params = {}) => {
  return GET('/rawmaterialbrandmapping/getall', params);
};

export const getRawMaterialBrandMappingsByRawMaterial = (rawMaterialId) => {
  return GET('/rawmaterialbrandmapping/getbyrawmaterial', { rawMaterialId });
};

export const updateRawMaterialBrandMapping = (id, payload) => {
  const numericId = Number(id);
  return PUT(
    '/rawmaterialbrandmapping/update',
    { id: numericId, ...payload },
    { id: numericId }
  );
};

export const deleteRawMaterialBrandMapping = (id, userId) => {
  const params = { id: Number(id) };
  if (userId) {
    params.userId = Number(userId);
  }
  return DELETE('/rawmaterialbrandmapping/delete', params);
};

