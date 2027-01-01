import axiosInstance, { DELETE, GET, POST, PUT, UPLOAD } from './axiosInstance';
import { formatRemarks } from '../utils/textUtils';
import { formatToDDMMYYYY } from '../utils/dateUtils';

// ---- Auth APIs ----

export const loginUser = (payload, config = {}) => POST('/auth/login', payload, config);
export const changePassword = (payload) =>
  POST('/auth/change-password', payload);
// ---- Password Reset APIs ----

export const forgotPassword = (payload) =>
  POST('/auth/forgot-password', payload);

export const resetPassword = (payload) => POST('/auth/reset-password', payload);

// ---- Asset Category APIs ----

export const getAssetCategories = () => {
  return GET('/assets-category/getall');
};

export const getActiveAssetCategories = () => {
  return GET('/assets-category/getallactive');
};

export const createAssetCategory = (payload) => {
  return POST('/assets-category/create', payload);
};

export const getAssetCategoryById = (id) => {
  return GET('/assets-category/getbyid', { id });
};

export const updateAssetCategory = ({ id, ...payload }) => {
  return PUT('/assets-category/update', payload, { id });
};

export const deleteAssetCategory = (id) => {
  return DELETE('/assets-category/delete', { id });
};

// ---- Asset Sub-Category APIs ----

export const getSubCategories = () => {
  return GET('/asset-subcategory/getall');
};

export const getActiveSubCategories = () => {
  return GET('/asset-subcategory/getallactive');
};

export const getSubCategoriesByCategory = (categoryId) => {
  return GET('/asset-subcategory/getbycategory', { categoryId });
};

export const getSubCategoryById = (id) => {
  return GET('/asset-subcategory/get', { id });
};

export const createSubCategory = (payload) => {
  return POST('/asset-subcategory/create', payload);
};

export const updateSubCategory = ({ id, ...payload }) => {
  return PUT('/asset-subcategory/update', payload, { id });
};

export const deleteSubCategory = (id) => {
  return DELETE('/asset-subcategory/delete', { id });
};

// ---- Asset Type APIs ----

export const getAssetTypes = () => {
  return GET('/asset-type/getall');
};

export const getActiveAssetTypes = () => {
  return GET('/asset-type/getallactive');
};

export const getAssetTypeById = (id) => {
  return GET('/asset-type/get', { id });
};

export const createAssetType = (payload) => {
  return POST('/asset-type/create', payload);
};

export const updateAssetType = ({ id, ...payload }) => {
  return PUT('/asset-type/update', payload, { id });
};

export const deleteAssetType = (id) => {
  return DELETE('/asset-type/delete', { id });
};

export const getConditions = () => {
  return GET('/asset-condition/getall');
};

export const getActiveConditions = () => {
  return GET('/asset-condition/getallactive');
};

export const getConditionById = (id) => {
  return GET('/asset-condition/get', { id });
};

export const createCondition = (payload) => {
  return POST('/asset-condition/create', payload);
};

export const updateCondition = ({ id, ...payload }) => {
  return PUT('/asset-condition/update', payload, { id });
};

export const deleteCondition = (id) => {
  return DELETE('/asset-condition/delete', { id });
};

export const getStatuses = () => {
  return GET('/asset-status/getall');
};

export const getActiveStatuses = () => {
  return GET('/asset-status/getallactive');
};

export const getStatusById = (id) => {
  return GET('/asset-status/get', { id });
};

export const createStatus = (payload) => {
  return POST('/asset-status/create', payload);
};

export const updateStatus = ({ id, ...payload }) => {
  return PUT('/asset-status/update', payload, { id });
};

export const deleteStatus = (id) => {
  return DELETE('/asset-status/delete', { id });
};

// ---- Asset Brand APIs ----

export const getAssetBrands = () => {
  return GET('/asset-brand/getall');
};

export const getActiveAssetBrands = () => {
  return GET('/asset-brand/getallactive');
};

export const getActiveAssetBrandsPaginated = (params) => {
  return GET('/asset-brand/getallactive/page', params);
};

export const getAssetBrandById = (id) => {
  return GET('/asset-brand/get', { id });
};

export const createAssetBrand = (payload) => {
  return POST('/asset-brand/create', payload);
};

export const updateAssetBrand = ({ id, ...payload }) => {
  return PUT('/asset-brand/update', payload, { id });
};

export const deleteAssetBrand = (id) => {
  return DELETE('/asset-brand/delete', { id });
};

// ---- Asset Unit APIs ----

export const getAssetUnits = () => {
  return GET('/asset-unit/getall');
};

export const getActiveAssetUnits = () => {
  return GET('/asset-unit/getallactive');
};

export const getActiveAssetUnitsPaginated = (params) => {
  return GET('/asset-unit/getallactive/page', params);
};

export const getAssetUnitById = (id) => {
  return GET('/asset-unit/get', { id });
};

export const createAssetUnit = (payload) => {
  return POST('/asset-unit/create', payload);
};

export const updateAssetUnit = ({ id, ...payload }) => {
  return PUT('/asset-unit/update', payload, { id });
};

export const deleteAssetUnit = (id) => {
  return DELETE('/asset-unit/delete', { id });
};

//-- country API
export const getAllCountry = () => {
  return GET('/country/getall');
};

//-- state API
export const getStateByCountry = (id) => {
  return GET('/state/by-country', { countryId: id });
};

//-- city API
export const getCityByState = (stateId) => {
  return GET('/city/getbystateid', { stateId });
};

// --- Hierarchy Invalidation Event Trigger ---
const triggerHierarchyInvalidation = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('invalidate-org-hierarchy'));
  }
};

// --- Organization Hierarchy API ---
export const getOrganizationHierarchy = (organizationId, subOutletId, subLocationId) => {
  if (typeof organizationId === 'object' && !Array.isArray(organizationId) && organizationId !== null) {
    const nextParams = { ...organizationId };
    if (Array.isArray(nextParams.organizationId)) {
      nextParams.organizationId = nextParams.organizationId.join(',');
    }
    return GET('/organization/hierarchy', nextParams);
  }
  const params = {};
  if (Array.isArray(organizationId)) {
    const validIds = organizationId.map(Number).filter((id) => Number.isFinite(id) && id > 0);
    if (validIds.length > 0) {
      params.organizationId = validIds.join(',');
    }
  } else if (organizationId != null && Number(organizationId) > 0) {
    params.organizationId = Number(organizationId);
  }
  if (subOutletId != null && Number(subOutletId) > 0) {
    params.subOutletId = Number(subOutletId);
  }
  if (subLocationId != null && Number(subLocationId) > 0) {
    params.subLocationId = Number(subLocationId);
  }
  return GET('/organization/hierarchy', params);
};

// ---Company API and Unit API
export const getRegisteredCompany = () => {
  return GET('/organization/get-all');
};
export const getActiveCompany = () => {
  return GET('/organization/get-all-active');
};
export const getAllActiveOrganizations = () => {
  return GET('/organization/get-all-active');
};
export const getCompanyById = (id) => {
  return GET(`/organization/get/${id}`);
};
export const createCompany = async (formData) => {
  const res = await POST('/organization/save', formData);
  triggerHierarchyInvalidation();
  return res;
};
export const saveOrganization = createCompany;

export const updateCompany = async (data) => {
  const res = await axiosInstance.put('/organization/update', data, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  triggerHierarchyInvalidation();
  return res;
};
export const updateOrganization = updateCompany;

export const deleteCompany = async (id) => {
  const res = await DELETE(`/organization/delete/${id}`);
  triggerHierarchyInvalidation();
  return res;
};

export const getOrganizationByType = (orgType) => {
  return GET(`/organization/by-type/${orgType}`);
};

export const getAllCountries = () => {
  return GET('/country/getall');
};

export const getStatesByCountry = (countryId) => {
  return GET('/state/by-country', { countryId });
};

export const getCitiesByState = (stateId) => {
  return GET('/city/getbystateid', { stateId });
};

export const getAllEmployees = (roleId = 0) => {
  return GET('/employee/get-all', { roleId });
};

export const getAllActiveEmployees = () => {
  return GET('/employee/get-all-active');
};

export const getEmployeeById = (id) => {
  return GET(`/employee/get/${id}`);
};

export const saveEmployee = (payload) => {
  return POST('/employee/save', payload);
};

export const updateEmployee = (payload) => {
  return PUT('/employee/update', payload, { id: payload.id });
};

export const deleteEmployeeById = (id) => {
  return DELETE(`/employee/delete/${id}`);
};

// ---- Department APIs ----

export const getAllDepartments = () => {
  return GET('/department/get-all');
};

export const getAllActiveDepartments = () => {
  return GET('/department/get-all-active');
};

export const getDepartmentsByOrganization = (orgId) => {
  return GET(`/department/get-by-organization/${orgId}`);
};

export const getDepartmentById = (id) => {
  return GET(`/department/get/${id}`);
};

export const saveDepartment = (payload) => {
  return POST('/department/save', payload);
};

export const updateDepartment = (payload) => {
  return PUT('/department/update', payload, { id: payload.id });
};

export const deleteDepartmentById = (id) => {
  return DELETE(`/department/delete/${id}`);
};

// ---- Asset APIs ----

export const getAllAssets = async () => {
  try {
    const res = await GET('/assets/getall', undefined, { skipGlobalToast: true });
    const list = res?.data?.data ?? res?.data?.content ?? res?.data;
    if (Array.isArray(list) && list.length > 0) return res;
  } catch (err) {
    console.warn('GET /assets/getall failed, falling back to paginated active assets:', err);
  }

  try {
    return await GET('/assets/getallactive/page?page=0&size=200', undefined, { skipGlobalToast: true });
  } catch (err2) {
    try {
      return await GET('/assets/getallactive-with-search/page?page=0&size=200', undefined, { skipGlobalToast: true });
    } catch (err3) {
      return null;
    }
  }
};

export const getAllActiveAssetsPaginated = (page = 0, size = 20) => {
  return GET(`/assets/getallactive/page?page=${page}&size=${size}`);
};
export const getAllActiveWithSearchPaginated = (params = {}) => {
  return GET('/assets/getallactive-with-search/page', {
    page: params.page ?? 0,
    size: params.size ?? 10,
    ...(params.search ? { search: params.search } : {}),
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    ...(params.statusId ? { statusId: params.statusId } : {}),
    ...(params.sortBy ? { sortBy: params.sortBy } : {}),
    ...(params.direction ? { direction: params.direction } : {}),
  });
};
export const createAsset = (formData) => {
  return axiosInstance.post('/assets/create', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getAssetById = (id) => {
  return GET(`/assets/get`, { id });
};

// Fetch images for an asset by id
export const getAssetImagesById = (id) => {
  return GET(`/assets/get/images`, { id });
};

export const deleteAsset = (id) => {
  return DELETE('/assets/delete', { id });
};
export const updateAsset = (id, formData) => {
  return axiosInstance.put(`/assets/update?id=${id}`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
};

export const getAllMenuCategory = () => {
  return GET('/menucategory/getall');
};

export const getMenuCategoryById = (id) => {
  return GET('/menucategory/getid', { id });
};

export const addMenuCategory = (formData) => {
  return axiosInstance.post('/menucategory/add', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const updateMenuCategory = (formData) => {
  return axiosInstance.put('/menucategory/update', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const deleteMenuCategoryById = (id) => {
  return DELETE('/menucategory/deletebyid', { id });
};

export const updateMenuCategoryStatus = ({ id, isActive }) => {
  return PUT(`/menucategory/updatestatus?id=${id}&isActive=${isActive}`);
};

// Subcategory API
export const getAllMenuSubCategoryById = () => {
  return GET(`/menusubcategory/getall`);
};
export const updateMenuSubCategory = (id, data) => {
  return PUT(`/menusubcategory/update?id=${id}`, data);
};
export const updateMenuSubCategoryStatus = ({ id, isActive }) => {
  return PUT(`/menusubcategory/updatestatus?id=${id}&isActive=${isActive}`);
};
export const deleteMenuSubCategoryById = (id) => {
  return DELETE(`/menusubcategory/deletebyid?id=${id}`);
};
export const addMenuSubCategory = (formData) => {
  return POST('/menusubcategory/add', formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

//Menu Item API
export const addMenuItem = (data) => {
  return axiosInstance.post('/menuitems/add', data);
};
export const getAllMenuItem = (params) => {
  return axiosInstance.get('/menuitems/getall', {
    params,
  });
};
export const getMenuItemById = (id) => {
  return GET(`/menuitems/getbyid?id=${id}`);
};
export const updateMenuItem = (id, data) => {
  return axiosInstance.put('/menuitems/update', data, {
    params: { id },
  });
};
export const deleteMenuItemById = (id) => {
  return DELETE(`/menuitems/deletebyid?id=${id}`);
};
export const updateMenuItemStatus = ({ id, isActive }) => {
  return PUT(`/menuitems/updatestatus?id=${id}&isActive=${isActive}`);
};
export const getAllExistingRawItems = (isCaptainRecipe) => {
  return GET(`/menuitems/getallexistingrawitems?isCaptainRecipe=${isCaptainRecipe}`);
}
export const deleteMenuItemRawmaterialById = (ids) => {
  return axiosInstance.delete('/menuitems/deleteitemrawmaterialbyid', {
    data: { id: ids },
  });
};

export const getMenuItemCaptainReceipeByMenuId = (menuItemId, isSync) => {
  return GET('/menuitems/getmenuitemcaptainreceipebymenuid', { menuItemId, isSync });
};

export const getMenuItemRawMaterialByMenuId = (menuItemId, isSync) => {
  return GET('/menuitems/getmenuitemrawmaterialbymenuid', { menuItemId, isSync });
};

//Captain Recipe API
export const getAllCaptainReceipeByOrgId = (orgId, status = true) => {
  return GET(`/captain-receipe-master/getallbyorgid?orgId=${orgId}&status=${status}`);
}
export const deleteCaptainRecipeById = (id) => {
  return DELETE(`/captain-receipe-master/deletebyid?id=${id}`)
}
export const getAllCaptainRecipeByOrgId = (orgId) => {
  return GET(`/captain-receipe-master/getallbyorgid?orgId=${orgId}`);
};
export const getCaptainRecipeById = (id) => {
  return GET(`/captain-receipe-master/getbyid?id=${id}`);
};
export const addCaptainReceipeMaster = (payload) => {
  return POST("/captain-receipe-master/add-update", payload);
}
export const updateCaptainRecipeStatus = (id, status) => {
  return PUT(`/captain-receipe-master/updatestatusbyid?id=${id}&status=${status}`)
}
export const syncCaptainRecipes = (orgId) => {
  return GET(`/captain-receipe-master/syncallcaptainreceiperawmaterial?orgId=${orgId}`)
}
// ---- Sub-Outlet APIs ----

export const getAllSubOutlets = () => {
  return GET('/sub-outlet/get-all');
};

export const getAllActiveSubOutlets = () => {
  return GET('/sub-outlet/get-all-active');
};

export const getAllSubOutletsByOrganization = (organizationId) => {
  return GET(`/sub-outlet/get-all-by-organization/${organizationId}`);
};
export const getSubOutletsByOrganization = (organizationId) => {
  return GET(`/sub-outlet/get-all-by-organization/${organizationId}`);
};
export const GetAllStoreByOrg = (payload) => {
  return POST('/sub-outlet/get-by-type', payload);
};

export const getAllOutletsWithSubOutlets = () => {F
  return GET('/sub-outlet/get-all-outlets-with-suboutlets');
};

export const getOutletWithSubOutletsByOrganizationId = (organizationId) => {
  return GET(`/sub-outlet/get-outlet-with-suboutlets/${organizationId}`);
};

export const getSubOutletById = (id) => {
  return GET(`/sub-outlet/get/${id}`);
};

export const saveSubOutlet = async (payload) => {
  const res = await POST('/sub-outlet/save', payload, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

export const updateSubOutlet = async ({ id, ...payload }) => {
  const res = await PUT('/sub-outlet/update', payload, { id }, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

export const deleteSubOutletById = async (id) => {
  const res = await DELETE(`/sub-outlet/delete/${id}`, {}, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

// ---- Sub-Location APIs ----

export const getAllSubLocations = () => {
  return GET('/sub-location/get-all');
};

export const getAllActiveSubLocations = () => {
  return GET('/sub-location/get-all-active');
};

export const getAllSubLocationsByOrganizationId = (organizationId) => {
  return GET(`/sub-location/get-all-by-organization/${organizationId}`);
};
export const getSubLocationsByOrganization = (organizationId) => {
  return GET(`/sub-location/get-all-by-organization/${organizationId}`);
};

export const getAllSubLocationsBySubOutletId = (subOutletId) => {
  return GET(`/sub-location/get-all-by-sub-outlet/${subOutletId}`);
};

export const getAllSubLocationsGroupedByOrganizationId = (organizationId) => {
  return GET(`/sub-location/get-all-grouped-by-organization/${organizationId}`);
};

export const getSubLocationsByType = (params) => {
  return GET('/sub-location/get-by-type', params);
};

export const getBySubOutletIdAndType = (paramsOrSubOutletId, locationType) => {
  if (typeof paramsOrSubOutletId === 'object' && paramsOrSubOutletId !== null) {
    return GET('/sub-location/get-by-type', paramsOrSubOutletId);
  }
  return GET('/sub-location/get-by-type', { subOutletId: paramsOrSubOutletId, locationType });
};

export const getSubLocationsGroupedBySubOutletId = (subOutletId) => {
  return GET(`/sub-location/get-grouped-by-sub-outlet/${subOutletId}`);
};

export const getSubLocationById = (id) => {
  return GET(`/sub-location/get/${id}`);
};

export const saveSubLocation = async (payload) => {
  const res = await POST('/sub-location/save', payload, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

export const updateSubLocation = async (payload) => {
  const id = payload?.id;
  const res = await PUT(`/sub-location/update?id=${id}`, payload, { id }, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

export const deleteSubLocationById = async (id) => {
  const res = await DELETE(`/sub-location/delete/${id}`, {}, { skipGlobalToast: true });
  triggerHierarchyInvalidation();
  return res;
};

export const getAllRawMaterialCategoryType = () => {
  return GET(`/rawmaterialcattype/getall`);
};

export const getRawMaterialCategoryTypeById = (id) => {
  return GET(`/rawmaterialcattype/getbyid?id=${id}`);
};

export const addRawMaterialCategoryType = (data) => {
  return POST(`/rawmaterialcattype/add`, data);
};

export const updateRawMaterialCategoryType = (id, data) => {
  return PUT(`/rawmaterialcattype/update?id=${id}`, data);
};

export const deleteRawMaterialCategoryTypeById = (id) => {
  return DELETE(`/rawmaterialcattype/delete?id=${id}`);
};

export const updateRawMaterialCategoryTypeStatus = (id, active) => {
  return PUT(`/rawmaterialcattype/updatestatus?id=${id}&isActive=${active}`);
};

export const getAllRawMaterialCategory = (categoryTypeId = 0) => {
  return GET(`/rawmaterialcategory/getall`, { categoryTypeId });
};

export const getRawMaterialCategoryById = (id) => {
  return GET(`/rawmaterialcategory/getbyid?id=${id}`);
};

export const addRawMaterialCategory = (data) => {
  return POST(`/rawmaterialcategory/add`, data);
};

export const updateRawMaterialCategory = (id, data) => {
  return PUT(`/rawmaterialcategory/update?id=${id}`, data);
};

export const deleteRawMaterialCategoryById = (id) => {
  return DELETE(`/rawmaterialcategory/delete?id=${id}`);
};

export const updateRawMaterialCategoryStatus = (id, active) => {
  return PUT(`/rawmaterialcategory/updatestatus?id=${id}&isActive=${active}`);
};

export const getAllRoleMasterByUserId = (userId) => {
  return GET('/rolemaster/getall', { userId });
};

export const getRoleMasterById = (id) => {
  return GET('/rolemaster/gebyid', { id });
};

export const addRoleMaster = (payload) => {
  return POST('/rolemaster/add', payload);
};

export const updateRoleMaster = (payload) => {
  return PUT('/rolemaster/update', payload, { id: payload.id });
};

export const deleteRoleMasterById = (id) => {
  return DELETE('/rolemaster/deletebyid', { id });
};

// ---- Department Master APIs ----
export const getAllDepartmentMaster = () => {
  return GET('/department/getall');
};

export const getDepartmentMasterById = (id) => {
  return GET('/department/getbyid', { id });
};

export const addDepartmentMaster = (payload) => {
  return POST('/department/add', payload);
};

export const updateDepartmentMaster = (payload) => {
  return PUT('/department/update', payload, { id: payload.id });
};

export const deleteDepartmentMasterById = (id) => {
  return DELETE('/department/deletebyid', { id });
};

//Raw Material Unit APIs
export const getAllRawMaterialUnits = () => {
  return GET(`/unit/getall`);
};

export const getRawMaterialUnitById = (id) => {
  return GET(`/unit/getbyid?id=${id}`);
};
export const addUnitMaster = (data) => {
  return POST('/unit/add', data);
};

export const updateUnitMaster = (id, data) => {
  return PUT(`/unit/update?id=${id}`, data);
};

export const deleteUnitMasterById = (id) => {
  return DELETE(`/unit/deletebyid?id=${id}`);
};

export const updateUnitStatusById = (id, isActive) => {
  return PUT(`/unit/updatestatusbyid?id=${id}&isActive=${isActive}`);
};

//Raw Material Item APIs
export const getAllRawMaterialItems = (
  rawMateriaCatlId = 0,
  unitid = 0,
  isActive = "",
  rawMaterialName = "",
  pageNo = "",
  pageSize = "",
  organizationId = "",
  subOutletId = ""
) => {
  const params = [];
  const rawCatIds = Array.isArray(rawMateriaCatlId)
    ? rawMateriaCatlId
    : rawMateriaCatlId !== null && rawMateriaCatlId !== undefined
      ? String(rawMateriaCatlId).split(",")
      : [];
  const validCatIds = rawCatIds
    .map((id) => String(id ?? "").trim())
    .filter((id) => id !== "" && id !== "0");
  if (validCatIds.length > 0) {
    params.push(`rawMateriaCatlId=${validCatIds.map(encodeURIComponent).join(",")}`);
  }
  if (isActive !== null && isActive !== undefined && isActive !== "") {
    params.push(`isActive=${encodeURIComponent(isActive)}`);
  }
  if (pageNo !== null && pageNo !== undefined && pageNo !== "") {
    params.push(`page=${encodeURIComponent(pageNo)}`);
    params.push(`pageNo=${encodeURIComponent(pageNo)}`);
  }
  if (pageSize !== null && pageSize !== undefined && pageSize !== "") {
    params.push(`pageSize=${encodeURIComponent(pageSize)}`);
  }
  if (rawMaterialName) {
    params.push(`rawMaterialName=${encodeURIComponent(rawMaterialName)}`);
  }
  if (organizationId) {
    params.push(`organizationId=${encodeURIComponent(organizationId)}`);
  }
  if (subOutletId) {
    params.push(`subOutletId=${encodeURIComponent(subOutletId)}`);
  }
  const queryString = params.length > 0 ? `?${params.join("&")}` : "";
  return GET(`/rawmaterial/getall${queryString}`);
};
export const addRawMaterialItem = (formData) => {
  return POST("/rawmaterial/add", formData);
};
export const updateRawMaterialItem = (formData) => {
  return PUT("/rawmaterial/update", formData);
};
export const updateRawMaterialItemStatusById = (id, isActive) => {
  return PUT(
    `/rawmaterial/updatestatus?id=${id}&isActive=${isActive}`
  );
};

export const getRawMaterialById = (id) => {
  return GET("/rawmaterial/getbyid?id=" + id);
};

export const deleteRawMaterialItemById = (id) => {
  return DELETE(`/rawmaterial/delete?id=${id}`);
};
export const getAllRawMaterial = (pageOrParams = 1, pageSize = 20, isActive = true) => {
  let params = {};
  if (typeof pageOrParams === "object" && pageOrParams !== null) {
    const p = pageOrParams.page ?? pageOrParams.pageNo ?? 1;
    const ps = pageOrParams.pageSize ?? pageOrParams.size ?? 20;
    params = {
      isActive: pageOrParams.isActive ?? true,
      page: p,
      pageNo: p,
      pageSize: ps,
      size: ps,
      ...pageOrParams,
    };
  } else {
    params = {
      isActive,
      page: pageOrParams,
      pageNo: pageOrParams,
      pageSize,
      size: pageSize,
    };
  }
  return GET('/rawmaterial/get', params);
};

export const getRawMaterialByCategory = async ({ cat_id_list, page = 0, size = 100, ...rest } = {}) => {
  const formattedCatList = Array.isArray(cat_id_list) ? cat_id_list.join(',') : cat_id_list;
  const params = {
    cat_id_list: formattedCatList,
    page: page ?? 0,
    size: size ?? 100,
    ...rest,
  };
  try {
    return await GET('/rawmaterial/getrawmaterialbycategory', params);
  } catch (err) {
    if (err?.response?.status === 404) {
      return await GET('/api/rawmaterial/getrawmaterialbycategory', params);
    }
    throw err;
  }
};

export const GetRawMaterialByCategory = getRawMaterialByCategory;

//Raw material item Vendor price approval API
export const getVendorPriceApprovals = (
  pageNo = 1,
  pageSize = 10,
  status = ''
) => {
  let url = `/raw-material-vendor-price/vendorpricing/status?pageNo=${pageNo}&pageSize=${pageSize}`;

  if (status) {
    url += `&status=${status}`;
  }

  return GET(url);
};
export const approveVendorPricing = (priceConfigIds) => {
  const ids = (Array.isArray(priceConfigIds) ? priceConfigIds : [priceConfigIds]).filter(
    (id) => id !== null && id !== undefined && id !== ''
  );
  const query = ids.map((id) => `priceConfigIds=${encodeURIComponent(id)}`).join('&');
  return PUT(`/raw-material-vendor-price/vendorpricing/approve?${query}`);
};

export const rejectVendorPricing = (outletPriceIds, remarks = '') => {
  const ids = (Array.isArray(outletPriceIds) ? outletPriceIds : [outletPriceIds]).filter(
    (id) => id !== null && id !== undefined && id !== ''
  );
  const params = ids.map((id) => `outletPriceIds=${encodeURIComponent(id)}`);
  const trimmedRemarks = formatRemarks(String(remarks ?? '').trim());
  if (trimmedRemarks) {
    params.push(`remarks=${encodeURIComponent(trimmedRemarks)}`);
  }
  return PUT(`/raw-material-vendor-price/vendorpricing/reject?${params.join('&')}`);
};

export const saveBulkVendorPrice = (payload) => {
  return POST('/raw-material-vendor-price/vendorpricing/bulk', payload);
}
export const getVendorPricesByRawMaterialId = (rawMaterialId) => {
  return GET(`/raw-material-vendor-price/get-by-raw-material/${rawMaterialId}`);
};
export const getAllVendorPriceConfigurations = (params = {}) => {
  return GET('/raw-material-vendor-price/getall', params);
};

// ---- User Rights: Pages APIs ----
// Add these alongside the other exports in apiServices.js
export const getPages = (isAdminRights = false, isCombine = true) => {
  return GET(
    `/user-rights/getPages?isAdminRights=${isAdminRights}&isCombine=${isCombine}`,
  );
};

export const createPage = (payload) => {
  return POST('/user-rights/addPage', payload);
};

// Swagger: POST /user-rights/updatePage/{id} -- note this is POST, not PUT
export const updatePage = (id, payload) => {
  return POST(`/user-rights/updatePage/${id}`, payload);
};

export const deletePage = (id) => {
  return DELETE(`/user-rights/page/delete/${id}`);
};

// ---- User Rights: Role/User rights APIs ----
// Not used by PageMaster itself, but part of the same User Right Master
// module (e.g. the "Module Right Name" screen in the sidebar) — added
// here since the endpoints came in together.

export const addUserRights = (payload) => {
  return POST('/user-rights/addRights', payload);
};

export const getUserRightsByRole = (roleId) => {
  return GET('/user-rights/getByRole', { roleId });
};

export const getUserRightsByUser = (userId) => {
  return GET('/user-rights/getByUser', { userId });
};

// ---- Module Rights APIs ----
// NOTE: these paths include /v1/api/... in full, unlike the /user-rights/*
// endpoints added earlier which were just /user-rights/... (no /api prefix).
// Check what axiosInstance's baseURL is set to — if it already includes
// "/api", these will double up to ".../api/v1/api/modulerights/...".
// Adjust the leading segment here to match your actual baseURL.

export const getModuleRights = () => {
  return GET('/modulerights/getall');
};

export const getModuleRightById = (id) => {
  return GET('/modulerights/getbyid', { id });
};

export const createModuleRight = (payload) => {
  return POST('/modulerights/add', payload);
};

export const updateModuleRight = ({ id, ...payload }) => {
  return PUT('/modulerights/update', payload, { id });
};

export const deleteModuleRight = (id) => {
  return DELETE('/modulerights/deletebyid', { id });
};

//Raw Material Brand Master API
export const createRawMaterialBrand = (payload) => {
  return POST(`/raw-material-brand/create`, payload);
};

export const getAllRawMaterialBrand = () => {
  return GET('/raw-material-brand/getall');
}
export const getRawMaterialBrandById = (id) => {
  return GET(`/raw-material-brand/get?id=${id}`)
}
export const updateRawMaterialBrand = (id, payload) => {
  return PUT(`/raw-material-brand/update?id=${id}`, payload);
};
export const getAllActiveRawMaterialBrand = () => {
  return GET('/raw-material-brand/getallactive');
}
export const deleteRawMaterialBrandById = (id) => {
  return DELETE(`/raw-material-brand/delete?id=${id}`)
}

//STATE API
let statesCachePromise = null;
export const invalidateStatesCache = () => {
  statesCachePromise = null;
};

export const getAllStates = (forceRefresh = false) => {
  if (forceRefresh || !statesCachePromise) {
    statesCachePromise = GET('/state/getall').catch((err) => {
      statesCachePromise = null;
      throw err;
    });
  }
  return statesCachePromise;
};

export const addState = async (payload) => {
  const res = await POST('/state/create', payload);
  invalidateStatesCache();
  return res;
};

export const updateState = async (id, payload) => {
  const res = await PUT(`/state/update?id=${id}`, payload);
  invalidateStatesCache();
  return res;
};

export const deleteStateById = async (id) => {
  const res = await DELETE(`/state/delete?id=${id}`);
  invalidateStatesCache();
  return res;
};

//City API
export const getAllCities = () => {
  return GET('/city/getall');
}
export const addCity = (payload) => {
  return POST('/city/add', payload)
}

export const updateCity = (id, payload) => {
  return PUT(`/city/update?id=${id}`, payload)
}

export const deleteCityById = (id) => {
  return DELETE(`/city/deletebyid?id=${id}`);
}
// ---- Raw Material Category ↔ Brand Mapping APIs ----

export const getAllRawMaterialCategoryBrands = () => {
  return GET('/rawmaterialcategorybrand/getall');
};

export const getRawMaterialCategoryBrandById = (id) => {
  return GET('/rawmaterialcategorybrand/getbyid', { id });
};

export const getRawMaterialCategoryBrandsByCategoryId = (categoryId) => {
  return GET('/rawmaterialcategorybrand/getbycategoryid', { categoryId });
};

export const getRawMaterialCategoryBrandsByBrandId = (brandId) => {
  return GET('/rawmaterialcategorybrand/getbybrandid', { brandId });
};

export const assignBrandsToCategories = (payload) => {
  return POST('/rawmaterialcategorybrand/assign', payload);
};

export const deleteRawMaterialCategoryBrandById = (id) => {
  return DELETE('/rawmaterialcategorybrand/delete', { id });
};

// ---- Raw Material ↔ Brand (line-item brand selection) ----

/**
 * Brands mapped to a raw material, scoped to an outlet / sub-outlet so brands
 * restricted via Brand Restriction are excluded server-side.
 * GET /rawmaterialbrandmapping/getbyrawmaterial?rawMaterialId=&outletId=&subOutletId=
 */
export const getRawMaterialBrandsByScope = (rawMaterialId, outletId, subOutletId) => {
  const params = { rawMaterialId: Number(rawMaterialId) };
  if (outletId !== null && outletId !== undefined && outletId !== '' && Number(outletId) > 0) {
    params.outletId = Number(outletId);
  }
  if (subOutletId !== null && subOutletId !== undefined && subOutletId !== '' && Number(subOutletId) > 0) {
    params.subOutletId = Number(subOutletId);
  }
  return GET('/rawmaterialbrandmapping/getbyrawmaterial', params);
};

/** PUT /rawmaterialbrandmapping/set-default?rawMaterialId=&brandId= */
export const setDefaultRawMaterialBrand = (rawMaterialId, brandId) => {
  return PUT('/rawmaterialbrandmapping/set-default', null, {
    rawMaterialId: Number(rawMaterialId),
    brandId: Number(brandId),
  });
};

// ---- Vendor APIs ----

export const getAllVendors = () => {
  return GET('/vendor/get-all');
};

export const getAllActiveVendors = () => {
  return GET('/vendor/get-all-active');
};

export const getVendorsByOrganization = (organizationId) => {
  return GET(`/vendor/get-by-organization/${organizationId}`);
};

export const getVendorsPaginated = (params = {}) => {
  const queryParams = { ...params };
  const resolvedSize = queryParams.size ?? queryParams.pageSize;
  if (resolvedSize != null) {
    queryParams.size = resolvedSize;
    queryParams.pageSize = resolvedSize;
  }
  if (queryParams.status === '' || queryParams.status === null || queryParams.status === undefined) {
    delete queryParams.status;
  }
  if (queryParams.isActive === '' || queryParams.isActive === null || queryParams.isActive === undefined) {
    delete queryParams.isActive;
  }
  return GET('/vendor/get-paginated', queryParams);
};

export const getVendorById = (id) => {
  return GET(`/vendor/get/${id}`);
};

export const saveVendor = (payload) => {
  return POST('/vendor/save', payload, { skipGlobalToast: true });
};

export const updateVendor = (payload, vendorId) => {
  const id = vendorId ?? (payload instanceof FormData ? undefined : payload?.id);
  return PUT(
    '/vendor/update',
    payload,
    id != null ? { id } : undefined,
    { skipGlobalToast: true }
  );
};

export const deleteVendorById = (id) => {
  return DELETE(`/vendor/delete/${id}`);
};

export const updateVendorApprovalStatus = async (
  id,
  { approvedBy, status, remarks, isActive } = {}
) => {
  const numericId = Number(id);
  const trimmedRemarks = typeof remarks === 'string' ? remarks.trim() : '';
  const body = {
    id: numericId,
    approvedBy: approvedBy != null && approvedBy !== '' ? Number(approvedBy) : null,
    ...(status != null && status !== '' ? { status } : {}),
    ...(isActive !== undefined && isActive !== null ? { isActive: Boolean(isActive) } : {}),
    ...(trimmedRemarks ? { remarks: formatRemarks(trimmedRemarks) } : {}),
  };
  const config = { params: body, skipGlobalToast: true };
  try {
    return await PUT(`/vendor/approval-status/${numericId}`, body, body, { skipGlobalToast: true });
  } catch (err) {
    const httpStatus = err?.response?.status;
    if (httpStatus === 405) {
      try {
        return await POST(`/vendor/approval-status/${numericId}`, body, config);
      } catch (err2) {
        if (err2?.response?.status === 405) {
          return await axiosInstance.patch(`/vendor/approval-status/${numericId}`, body, config);
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const deleteKycById = (id) => {
  return DELETE('/kyc/deleteById', { id }, { skipGlobalToast: true });
};

export const deleteKycFileById = (fileId) => {
  return DELETE('/kyc/deleteFile', { fileId }, { skipGlobalToast: true });
};

// ---- Deductee Type APIs ----

export const getAllDeducteeTypes = () => {
  return GET('/deductee-type/get-all');
};

export const getAllActiveDeducteeTypes = () => {
  return GET('/deductee-type/get-all-active');
};

export const getDeducteeTypeById = (id) => {
  return GET(`/deductee-type/get/${id}`);
};

export const saveDeducteeType = (payload) => {
  return POST('/deductee-type/save', payload);
};

export const updateDeducteeType = (payload) => {
  return PUT('/deductee-type/update', payload, { id: payload.id });
};

export const deleteDeducteeTypeById = (id) => {
  return DELETE(`/deductee-type/delete/${id}`);
};

// ---- Vendor-Outlet Mapping APIs ----

export const assignVendorOutletMapping = (payload, config = {}) => {
  // payload: { outletIds: number[], username: string, vendorId: number }
  return POST('/vendor-outlet-mapping/assign', payload, config);
};

export const deleteVendorOutletMapping = (vendorId, outletId) => {
  return DELETE('/vendor-outlet-mapping/delete-by-vendor-and-outlet', {
    vendorId,
    outletId,
  });
};

export const deleteVendorOutletMappingByVendor = (vendorId) => {
  return DELETE(`/vendor-outlet-mapping/delete-by-vendor/${vendorId}`);
};

export const getAllVendorOutletMappings = () => {
  return GET('/vendor-outlet-mapping/get-all');
};

export const getVendorOutletMappingByVendorId = (vendorId) => {
  return GET(`/vendor-outlet-mapping/get-by-vendor/${vendorId}`);
};

//Row Material Sub Category API
export const saveOrUpdateRawMaterialSubCategory = (payload) => {
  return POST('/raw-material-sub-category', payload);
};

export const getAllRowMaterialSubCategory = () => {
  return GET('/raw-material-sub-category')
}
export const getRawMaterialSubCategoryById = (id) => {
  return GET(`/raw-material-sub-category/${id}`);
};
export const deleteRawMaterialSubCategoryById = (id) => {
  return DELETE(`/raw-material-sub-category/${id}`)
}
export const getAllSubCategoryByCategoryId = (id) => {
  return GET(`/raw-material-sub-category/category/${id}`)
}

// ---- Assign Asset APIs ----
// payload shape for create/update: { active, assetId, assignToId, companiesId, quantity }
// assignToId = employee id when assigning to an individual, 0/null when assigning to a company/outlet.
// companiesId = the organization (company/outlet) id the asset is being deployed to either way.

export const createAssignAsset = (payload) => {
  return POST('/assign-assets/create', payload);
};

export const getAssignAssetById = (id) => {
  return GET('/assign-assets/get', { id });
};

export const getAllAssignAssets = () => {
  return GET('/assign-assets/getall');
};

export const getAllActiveAssignAssets = () => {
  return GET('/assign-assets/getallactive');
};

export const getAllActiveAssignAssetsPaginated = (payload) => {
  return POST('/assign-assets/getallactive/page', payload);
};

export const updateAssignAsset = (payload) => {
  return PUT('/assign-assets/update', payload, { id: payload.id });
};

export const deleteAssignAsset = (id) => {
  return DELETE('/assign-assets/delete', { id });
};

export const transferAssignedAsset = (payload) => {
  return POST('/assign-assets/transfer', payload);
};

export const getAssetTransferHistory = (params = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params || {}).filter(
      ([, v]) => v !== '' && v !== null && v !== undefined && v !== 'ALL' && v !== 'All'
    )
  );
  return GET('/assign-assets/transfer-history', cleanParams);
};

const toCommaParam = (val) => {
  if (Array.isArray(val)) {
    const cleaned = val
      .map((v) => String(v ?? '').trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned.join(',') : undefined;
  }
  const str = val !== undefined && val !== null ? String(val).trim() : '';
  return str !== '' ? str : undefined;
};

export const getAssignedAssetsByOrgAndSubOutlet = (orgId, assetUnitLocationId = 0, filters = {}) => {
  const organizationIdParam = toCommaParam(orgId);
  const locationParam = toCommaParam(assetUnitLocationId);

  const params = {
    organizationId: organizationIdParam,
    assetUnitLocationId: locationParam ?? 0,
  };

  const brandIdParam = toCommaParam(filters?.brandId);
  const categoryIdParam = toCommaParam(filters?.categoryId);
  const custodianTypeParam = toCommaParam(filters?.custodianType);
  const custodianValueParam = toCommaParam(filters?.custodianValue);

  if (brandIdParam) params.brandId = brandIdParam;
  if (categoryIdParam) params.categoryId = categoryIdParam;
  if (custodianTypeParam && custodianValueParam) {
    params.custodianType = custodianTypeParam;
    params.custodianValue = custodianValueParam;
  }

  return GET('/assets/assigned-by-location', params);
}

const toPositiveNumberArray = (val) => {
  const arr = Array.isArray(val) ? val : val !== undefined && val !== null ? [val] : [];
  return Array.from(
    new Set(
      arr
        .map((v) => Number(v))
        .filter((n) => !Number.isNaN(n) && n > 0)
    )
  );
};

const toCleanStringArray = (val) => {
  const arr = Array.isArray(val) ? val : val !== undefined && val !== null ? [val] : [];
  return Array.from(
    new Set(
      arr
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
    )
  );
};

export const getAssignedAssetsByLocationsList = (payload = {}) => {
  const organizationIds = toPositiveNumberArray(payload.organizationIds);
  const assetUnitLocationIds = toPositiveNumberArray(payload.assetUnitLocationIds);
  const locationIds = toPositiveNumberArray(payload.locationIds);
  const subOutletIds = toPositiveNumberArray(payload.subOutletIds);
  const categoryIds = toPositiveNumberArray(payload.categoryIds);
  const brandIds = toPositiveNumberArray(payload.brandIds);
  const assetCategories = toCleanStringArray(payload.assetCategories);
  const brandNames = toCleanStringArray(payload.brandNames);

  const body = {
    ...(organizationIds.length > 0 ? { organizationIds } : {}),
    ...(assetUnitLocationIds.length > 0 ? { assetUnitLocationIds } : {}),
    ...(locationIds.length > 0 ? { locationIds } : {}),
    ...(subOutletIds.length > 0 ? { subOutletIds } : {}),
    ...(categoryIds.length > 0 ? { categoryIds } : {}),
    ...(brandIds.length > 0 ? { brandIds } : {}),
    ...(assetCategories.length > 0 ? { assetCategories } : {}),
    ...(brandNames.length > 0 ? { brandNames } : {}),
  };

  const custodianTypeStr = String(payload.custodianType ?? '').trim();
  const custodianValNum = Number(payload.custodianValue);
  const custodianIdNum = Number(payload.custodianId);

  if (custodianTypeStr) {
    body.custodianType = custodianTypeStr;
  }
  if (!Number.isNaN(custodianValNum) && custodianValNum > 0) {
    body.custodianValue = custodianValNum;
  }
  if (!Number.isNaN(custodianIdNum) && custodianIdNum > 0) {
    body.custodianId = custodianIdNum;
  }
  if (typeof payload.isPrinted === 'boolean') {
    body.isPrinted = payload.isPrinted;
  }

  return POST('/assets/assigned-by-locations-list', body, {
    skipGlobalLoader: true,
  });
};

// ---- HRMS User APIs ----
export const getHrmsUsersPaginated = (params = {}, search = '') => {
  let finalParams = typeof params === 'object' && params !== null ? { ...params } : {};
  if (search && !finalParams.search) {
    finalParams.search = search;
  }
  return GET('/hrms-users/getall/page', finalParams);
};
export const getAssignmentsByAssetId = (ids, config = {}) => {
  if (!ids || (Array.isArray(ids) && ids.length === 0)) {
    return Promise.resolve({ data: { data: [] } });
  }
  const idArray = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (idArray.length === 0) {
    return Promise.resolve({ data: { data: [] } });
  }
  const idsParam = idArray.join(',');

  return GET('/assets/assignments', { ids: idsParam }, config);
};

// ---- Purchase Requisition APIs ----

export const createPurchaseRequisition = (payload) => {
  return POST('/purchase-requisitions/add', payload);
};

export const getPurchaseRequisitionById = (id) => {
  return GET('/purchase-requisitions/getbyid', { id });
};

export const getPurchaseRequisitionsByOutlet = (outletId, status, page, size, search, sortBy, direction) => {
  let params = {};
  if (typeof outletId === 'object' && !Array.isArray(outletId) && outletId !== null) {
    params = { ...outletId };
  } else {
    if (outletId !== undefined && outletId !== null && outletId !== 'ALL') {
      params.outletId = outletId;
    }
    if (status) params.status = status;
    if (page !== undefined && page !== null) params.page = page;
    if (size !== undefined && size !== null) params.size = size;
    if (search) params.search = search;
    if (sortBy) params.sortBy = sortBy;
    if (direction) params.direction = direction;
  }
  if (Array.isArray(params.outletId)) {
    params.outletId = params.outletId.join(',');
  }
  if (!params.sortBy) params.sortBy = 'createdAt';
  if (!params.direction) params.direction = 'DESC';
  return GET('/purchase-requisitions/getbyoutlet', params);
};

export const getPurchaseRequisitionsByStatus = (status) => {
  return GET('/purchase-requisitions/getbystatus', { status });
};

export const updatePurchaseRequisition = (id, payload) => {
  return PUT(`/purchase-requisitions/update/${id}`, payload);
};

export const updatePurchaseRequisitionStatus = (id, payload) => {
  return axiosInstance.patch(`/purchase-requisitions/updatestatus/${id}`, payload);
};

export const getChildrenByParentId = (parentId) => {
  return GET(`/organization/children/${parentId}`);
};

export const deletePurchaseRequisition = (id, params = {}) => {
  const queryParams = typeof params === 'object' && params !== null ? params : { userId: params, actionBy: params };
  return DELETE(`/purchase-requisitions/${id}`, queryParams);
};

// ---- Audit Log APIs ----
// GET /api/audit-logs?moduleId=&moduleName=&subModuleId=
// moduleId: id of the record being viewed (e.g. the PR id)
// moduleName: fixed string per module, e.g. "PURCHASE_REQUISITION"
// subModuleId: optional, omit when not applicable
export const getAuditLogs = (moduleId, moduleName, subModuleId) => {
  return GET('/audit-logs', { moduleId, moduleName, subModuleId });
};

// ---- Purchase Order APIs ----

export const createPurchaseOrder = (payload) => {
  return POST('/purchase-orders/add', payload);
};

export const deletePurchaseOrder = (id, params = {}) => {
  const queryParams = typeof params === 'object' && params !== null ? params : { userId: params, actionBy: params };
  return DELETE(`/purchase-orders/delete/${id}`, queryParams);
};

export const filterPurchaseOrdersByDates = (payload) => {
  return POST('/purchase-orders/filter-by-dates', payload);
};

export const filterPurchaseOrdersByDatesAll = (payload) => {
  return POST('/purchase-orders/filter-by-dates-all', payload);
};

export const getPurchaseOrderById = (id) => {
  return GET('/purchase-orders/getbyid', { id });
};

export const getPOByIdAndOpenItem = (payload) => {
  let raw = payload;
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.ids !== undefined) {
    raw = raw.ids;
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.id !== undefined) {
    raw = raw.id;
  }

  const ids = Array.isArray(raw)
    ? raw.map(Number).filter((n) => !isNaN(n))
    : (typeof raw === 'string' && raw.includes(',')
      ? raw.split(',').map((s) => Number(s.trim())).filter((n) => !isNaN(n))
      : (raw !== undefined && raw !== null && raw !== '' ? [Number(raw)].filter((n) => !isNaN(n)) : []));

  return POST('/purchase-orders/getbyidopenitems', ids, {
    skipGlobalToast: true,
  });
};

export const getPOByIdAndOpenItems = getPOByIdAndOpenItem;
export const getPOByidandopenitems = getPOByIdAndOpenItem;

export const getPurchaseOrdersByOutlet = (outletId, status, page, size, search, sortBy, direction) => {
  let params = {};
  if (typeof outletId === 'object' && !Array.isArray(outletId) && outletId !== null) {
    params = { ...outletId };
  } else {
    if (outletId !== undefined && outletId !== null && outletId !== 'ALL' && outletId !== 0) {
      params.outletId = outletId;
    }
    if (status) params.status = status;
    if (page !== undefined && page !== null) params.page = page;
    if (size !== undefined && size !== null) params.size = size;
    if (search) params.search = search;
    if (sortBy) params.sortBy = sortBy;
    if (direction) params.direction = direction;
  }
  if (Array.isArray(params.outletId)) {
    params.outletId = params.outletId.join(',');
  } else if (params.outletId === 'ALL' || params.outletId === 0 || params.outletId === '0') {
    delete params.outletId;
  }
  if (!params.sortBy) params.sortBy = 'createdAt';
  if (!params.direction) params.direction = 'DESC';
  return GET('/purchase-orders/getbyoutlet', params);
};

export const getPurchaseOrdersByStatuses = (payload) => {
  return POST('/purchase-orders/getbystatuses', payload);
};

export const getPurchaseOrdersByCreatedBy = (userId) => {
  return GET('/purchase-orders/getbyuser', { userId });
};

export const getPurchaseOrdersByVendors = (payload) => {
  return POST('/purchase-orders/getbyvendors', payload);
};

export const getPurchaseOrderL1Report = (payload) => {
  return POST('/purchase-orders/l1-report', payload);
};

export const updatePurchaseOrder = (id, payload) => {
  return PUT(`/purchase-orders/update/${id}`, payload);
};

export const updatePurchaseOrderStatus = (id, payload) => {
  return axiosInstance.patch(
    `/purchase-orders/updatestatus/${id}`,
    payload
  );
};

export const closePurchaseOrder = (id, payload) => {
  return POST(`/purchase-orders/close/${id}`, payload);
};

export const closePO = closePurchaseOrder;

// ---- Raw Material Vendor Price Configuration APIs ----

export const getActiveVendorPriceConfigsByDate = (payload) => {
  return POST('/raw-material-vendor-price/get-by-date', payload);
};

export const getVendorPriceConfigsByVendorId = (id) => {
  return GET(`/raw-material-vendor-price/get-by-vendor/${id}`);
};

// ---- GRN (Goods Received Note) APIs ----

export const createGrn = (payload) => {
  return POST('/grn/add', payload);
};

export const createGRN = createGrn;

export const getGrnById = (id) => {
  return GET(`/grn/${id}`);
};

export const getAllGrns = () => {
  return GET('/grn/getall');
};

export const getGrnByOutletOrStatus = (outletId, status, page, size) => {
  let params = {};
  if (typeof outletId === 'object' && !Array.isArray(outletId) && outletId !== null) {
    params = { ...outletId };
  } else {
    if (outletId !== undefined && outletId !== 'ALL' && outletId !== null && outletId !== 0) {
      params.outletId = outletId;
    }
    if (status && status !== 'ALL') {
      params.status = status;
    }
    if (page !== undefined && page !== null) params.page = page;
    if (size !== undefined && size !== null) params.size = size;
  }
  if (Array.isArray(params.outletId)) {
    params.outletId = params.outletId.join(',');
  }
  return GET('/grn/getbyoutletorstatus', params);
};

export const getPOsByOutlet = (outletId, status, page, size, search, sortBy, direction) => {
  return getPurchaseOrdersByOutlet(outletId, status, page, size, search, sortBy, direction);
};

// ---- GRN Detail / Return & Replacement APIs ----

export const getGrnDetailById = (id) => {
  return GET(`/grn-details/${id}`);
};

export const getGrnDetailsById = getGrnDetailById;

export const getAllGrnDetailsByStatus = (statusOrParams, outletId, page, size, sortBy, direction) => {
  let params = {};
  if (typeof statusOrParams === 'object' && statusOrParams !== null && !Array.isArray(statusOrParams)) {
    params = { ...statusOrParams };
  } else {
    if (statusOrParams && statusOrParams !== 'ALL' && statusOrParams !== 'All Status') {
      params.status = statusOrParams;
    }
    if (outletId !== undefined && outletId !== 'ALL' && outletId !== null && outletId !== 0 && outletId !== '') {
      params.outletId = outletId;
    }
    if (page !== undefined && page !== null) {
      params.page = page;
    }
    if (size !== undefined && size !== null) {
      params.size = size;
    }
    if (sortBy) {
      params.sortBy = sortBy;
    }
    if (direction) {
      params.direction = direction;
    }
  }

  // Clean empty or invalid params
  if (params.status === 'ALL' || params.status === 'All Status' || params.status === '' || !params.status) {
    delete params.status;
  }
  if (params.outletId === 'ALL' || params.outletId === 0 || params.outletId === null || params.outletId === undefined || params.outletId === '') {
    delete params.outletId;
  }

  return GET('/grn-details/getallbystatus', params);
};

export const getGrnDetailsByStatus = getAllGrnDetailsByStatus;

// ---- Report Export APIs ----

export const exportReport = (payload) => {
  return POST('/reports/export', payload, {
    skipGlobalToast: true,
  });
};


//Assets-Maintenance APIs
export const getAllAssetsMaintenance = () => {
  return GET('/asset-maintenance/getall');
}
export const getAssetMaintenanceById = (id) => {
  return GET(`/asset-maintenance/get?id=${id}`)
}
export const createAssetMaintenance = (payload) => {
  return POST('/asset-maintenance/create', payload);
}
export const updateAssetMaintenance = (id, payload) => {
  return PUT(`/asset-maintenance/update?id=${id}`, payload);
}
export const deleteAssetMaintenanceById = (id) => {
  return DELETE(`/asset-maintenance/delete?id=${id}`);
}
export const getAllAssetsMaintenancePaginated = (page = 0, size = 10) => {
  return GET(`/asset-maintenance/getall/page?page=${page}&size=${size}`);
};
export const getAssetsMaintenanceByStatus = (status) => {
  return GET(`/asset-maintenance/getbystatus?status=${status}`);
}
export const getByMaintenanceDateRangeAndStatus = (fromDate, toDate, status) => {
  return GET(`/asset-maintenance/getbymaintenancedaterangeandstatus?fromDate=${fromDate}&toDate=${toDate}${status && status !== "All Records" ? `&status=${status}` : ""}`);
}

//Assets - Disposal APIs
export const getAllAssetsDisposal = (page = 0, size = 10) => {
  return GET(`/asset-disposal/getall/page?page=${page}&size=${size}`);
}
export const getAssetDisposalById = (id) => {
  return GET(`/asset-disposal/get?id=${id}`);
}
export const createAssetDisposal = (payload) => {
  return POST('/asset-disposal/create', payload);
}
export const updateAssetDisposal = (id, payload) => {
  return PUT(`/asset-disposal/update?id=${id}`, payload);
}
export const deleteAssetDisposalById = (id) => {
  return DELETE(`/asset-disposal/delete?id=${id}`);
}

// ---- Stock Transfer APIs ----
export const STOCK_TRANSFER_ITEM_TYPE_KEYS = [
  'RAW_MATERIAL',
  'ASSET',
  'SEMI_FINISHED',
  'PACKAGING',
  'KITCHEN_CONSUMABLE',
  'MENU_ITEM',
  'FINISHED_FOOD',
];

export const STOCK_TRANSFER_REFERENCE_TYPES = [
  'PRODUCTION_PLAN',
  'LEFTOVER_TRANSFER',
  'GENERAL',
];

/**
 * Normalize an itemType input into one of the canonical ITEM_TYPE enum keys,
 * returning undefined for empty/ALL/unknown values.
 */
export const normalizeStockTransferItemType = (value) => {
  if (value === null || value === undefined) return undefined;
  const normalized = String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (!normalized || normalized === 'ALL') return undefined;
  return STOCK_TRANSFER_ITEM_TYPE_KEYS.includes(normalized) ? normalized : undefined;
};

/**
 * Normalize a referenceType input into one of the canonical StockTransferReferenceType keys,
 * returning undefined for empty/unknown values.
 */
export const normalizeStockTransferReferenceType = (value) => {
  if (value === null || value === undefined) return undefined;
  const normalized = String(value)
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (!normalized) return undefined;
  return STOCK_TRANSFER_REFERENCE_TYPES.includes(normalized) ? normalized : undefined;
};

export const getTransferById = (id) => {
  return GET(`/stock-transfer/${id}`);
};

export const getBatchFlow = (params = {}) => {
  const cleanParams = { ...params };
  cleanParams.itemType = normalizeStockTransferItemType(cleanParams.itemType) || 'RAW_MATERIAL';
  cleanParams.showFullConsumed = Boolean(cleanParams.showFullConsumed);
  return GET('/stock-transfer/batch-flow', cleanParams);
};

export const getTransferItemBatchFlow = (transferItemId) => {
  return GET(`/stock-transfer/batch-flow/${transferItemId}`);
};

export const getBatchLayers = (itemId) => {
  return GET(`/stock-transfer/batch-layers/${itemId}`);
};

export const dispatchTransfer = (id, payload = {}) => {
  return POST(`/stock-transfer/dispatch/${id}`, payload);
};

export const deleteDraftTransfer = (id) => {
  return DELETE(`/stock-transfer/draft/${id}`);
};

export const getTransferList = (params = {}) => {
  const cleanParams = { ...params };
  if (cleanParams.itemType !== undefined) {
    const normalizedItemType = normalizeStockTransferItemType(cleanParams.itemType);
    if (normalizedItemType) {
      cleanParams.itemType = normalizedItemType;
    } else {
      delete cleanParams.itemType;
    }
  }
  if (cleanParams.referenceType !== undefined) {
    const normalizedRefType = normalizeStockTransferReferenceType(cleanParams.referenceType);
    if (normalizedRefType) {
      cleanParams.referenceType = normalizedRefType;
    } else {
      delete cleanParams.referenceType;
    }
  }
  if (
    cleanParams.originatingMealTypeId === '' ||
    cleanParams.originatingMealTypeId === null ||
    cleanParams.originatingMealTypeId === undefined ||
    String(cleanParams.originatingMealTypeId).toUpperCase() === 'ALL'
  ) {
    delete cleanParams.originatingMealTypeId;
  } else {
    const parsedMealId = Number(cleanParams.originatingMealTypeId);
    if (Number.isFinite(parsedMealId) && parsedMealId > 0) {
      cleanParams.originatingMealTypeId = parsedMealId;
    } else {
      delete cleanParams.originatingMealTypeId;
    }
  }
  const resolvedSize = cleanParams.size ?? cleanParams.pageSize;
  if (resolvedSize !== undefined && resolvedSize !== null && resolvedSize !== '') {
    const parsedSize = Number(resolvedSize);
    if (Number.isFinite(parsedSize) && parsedSize > 0) {
      cleanParams.size = parsedSize;
      cleanParams.pageSize = parsedSize;
    }
  }
  return GET('/stock-transfer/list', cleanParams);
};

export const previewFifoTransfer = (params) => {
  if (typeof params === 'number' || typeof params === 'string') {
    return GET('/stock-transfer/preview-fifo', { itemId: Number(params) });
  }
  return GET('/stock-transfer/preview-fifo', params);
};

export const receiveTransfer = (id, payload) => {
  return POST(`/stock-transfer/receive/${id}`, payload);
};

export const approveTransfer = (id, userId) => {
  const currentUserId = userId || (typeof localStorage !== 'undefined' ? localStorage.getItem('userId') : null);
  const params = typeof currentUserId === 'object' ? currentUserId : currentUserId ? { userId: currentUserId } : {};
  return POST(`/stock-transfer/approve/${id}`, null, { params });
};

export const rejectTransfer = (id, payload = {}) => {
  const body =
    typeof payload === 'object' && payload !== null
      ? { id: Number(id), ...payload }
      : { id: Number(id), reason: payload };
  const currentUserId = body.userId || (typeof localStorage !== 'undefined' ? localStorage.getItem('userId') : null);
  const params = currentUserId ? { userId: currentUserId } : {};
  return POST(`/stock-transfer/reject/${id}`, body, { params });
};

export const saveTransfer = (payload) => {
  return POST('/stock-transfer/save', payload);
};

export const updateDraftTransfer = (id, payload) => {
  return PUT(`/stock-transfer/update/${id}`, payload);
};
export const updateTransfer = updateDraftTransfer;

export const resolveTransferDiscrepancy = (id, payload) => {
  return POST(`/stock-transfer/resolve-discrepancy/${id}`, payload);
};

// ---- Stock Adjustment APIs ----
export const getAdjustmentById = (id) => {
  return GET(`/stock-adjustment/${id}`);
};

export const cancelAdjustment = (id, params = {}) => {
  const queryParams = typeof params === 'object' ? params : params ? { userId: params } : {};
  const data = typeof params === 'object' ? params : null;
  return POST(`/stock-adjustment/cancel/${id}`, data, { params: queryParams });
};

export const getAdjustmentList = (params = {}) => {
  return GET('/stock-adjustment/list', params);
};

export const postBulkAdjustment = (payload) => {
  return POST('/stock-adjustment/post-bulk', payload);
};

export const postAdjustment = (id, userId) => {
  const params = typeof userId === 'object' ? userId : userId ? { userId } : {};
  return POST(`/stock-adjustment/post/${id}`, null, { params });
};

export const saveAdjustment = (payload) => {
  return POST('/stock-adjustment/save', payload);
};

// ---- Current Stock APIs ----
export const getCurrentStockListGet = (params = {}) => {
  const queryParams = { ...params };
  ['itemIds', 'categoryIds'].forEach((listKey) => {
    if (Array.isArray(queryParams[listKey])) {
      const normalized = queryParams[listKey]
        .map((v) => String(v ?? '').trim())
        .filter((v) => v !== '');
      if (normalized.length > 0) {
        queryParams[listKey] = normalized.join(',');
      } else {
        delete queryParams[listKey];
      }
    }
  });
  Object.keys(queryParams).forEach((key) => {
    if (queryParams[key] === undefined || queryParams[key] === null || queryParams[key] === '') {
      delete queryParams[key];
    }
  });
  return GET('/current-stock/list', queryParams);
};

// Brand-wise current stock. brandId > 0 = that brand, brandId = 0 = "Without Brand" stock only.
export const getCurrentStockBrandWise = (params = {}) => {
  const queryParams = { ...params };
  if (Array.isArray(queryParams.itemIds)) {
    queryParams.itemIds = queryParams.itemIds.join(',');
  }
  Object.keys(queryParams).forEach((key) => {
    if (queryParams[key] === undefined || queryParams[key] === null || queryParams[key] === '') {
      delete queryParams[key];
    }
  });
  return GET('/current-stock/brand-wise', queryParams);
};


// ---- OPB Stock Api's ----
export const saveOpb = (payload, userId) => {
  return POST(`/stock-opb/save?userId=${userId}`, payload);
}
export const getOpbList = (params) => {
  return GET('/stock-opb/list', params);
}
export const getOpbById = (id) => {
  return GET(`/stock-opb/${id}`);
};

//Purchase Invoice API
export const getEligibleGrns = ({ outletId, organizationId, vendorId } = {}) => {
  const params = {};
  const targetOutletId = outletId !== undefined && outletId !== null && outletId !== '' ? outletId : organizationId;

  if (targetOutletId !== undefined && targetOutletId !== null && targetOutletId !== '') {
    params.outletId = targetOutletId;
  }
  if (vendorId !== undefined && vendorId !== null && vendorId !== '') {
    params.vendorId = vendorId;
  }

  return GET('/purchase-invoice/eligible-grns', params);
}
export const getEligibleGrnDetails = (grnIds) => {
  const idsParam = Array.isArray(grnIds) ? grnIds.join(',') : grnIds;
  return GET(`/purchase-invoice/eligible-grns/${encodeURIComponent(idsParam)}`);
};
export const createPurchaseInvoice = (payload) => {
  return POST('/purchase-invoice/create', payload);
}
export const getPurchaseInvoices = (params) => {
  return GET('/purchase-invoice/getall', params);
}
export const getInvoiceById = (id) => {
  return GET(`/purchase-invoice/${id}`);
}
export const updatePurchaseInvoice = (id, payload) => {
  return PUT(`/purchase-invoice/update/${id}`, payload);
}
export const updatePurchaseInvoiceStatus = (id, status, userId) => {
  return POST(`/purchase-invoice/status/${id}`, null, { params: { status, userId } });
}

// ---- Stock Ledger APIs ----
export const getLedgerList = (params = {}) => {
  const queryParams = { ...params };
  Object.keys(queryParams).forEach((key) => {
    const val = queryParams[key];
    if (
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0)
    ) {
      delete queryParams[key];
    } else if (Array.isArray(val)) {
      const normalized = val
        .map((v) => String(v ?? '').trim())
        .filter((v) => v !== '');
      if (normalized.length === 0) {
        delete queryParams[key];
      } else {
        queryParams[key] = normalized.join(',');
      }
    }
  });
  return GET('/stock-ledger/list', queryParams);
};

export const getLedgerListFiltered = (payload = {}) => {
  return POST('/stock-ledger/filter-list', payload);
};

export const getLedgerById = (id) => {
  return GET(`/stock-ledger/${id}`);
};

//Barcode list API
export const listBatchesForBarcode = (payload, pageParams = {}) => {
  return POST('/stock-batch/list-for-barcode', payload, {
    params: {
      page: pageParams.pageNo ?? 0,
      size: pageParams.pageSize ?? 10,
    },
  });
}
export const generateBarcodeForBatch = (payload) => {
  return POST('/reports/generateBarcodeForBatch', payload);
};
export const getStockDetailsByBatchNumber = (batchNumber) => {
  return GET(`/stock-batch/details-by-batch-number?batchNumber=${batchNumber}`);
};

// Kitchen Menu Item API
export const addKitchenMenuItem = (data) => {
  return axiosInstance.post('/kitchenmenuitems/add', data);
};

export const getAllKitchenMenuItem = (params) => {
  return axiosInstance.get('/kitchenmenuitems/getall', {
    params,
  });
};

export const getKitchenMenuItemsByFilter = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    const val = cleanParams[key];
    if (val === undefined || val === null || val === '') {
      delete cleanParams[key];
    }
  });
  return GET('/kitchenmenuitems/getallbyfilter', cleanParams);
};

export const getKitchenMenuItemById = (id) => {
  return GET(`/kitchenmenuitems/getbyid?id=${id}`);
};

export const updateKitchenMenuItem = (data) => {
  return axiosInstance.put('/kitchenmenuitems/update', data);
};

export const deleteKitchenMenuItemById = (id) => {
  return DELETE(`/kitchenmenuitems/deletebyid?id=${id}`);
};

export const getAllExistingItems = (isCaptainRecipe = false) => {
  return GET('/kitchenmenuitems/getallexistingitems', { isCaptainRecipe });
};

export const updateKitchenMenuItemStatus = (id, isActive) => {
  return PUT(`/kitchenmenuitems/updatestatus?id=${id}&isActive=${isActive}`);
};

export const updateKitchenMenuItemCategory = (data) => {
  return axiosInstance.put('/kitchenmenuitems/updatemenuitemcategory', data);
};

export const updateKitchenMenuItemSubCategory = (data) => {
  return axiosInstance.put('/kitchenmenuitems/updatemenusubcategory', data);
};

export const deleteKitchenMenuItemRawMaterialById = (ids) => {
  return axiosInstance.delete('/kitchenmenuitems/deleteitemrawmaterialbyid', {
    data: { id: ids },
  });
};

export const getKitchenMenuItemRawMaterialByMenuId = (menuItemId, isSync) => {
  return GET('/kitchenmenuitems/getmenuitemrawmaterialbymenuid', { menuItemId, isSync });
};
export const getMenuItemRawMaterialByMenuIdAndOrgId = (menuItemId, orgId, isSync = true) => {
  return GET(
    `/kitchenmenuitems/getmenuitemrawmaterialbymenuidandorgid?isSync=${isSync}&menuItemId=${menuItemId}&org_id=${orgId}`
  );
};
export const getKitchenMenuItemCaptainReceipeByMenuIdAndOrgId = (menuItemId, orgId, isSync = true) => {
  return GET(
    `/kitchenmenuitems/getmenuitemcaptainreceipebymenuidandorgid?isSync=${isSync}&menuItemId=${menuItemId}&org_id=${orgId}`
  );
};
export const getItemRawMaterialByRawMaterial = (rawMaterialId) => {
  return GET('/kitchenmenuitems/getitemrawmaterialbyrawmaterial', { rawMaterialId });
};

export const syncAllKitchenItemRawMaterialRate = () => {
  return GET('/kitchenmenuitems/syncallitemrawmaterialrate');
};

export const getKitchenMenuItemCaptainReceipeByMenuId = (menuItemId, isSync) => {
  return GET('/kitchenmenuitems/getmenuitemcaptainreceipebymenuid', { menuItemId, isSync });
};

export const syncAllKitchenCaptainReceipeRate = () => {
  return GET('/kitchenmenuitems/syncallcaptainreceiperate');
};

//Recipe API
export const getAllRecipesByFilter = ({ page = 1, size = 10, orgId, menuItemId, itemName, categoryId, menuCatId } = {}) => {
  const params = {
    page: Number(page) || 1,
    size: Number(size) || 10,
  };

  if (orgId !== null && orgId !== undefined && orgId !== '' && Number.isFinite(Number(orgId))) {
    params.orgId = Number(orgId);
  }

  if (menuItemId !== null && menuItemId !== undefined && menuItemId !== '' && Number.isFinite(Number(menuItemId))) {
    params.menuItemId = Number(menuItemId);
  }

  if (itemName !== null && itemName !== undefined && String(itemName).trim() !== '') {
    params.itemName = String(itemName).trim();
  }

  const catVal = menuCatId ?? categoryId;
  if (catVal !== null && catVal !== undefined && catVal !== '' && Number.isFinite(Number(catVal))) {
    params.menuCatId = Number(catVal);
  }

  return GET("/kitchenmenuitemrawmaterial/getallrecepiesbyfilter", params);
};

export const createKitchenMenuItemRecipe = (payload) => {
  return POST("/kitchenmenuitemrawmaterial/create", payload);
};

export const getKitchenMenuItemRecipe = ({ menuItemId, orgId, subOutletId } = {}) => {
  const params = {};
  if (menuItemId !== null && menuItemId !== undefined && menuItemId !== '' && Number.isFinite(Number(menuItemId))) {
    params.menuItemId = Number(menuItemId);
  }

  if (orgId !== null && orgId !== undefined && orgId !== '' && Number.isFinite(Number(orgId))) {
    params.orgId = Number(orgId);
  }

  if (subOutletId !== null && subOutletId !== undefined && subOutletId !== '' && Number.isFinite(Number(subOutletId))) {
    params.subOutletId = Number(subOutletId);
  }

  return GET("/kitchenmenuitemrawmaterial/get", params);
};

export const updateKitchenMenuItemRecipe = (payload) => {
  return PUT("/kitchenmenuitemrawmaterial/update", payload);
};
export const deleteKitchenMenuItemRecipe = ({ menuItemId, orgId, subOutletId } = {}) => {
  const params = {
    menuItemId: Number(menuItemId),
    orgId: Number(orgId),
  };

  if (subOutletId !== null && subOutletId !== undefined && subOutletId !== '') {
    params.subOutletId = Number(subOutletId);
  }

  return DELETE("/kitchenmenuitemrawmaterial/delete", params);
};

export const getRawMaterialByType = (rawMaterialCatTypeId) => {
  return GET(`/rawmaterial/getRawMaterialByType?rawMaterialCatTypeId=${rawMaterialCatTypeId}`);
};

//Kitchen-captain Recipe API
export const addKitchenCaptainReceipeMaster = (data) => {
  return axiosInstance.post('/kitchen-captain-receipe-master/add-update', data);
};
export const deleteKitchenCaptainReceipeById = (id) => {
  return axiosInstance.delete(`/kitchen-captain-receipe-master/deletebyid?id=${id}`);
};
export const getAllKitchenCaptainReceipeByOrgId = (orgId, status) => {
  const params = { orgId };
  if (typeof status === 'boolean') {
    params.status = status;
  }
  return GET('/kitchen-captain-receipe-master/getallbyorgid', params);
};
export const getKitchenCaptainReceipeById = (id) => {
  return GET('/kitchen-captain-receipe-master/getbyid', { id });
};
export const getKitchenCaptainReceipeByIdAndOrg = (id, orgId) => {
  return GET('/kitchen-captain-receipe-master/getbyidandorg', { id, org_id: orgId, orgId });
};
export const syncAllCaptainReceipeRawMaterial = () => {
  return GET('/kitchen-captain-receipe-master/syncallcaptainreceiperawmaterial');
};
export const updateKitchenCaptainReceipeStatusById = (id, status) => {
  return PUT(`/kitchen-captain-receipe-master/updatestatusbyid?id=${id}&status=${status}`);
};

//Kitchen Menu Category APIs
export const getAllKitchenMenuCategory = (params = {}) => {
  return GET('/kitchenmenucategory/getall', params);
};

export const getKitchenMenuCategoryById = (id) => {
  return GET('/kitchenmenucategory/getid', { id });
};

export const addKitchenMenuCategory = (formData) => {
  return axiosInstance.post('/kitchenmenucategory/add', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const updateKitchenMenuCategory = (formData) => {
  return axiosInstance.put('/kitchenmenucategory/update', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const deleteKitchenMenuCategoryById = (id) => {
  return DELETE('/kitchenmenucategory/deletebyid', { id });
};

export const updateKitchenMenuCategoryStatus = ({ id, isActive }) => {
  return PUT(`/kitchenmenucategory/updatestatus?id=${id}&isActive=${isActive}`);
};

//Per Person MenuItem Consumption APIs
export const getConsumptionConfigList = (params) => {
  return GET('/kitchen-menu-item-per-person-consumption/get-config', params);
};

export const getConsumptionConfigById = (id) => {
  return GET(`/kitchen-menu-item-per-person-consumption/${id}`);
};

export const saveOrUpdateConsumptionConfig = (payload) => {
  return POST('/kitchen-menu-item-per-person-consumption/save-or-update', payload);
};

export const deleteConsumptionConfigById = (id) => {
  return DELETE(`/kitchen-menu-item-per-person-consumption/delete/${id}`);
};

// === Brand Unit Mapping API Endpoints ===
export const createBrandMapping = (data) => {
  return POST('/brand-mapping/create', data);
}
export const getAllBrandMappings = () => {
  return GET('/brand-mapping/getall');
}
export const deleteBrandMappingById = (id) => {
  return DELETE('/brand-mapping/delete', { id });
}
export const getBrandMappingByOutlet = (outletId) => {
  return GET('/brand-mapping/getbyoutlet', { outletId });
}
export const getBrandMappingBySubOutlet = (outletId, subOutletId) => {
  return GET('/brand-mapping/getbysuboutlet', { outletId, subOutletId });
}
export const deleteBrandMappingByOutletAndSubOutlet = (outletId, subOutletId) => {
  return DELETE(`/brand-mapping/deletebyoutletidandsuboutletid?outletId=${outletId}&subOutletId=${subOutletId}`);
}
//Master Report export API
export const exportMasterTableReport = (payload) => {
  return POST('/master-reports/export', payload, {
    skipGlobalToast: true,
  });
};
//Asset Location Master API
export const getAssetUnitLocationById = (id) => {
  return GET('/asset-unit-locations/get', { id });
};
export const getAllAssetUnitLocations = () => {
  return GET('/asset-unit-locations/getall');
};

export const getAllActiveAssetUnitLocations = () => {
  return GET('/asset-unit-locations/getallactive');
};

export const getAllActiveAssetUnitLocationsPaginated = (page = 0, size = 10) => {
  return GET('/asset-unit-locations/getallactive/page', { page, size });
};

export const getAssetUnitLocationsByOrganization = (organizationId) => {
  return GET('/asset-unit-locations/getbyorganization', { organizationId });
};

export const createAssetUnitLocation = (data) => {
  return POST('/asset-unit-locations/create', data);
};

export const updateAssetUnitLocation = (id, data) => {
  return PUT(`/asset-unit-locations/update?id=${id}`, data);
};

export const deleteAssetUnitLocationById = (id) => {
  return DELETE(`/asset-unit-locations/delete?id=${id}`);
};
export const getUnassignedAssets = () => {
  return GET("/assets/unassigned");
};
//Assets QR 
export const createAssetQrBulk = (payload) => {
  return POST('/asset-qr/addall', payload);
};
export const getAssetQrByUuid = (uuid) => {
  return GET(`/asset-qr/uuid/${uuid}`);
};
// Asset Audit Endpoints
export const getAllAssetAuditEventsPaginated = (params, config = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  return GET(`/asset-audit/getall/page?${queryParams}`, undefined, config);
};

export const getAssetAuditEventById = (id) => {
  return GET(`/asset-audit/get?id=${id}`);
};

export const updateAssetAuditStatus = (id, data) => {
  return PUT(`/asset-audit/update-status?id=${id}`, data);
};

export const getAssetAuditReport = (params) => {
  const queryParams = params ? `?${new URLSearchParams(params).toString()}` : '';
  return GET(`/asset-audit/report${queryParams}`);
};
export const createAssetAuditEvent = (payload) => {
  return POST('/asset-audit/create', payload);
};
export const updateAssetAuditEvent = (id, payload) => {
  return PUT(`/asset-audit/update?id=${id}`, payload);
};
export const scanAssetAuditQr = (payload) => {
  return POST('/asset-audit/scan', payload);
};
export const manualScanAssetAudit = (payload) => {
  return POST('/asset-audit/manual-scan', payload);
};
export const reconcileAssetAudit = (payload) => {
  return POST('/asset-audit/reconcile', payload);
};
export const deleteAssetAuditDiscrepancy = (discrepancyId) => {
  return DELETE(`/asset-audit/reconcile/${discrepancyId}`);
};
export const submitAssetAudit = (payload) => {
  return POST('/asset-audit/submit', payload);
};
export const approveAssetAudit = (payload) => {
  return POST('/asset-audit/approve', payload);
};
export const rejectAssetAudit = (payload) => {
  return POST('/asset-audit/reject', payload);
};
export const getScanReportById = (id) => {
  return GET(`/asset-audit/report?id=${id}`);
};
export const getAllAssetAuditEvents = (params) => {
  return GET('/asset-audit/getall', params);
};
export const getUnscannedAssetAuditItems = (auditEventId, id = '') => {
  return GET('/asset-audit/unscanned', { id, auditEventId }, { skipGlobalToast: true });
};

// Meal Type API
export const getAllMealTypes = () => {
  return GET(`/meal-type/get-all`);
};

export const getMealTypeById = (id) => {
  return GET(`/meal-type/get/${id}`);
};

export const saveOrUpdateMealType = (payload) => {
  return POST('/meal-type/save', payload);
};

export const deleteMealType = (id) => {
  return DELETE(`/meal-type/delete/${id}`);
};


// Meal Slot API
export const getAllMealSlots = (params = {}) => {
  if (typeof params === 'number' || typeof params === 'string') {
    return GET(`/meal-slot/get-all?organizationId=${params}`);
  }
  if (typeof params === 'object' && Object.keys(params).length > 0) {
    return GET('/meal-slot/get-all', params);
  }
  return GET(`/meal-slot/get-all`);
};

export const getMealSlotById = (id) => {
  return GET(`/meal-slot/get/${id}`);
};

export const saveOrUpdateMealSlot = (payload) => {
  return POST('/meal-slot/save', payload);
};

export const deleteMealSlot = (id) => {
  return DELETE(`/meal-slot/delete/${id}`);
};
// Meal Structure API
export const getAllMealStructures = (params = {}) => {
  return GET('/meal-structure/get-all', params);
};

export const getMealStructureById = (id) => {
  return GET(`/meal-structure/get/${id}`);
};

export const saveOrUpdateMealStructure = (payload) => {
  return POST('/meal-structure/save', payload);
};

export const deleteMealStructure = (id) => {
  return DELETE(`/meal-structure/delete/${id}`);
};

export const getEffectiveMealStructure = (params = {}) => {
  return GET('/meal-structure/get-effective', params);
};
// ManPower API
export const getAllManpower = (params = {}) => {
  return GET('/manpower-master/get-all', params);
};

export const getManpowerById = (id) => {
  return GET(`/manpower-master/get/${id}`);
};

export const saveOrUpdateManpower = (payload) => {
  return POST('/manpower-master/save', payload);
};

export const deleteManpower = (id) => {
  return DELETE(`/manpower-master/delete/${id}`);
};

export const updateManpowerStatus = (id, isActive, userId = 0) => {
  return PUT(`/manpower-master/status/${id}?isActive=${isActive}&userId=${userId}`);
};

export const getActiveManpowerByState = (stateId) => {
  return GET(`/manpower-master/active-by-state?stateId=${stateId}`);
};
export const saveManPowerBatch = async (proposalIdOrPayload, maybePayload, maybeParams) => {
  let proposalId = proposalIdOrPayload;
  let payload = maybePayload;
  let queryParams = maybeParams || {};

  if (Array.isArray(proposalIdOrPayload) && maybePayload === undefined) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
  } else if (Array.isArray(proposalIdOrPayload) && typeof maybePayload === 'object' && !Array.isArray(maybePayload)) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
    queryParams = maybePayload;
  }

  const pId = Number(proposalId) || 0;
  const discountPercentage = Number(queryParams?.discountPercentage ?? 0);
  const total = Number(queryParams?.total ?? 0);

  const query = new URLSearchParams({
    proposalId: String(pId),
    discountPercentage: String(discountPercentage),
    total: String(total),
  }).toString();

  const path = `/proposal-commercial/proposals/${pId}/manpower/batch-save?${query}`;

  try {
    return await POST(path, payload, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await POST(`/api${path}`, payload, { skipGlobalToast: true });
      } catch (err2) {
        if (err2?.response?.status === 404) {
          return await POST(`/proposal-manpower/save-batch?${query}`, payload, { skipGlobalToast: true });
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const saveManpowerBatch = saveManPowerBatch;

export const getManpowerByProposalId = async (proposalId) => {
  const pId = Number(proposalId) || 0;
  const path = `/proposal-commercial/proposals/${pId}/manpower`;
  try {
    return await GET(path, { proposalId: pId });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await GET(`/api${path}`, { proposalId: pId });
      } catch (err2) {
        return null;
      }
    }
    return null;
  }
};

export const getProposalManpower = getManpowerByProposalId;

export const deleteCommercialManpower = async (manpowerId) => {
  const mId = Number(manpowerId) || manpowerId;
  const path = `/proposal-commercial/manpower/delete/${mId}`;
  try {
    return await DELETE(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await DELETE(`/api${path}`, {}, { skipGlobalToast: true });
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
};


export const deleteProposalManpower = deleteCommercialManpower;

// Proposal Asset Commercial APIs
export const saveAssetBatch = async (proposalIdOrPayload, maybePayload, maybeParams) => {
  let proposalId = proposalIdOrPayload;
  let payload = maybePayload;
  let queryParams = maybeParams || {};

  if (Array.isArray(proposalIdOrPayload) && maybePayload === undefined) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
  } else if (Array.isArray(proposalIdOrPayload) && typeof maybePayload === 'object' && !Array.isArray(maybePayload)) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
    queryParams = maybePayload;
  }

  const pId = Number(proposalId) || 0;
  const discountPercentage = Number(queryParams?.discountPercentage ?? 0);
  const total = Number(queryParams?.total ?? 0);

  const query = new URLSearchParams({
    proposalId: String(pId),
    discountPercentage: String(discountPercentage),
    total: String(total),
  }).toString();

  const path = `/proposal-commercial/proposals/${pId}/asset/batch-save?${query}`;

  try {
    return await POST(path, payload, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await POST(`/api${path}`, payload, { skipGlobalToast: true });
      } catch (err2) {
        if (err2?.response?.status === 404) {
          return await POST(`/proposal-commercial/proposals/${pId}/asset/batch-save?${query}`, payload, { skipGlobalToast: true });
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const saveProposalAssetBatch = saveAssetBatch;

export const getAssetsByProposalId = async (proposalId) => {
  const pId = Number(proposalId) || 0;
  if (!pId || pId <= 0) return null;
  const path = `/proposal-commercial/proposals/${pId}/asset`;
  try {
    return await GET(path, undefined, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404 || err?.response?.status === 500) {
      try {
        return await GET(`/api${path}`, undefined, { skipGlobalToast: true });
      } catch (err2) {
        return null;
      }
    }
    return null;
  }
};

export const getProposalAssets = getAssetsByProposalId;

export const deleteCommercialAsset = async (assetId) => {
  const aId = Number(assetId) || assetId;
  const path = `/proposal-commercial/asset/delete/${aId}`;
  try {
    return await DELETE(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await DELETE(`/api${path}`, {}, { skipGlobalToast: true });
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
};


export const deleteProposalAsset = deleteCommercialAsset;

//Other cost Proposal API
export const getAllProposalCostTypes = () => {
  return GET('/proposal-cost-type/get-all');
};

export const getProposalCostTypeById = (id) => {
  return GET(`/proposal-cost-type/get/${id}`);
};

export const saveOrUpdateProposalCostType = (payload) => {
  return POST('/proposal-cost-type/save', payload);
};

export const updateProposalCostTypeStatus = (id, isActive) => {
  return PUT(`/proposal-cost-type/status/${id}?isActive=${isActive}`);
};

export const deleteProposalCostType = (id) => {
  return DELETE(`/proposal-cost-type/delete/${id}`);
};

// Proposal Other Cost Commercial APIs
export const saveOtherCostBatch = async (proposalIdOrPayload, maybePayload, maybeParams) => {
  let proposalId = proposalIdOrPayload;
  let payload = maybePayload;
  let queryParams = maybeParams || {};

  if (Array.isArray(proposalIdOrPayload) && maybePayload === undefined) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
  } else if (Array.isArray(proposalIdOrPayload) && typeof maybePayload === 'object' && !Array.isArray(maybePayload)) {
    payload = proposalIdOrPayload;
    proposalId = payload[0]?.proposalId || 0;
    queryParams = maybePayload;
  }

  const pId = Number(proposalId) || 0;
  const discountPercentage = Number(queryParams?.discountPercentage ?? 0);
  const total = Number(queryParams?.total ?? 0);

  const query = new URLSearchParams({
    proposalId: String(pId),
    discountPercentage: String(discountPercentage),
    total: String(total),
  }).toString();

  const path = `/proposal-commercial/proposals/${pId}/other-cost/batch-save?${query}`;

  try {
    return await POST(path, payload, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await POST(`/api${path}`, payload, { skipGlobalToast: true });
      } catch (err2) {
        if (err2?.response?.status === 404) {
          return await POST(`/proposal-other-cost/save-batch?${query}`, payload, { skipGlobalToast: true });
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const saveProposalOtherCostBatch = saveOtherCostBatch;

export const getOtherCostsByProposalId = async (proposalId) => {
  const pId = Number(proposalId) || 0;
  if (!pId || pId <= 0) return null;
  const path = `/proposal-commercial/proposals/${pId}/other-cost`;
  try {
    return await GET(path, undefined, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404 || err?.response?.status === 500) {
      try {
        return await GET(`/api${path}`, undefined, { skipGlobalToast: true });
      } catch (err2) {
        return null;
      }
    }
    return null;
  }
};

export const getProposalOtherCosts = getOtherCostsByProposalId;

export const deleteOtherCost = async (otherCostId) => {
  const oId = Number(otherCostId) || otherCostId;
  const path = `/proposal-commercial/other-cost/delete/${oId}`;
  try {
    return await DELETE(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await DELETE(`/api${path}`, {}, { skipGlobalToast: true });
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
};


export const deleteCommercialOtherCost = deleteOtherCost;
export const deleteProposalOtherCost = deleteOtherCost;

// Proposal Type APIs
export const getAllProposalTypes = () => {
  return GET('/proposal-type/get-all');
};

export const getProposalTypeById = (id) => {
  return GET(`/proposal-type/get/${id}`);
};

export const saveOrUpdateProposalType = (payload) => {
  return POST('/proposal-type/save', payload);
};

export const updateProposalType = (id, payload) => {
  return PUT(`/proposal-type/${id}`, payload);
};

export const updateProposalTypeStatus = (id, isActive) => {
  return PUT(`/proposal-type/status/${id}?isActive=${isActive}`, { isActive });
};

export const deleteProposalType = (id) => {
  return DELETE(`/proposal-type/delete/${id}`);
};

// ============================================
// Proposal APIs
// ============================================

export const saveProposal = (payload) => {
  return POST('/proposal/save', payload, { skipGlobalToast: true });
};

export const getProposalById = (id) => {
  return GET(`/proposal/get/${id}`);
};

export const getCompleteProposalById = async (id) => {
  const pId = Number(id) || id;
  const path = `/proposal/get-complete/${pId}`;
  try {
    return await GET(path);
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await GET(`/api${path}`);
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
};


export const getProposalComplete = (id) => {
  return GET(`/proposal/${id}/complete`);
};

export const getFilteredProposals = (params = {}) => {
  return GET('/proposal/get-all', params);
};

export const getProposalDashboardSummary = () => {
  return GET('/proposal/dashboard-summary');
};

export const deleteProposal = (id) => {
  return DELETE(`/proposal/delete/${id}`, {}, { skipGlobalToast: true });
};

export const updateProposalStatus = (id, status) => {
  return PUT(`/proposal/${id}/status?status=${status}`, {}, {}, { skipGlobalToast: true });
};

export const submitProposalForApproval = (id) => {
  return POST(`/proposal/${id}/submit-for-approval`, {}, { skipGlobalToast: true });
};

export const approveProposal = async (id) => {
  try {
    return await POST(`/proposal/${id}/approve`, {}, { skipGlobalToast: true });
  } catch (err1) {
    try {
      return await PUT(`/proposal/${id}/approve`, {}, {}, { skipGlobalToast: true });
    } catch (err2) {
      return await PUT(`/proposal/${id}/status?status=APPROVED`, {}, {}, { skipGlobalToast: true });
    }
  }
};

export const downloadProposalQuotationPdf = (id) => {
  return GET(`/proposal/${id}/quotation-pdf`, {}, { responseType: 'blob' });
};

export const downloadExecutiveCostingPdf = (
  id,
  {
    showManpowerCost = true,
    showAssetCost = true,
    showOtherCosts = true,
  } = {}
) => {
  return GET(
    `/proposal/${id}/executive-costing-pdf`,
    {
      showManpowerCost: Boolean(showManpowerCost),
      showAssetCost: Boolean(showAssetCost),
      showOtherCosts: Boolean(showOtherCosts),
    },
    { responseType: 'blob' }
  );
};

// Proposal Shifts
export const getShiftsByProposalId = (proposalId) => {
  return GET(`/proposal/${proposalId}/shifts`);
};

export const saveProposalShift = async (proposalId, payload) => {
  const pId = Number(proposalId) || payload?.proposalId || 0;
  const path = `/proposal/${pId}/shifts/save`;
  try {
    return await POST(path, payload, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await POST(`${path}?proposalId=${pId}`, payload, { skipGlobalToast: true });
      } catch (err2) {
        if (err2?.response?.status === 404) {
          try {
            return await POST(`/api${path}?proposalId=${pId}`, payload, { skipGlobalToast: true });
          } catch (err3) {
            if (err3?.response?.status === 404) {
              try {
                return await POST(`/proposal-menu/shifts/save`, payload, { skipGlobalToast: true });
              } catch (err4) {
                if (err4?.response?.status === 404) {
                  return await POST(`/proposal/${pId}/shifts`, payload, { skipGlobalToast: true });
                }
                throw err4;
              }
            }
            throw err3;
          }
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const saveProposalShiftsBulk = async (proposalId, payload) => {
  const pId = Number(proposalId) || 0;
  const path = `/proposal-menu/proposals/${pId}/shifts/bulk-save?proposalId=${pId}`;
  try {
    return await POST(path, payload, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await POST(`/api${path}`, payload, { skipGlobalToast: true });
      } catch (err2) {
        if (err2?.response?.status === 404) {
          try {
            return await POST(`/proposal/${pId}/shifts/save?proposalId=${pId}`, payload, { skipGlobalToast: true });
          } catch (err3) {
            if (err3?.response?.status === 404) {
              return await POST(`/proposal-commercial/proposals/${pId}/shifts/batch-save?proposalId=${pId}`, payload, { skipGlobalToast: true });
            }
            throw err3;
          }
        }
        throw err2;
      }
    }
    throw err;
  }
};


export const bulkSaveShifts = saveProposalShiftsBulk;

export const deleteProposalShift = (proposalId, shiftId, userId = 1) => {
  return DELETE(`/proposal/${proposalId}/shifts/delete/${shiftId}?userId=${userId}`, {}, { skipGlobalToast: true });
};

// Proposal Attachments
export const uploadProposalAttachment = async (formData) => {
  const path = '/proposal-attachments/upload';
  try {
    return await UPLOAD(path, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      skipGlobalToast: true,
    });
  } catch (err) {
    if (err?.response?.status === 404) {
      return await UPLOAD(`/api${path}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        skipGlobalToast: true,
      });
    }
    throw err;
  }
};


export const getProposalAttachments = async (proposalId) => {
  const pId = Number(proposalId) || proposalId;
  const path = `/proposal-attachments/proposals/${pId}`;
  try {
    return await GET(path);
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await GET(`/api${path}`);
      } catch (err2) {
        return null;
      }
    }
    return null;
  }
};

export const deleteProposalAttachment = async (attachmentId) => {
  const aId = Number(attachmentId) || attachmentId;
  const path = `/proposal-attachments/delete/${aId}`;
  try {
    return await DELETE(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await DELETE(`/api${path}`, {}, { skipGlobalToast: true });
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
};


export const getAttachmentsByProposalId = getProposalAttachments;
export const uploadAttachment = uploadProposalAttachment;
export const deleteAttachment = deleteProposalAttachment;

// Proposal Lookups
export const getProposalTypesLookup = async () => {
  try {
    const res = await getAllProposalTypes();
    const payload = res?.data?.data ?? res?.data;
    const list = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.items)
        ? payload.items
        : Array.isArray(payload?.content)
          ? payload.content
          : [];
    if (Array.isArray(list) && list.length > 0) {
      return res;
    }
  } catch (_) { }
  return GET('/proposal-lookups/proposal-types');
};

export const getFoodPreferencesLookup = () => {
  return GET('/proposal-lookups/food-preferences');
};

export const getPaymentModesLookup = () => {
  return GET('/proposal-lookups/payment-modes');
};

export const getCostTypesLookup = () => {
  return GET('/proposal-lookups/cost-types');
};

export const getManpowerLookup = () => {
  return GET('/proposal-lookups/manpower');
};

export const getManpowerRolesLookup = () => {
  return GET('/proposal-lookups/manpower-roles');
};

export const getMaterialCentersLookup = (subOutletId) => {
  const params = typeof subOutletId === 'object' ? subOutletId : (subOutletId ? { subOutletId } : {});
  return GET('/proposal-lookups/material-centers', params);
};

export const getOutletsLookup = (stateId) => {
  const params = typeof stateId === 'object' ? stateId : (stateId ? { stateId } : {});
  return GET('/proposal-lookups/outlets', params);
};

export const getStatesLookup = () => {
  return GET('/proposal-lookups/states');
};

export const getSubOutletsLookup = (outletId) => {
  const params = typeof outletId === 'object' ? outletId : (outletId ? { outletId } : {});
  return GET('/proposal-lookups/sub-outlets', params);
};

export const getTermsLookup = () => {
  return GET('/proposal-lookups/terms');
};

// ============================================
// Proposal Terms & Conditions APIs
// ============================================

export const getTermsByProposalId = async (proposalId) => {
  const pId = Number(proposalId) || proposalId;
  const path = `/proposal-terms/proposals/${pId}`;
  try {
    return await GET(path);
  } catch (err) {
    if (err?.response?.status === 404) {
      try {
        return await GET(`/api${path}`);
      } catch (err2) {
        return null;
      }
    }
    throw err;
  }
};


export const copyDefaultTerms = async (proposalId) => {
  const pId = Number(proposalId) || proposalId;
  const path = `/proposal-terms/proposals/${pId}/copy-defaults`;
  try {
    return await POST(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      return await POST(`/api${path}`, {}, { skipGlobalToast: true });
    }
    throw err;
  }
};


export const saveTermsBatch = async (proposalId, termsList) => {
  const pId = Number(proposalId) || proposalId;
  const path = `/proposal-terms/proposals/${pId}/terms/batch-save`;
  try {
    return await POST(path, termsList, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      return await POST(`/api${path}`, termsList, { skipGlobalToast: true });
    }
    throw err;
  }
};


export const deleteTerm = async (termId) => {
  const tId = Number(termId) || termId;
  const path = `/proposal-terms/delete/${tId}`;
  try {
    return await DELETE(path, {}, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      return await DELETE(`/api${path}`, {}, { skipGlobalToast: true });
    }
    throw err;
  }
};


// ============================================
// Proposal Menu & Recipe Costing APIs
// ============================================

// Proposal Menu Slots
export const getShiftMenuSlots = (shiftId) => {
  return GET(`/proposal-menu/shifts/${shiftId}/slots`);
};

export const populateShiftSlots = (shiftId, userId = 1) => {
  return POST(`/proposal-menu/shifts/${shiftId}/populate-slots?userId=${userId}`, {}, { skipGlobalToast: true });
};

export const getSlotMenuItems = (slotId) => {
  return GET(`/proposal-menu/slots/${slotId}/items`);
};

export const saveProposalMenuItem = (payload) => {
  return POST('/proposal-menu/items/save', payload, { skipGlobalToast: true });
};

export const saveMenuItemsBatch = (slotId, payload) => {
  const formatBatchItem = (item) => ({
    ...item,
    recipeMaterialCost:
      item.recipeMaterialCost !== undefined && item.recipeMaterialCost !== null
        ? Number(item.recipeMaterialCost)
        : item.totalIngredientCost !== undefined && item.totalIngredientCost !== null
          ? Number(item.totalIngredientCost)
          : item.monthlyRmcCost !== undefined && item.monthlyRmcCost !== null
            ? Number(item.monthlyRmcCost)
            : item.avgRmcPerDay !== undefined && item.avgRmcPerDay !== null
              ? Number(item.avgRmcPerDay)
              : 0,
    totalPortionCost:
      item.totalPortionCost !== undefined && item.totalPortionCost !== null
        ? Number(item.totalPortionCost)
        : item.costPerPerson !== undefined && item.costPerPerson !== null
          ? Number(item.costPerPerson)
          : item.costToPlateDaily !== undefined && item.costToPlateDaily !== null
            ? Number(item.costToPlateDaily)
            : item.avgRmcPerDay !== undefined && item.avgRmcPerDay !== null
              ? Number(item.avgRmcPerDay)
              : 0,
  });

  const normalizedPayload = Array.isArray(payload)
    ? payload.map(formatBatchItem)
    : payload && Array.isArray(payload.items)
      ? { ...payload, items: payload.items.map(formatBatchItem) }
      : payload;

  return POST(`/proposal-menu/slots/${slotId}/items/batch-save`, normalizedPayload, { skipGlobalToast: true });
};

export const saveProposalMenuItemsBatch = (payload) => {
  const formatBatchItem = (item) => ({
    ...item,
    recipeMaterialCost:
      item.recipeMaterialCost !== undefined && item.recipeMaterialCost !== null
        ? Number(item.recipeMaterialCost)
        : item.totalIngredientCost !== undefined && item.totalIngredientCost !== null
          ? Number(item.totalIngredientCost)
          : item.monthlyRmcCost !== undefined && item.monthlyRmcCost !== null
            ? Number(item.monthlyRmcCost)
            : item.avgRmcPerDay !== undefined && item.avgRmcPerDay !== null
              ? Number(item.avgRmcPerDay)
              : 0,
    totalPortionCost:
      item.totalPortionCost !== undefined && item.totalPortionCost !== null
        ? Number(item.totalPortionCost)
        : item.costPerPerson !== undefined && item.costPerPerson !== null
          ? Number(item.costPerPerson)
          : item.costToPlateDaily !== undefined && item.costToPlateDaily !== null
            ? Number(item.costToPlateDaily)
            : item.avgRmcPerDay !== undefined && item.avgRmcPerDay !== null
              ? Number(item.avgRmcPerDay)
              : 0,
  });

  const normalizedPayload = Array.isArray(payload)
    ? payload.map(formatBatchItem)
    : payload && Array.isArray(payload.items)
      ? { ...payload, items: payload.items.map(formatBatchItem) }
      : payload;

  return POST('/proposal-menu/items/batch-save', normalizedPayload, { skipGlobalToast: true });
};

export const deleteProposalMenuItem = (proposalMenuItemId, userId = 1) => {
  return DELETE(`/proposal-menu/items/delete/${proposalMenuItemId}?userId=${userId}`, {}, { skipGlobalToast: true });
};

export const getProposalFoodCostSummary = (proposalId) => {
  return GET(`/proposal-menu/proposals/${proposalId}/food-cost-summary`);
};

export const recalculateProposalCost = (proposalId) => {
  return POST(`/proposal-menu/proposals/${proposalId}/recalculate-cost`, {}, { skipGlobalToast: true });
};

// Recipe Costing Calculation Preview
export const calculateRecipeCosting = (payload = {}, params = {}) => {
  const fromDateFormatted = formatToDDMMYYYY(payload.fromDate);
  const toDateFormatted = formatToDDMMYYYY(payload.toDate);

  const formattedParams = { ...params };
  delete formattedParams.todate;
  if (formattedParams.fromDate) {
    formattedParams.fromDate = formatToDDMMYYYY(formattedParams.fromDate);
  }
  if (formattedParams.toDate) {
    formattedParams.toDate = formatToDDMMYYYY(formattedParams.toDate);
  }

  const queryParams = {
    ...(fromDateFormatted ? { fromDate: fromDateFormatted } : {}),
    ...(toDateFormatted ? { toDate: toDateFormatted } : {}),
    ...formattedParams,
  };
  delete queryParams.todate;

  const body = {
    isPerPersonConsumptionBasedCalculate: true,
    ...payload,
    ...(fromDateFormatted ? { fromDate: fromDateFormatted } : {}),
    ...(toDateFormatted ? { toDate: toDateFormatted } : {}),
  };

  return POST('/recipe-costing/calculate', body, {
    params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
    skipGlobalToast: true,
  });
};

// Raw Material Effective Prices
export const getRawMaterialsEffectivePrices = async (payload = {}) => {
  const body = {
    materialCenterId: payload.materialCenterId ?? 0,
    organizationId: payload.organizationId ?? 0,
    pricingBasis: payload.pricingBasis || "LAST_PURCHASE",
    rawMaterialIds: payload.rawMaterialIds || [],
    subOutletId: payload.subOutletId ?? 0,
    ...payload,
  };

  // Support fromDate and toDate for price selections (low, high, weighted avg, etc.)
  if (payload.fromDate) {
    body.fromDate = payload.fromDate;
  }
  if (payload.toDate) {
    body.toDate = payload.toDate;
  } else if (payload.asOfDate && !body.toDate) {
    body.toDate = payload.asOfDate;
  }

  try {
    return await POST('/material-costing/raw-materials/effective-prices', body, {
      skipGlobalToast: true,
    });
  } catch (err) {
    // If standard ISO date (YYYY-MM-DD) failed and DD/MM/YYYY is expected, try formatted fallback
    const altFromDate = body.fromDate ? formatToDDMMYYYY(body.fromDate) : undefined;
    const altToDate = body.toDate ? formatToDDMMYYYY(body.toDate) : undefined;
    if ((altFromDate && altFromDate !== body.fromDate) || (altToDate && altToDate !== body.toDate)) {
      const altBody = {
        ...body,
        ...(altFromDate ? { fromDate: altFromDate } : {}),
        ...(altToDate ? { toDate: altToDate } : {}),
      };
      return await POST('/material-costing/raw-materials/effective-prices', altBody, {
        skipGlobalToast: true,
      });
    }
    throw err;
  }
};


// Meal Structure Recipe Mapping (Eligible recipes per slot)
export const getEligibleSlotRecipes = (params = {}) => {
  return GET('/meal-structure-recipe-mapping/get-effective', params);
};

// ---- Debit / Credit Note APIs ----
export const getEligibleInvoices = (params = {}) => {
  return GET('/debit-credit-notes/eligible-invoices', params);
};

export const getAllDebitCreditNotesPaginated = (params = {}) => {
  return GET('/debit-credit-notes/getall/page', params);
};

export const getDebitCreditNoteById = (id) => {
  return GET('/debit-credit-notes/getbyid', { id });
};

export const createDebitCreditNote = (payload) => {
  return POST('/debit-credit-notes/create', payload);
};

export const updateDebitCreditNote = (id, payload) => {
  return PUT(`/debit-credit-notes/update/${id}`, payload);
};

export const approveDebitCreditNote = (id, userId) => {
  return POST(`/debit-credit-notes/approve/${id}`, null, { params: { userId } });
};

export const cancelDebitCreditNote = (id, userId, reason) => {
  return POST(`/debit-credit-notes/cancel/${id}`, null, { params: { userId, reason } });
};

export const getNotesByPurchaseInvoiceId = (invoiceId) => {
  return GET(`/debit-credit-notes/by-invoice/${invoiceId}`);
};

export const getRecipeCosting = (menuItemId, params) => {
  return GET(`/recipe-costing/${menuItemId}`, params);
};

const dropEmptyParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );

/** GET /menu-plan/raw-materials — recipe raw materials (and captain recipes) for a menu-plan day item. */
export const getMenuPlanRecipeRawMaterials = (params = {}) => {
  return GET('/menu-plan/raw-materials', dropEmptyParams({ includeBrandMappings: true, ...params }));
};

/**
 * POST /material-costing/raw-materials/effective-prices — rates for many raw materials in one call.
 * Body: { items: [{ rawMaterialId, brandId }], rawMaterialIds, organizationId, subOutletId,
 * subLocationId, pricingBasis, fromDate, toDate, brandId }. Empty top-level fields are dropped;
 * items keep brandId: null for "Without Brand".
 */
export const getRawMaterialEffectivePrices = (body = {}) => {
  // Background price lookup: don't block the screen with the global loader.
  return POST('/material-costing/raw-materials/effective-prices', dropEmptyParams(body), {
    skipGlobalLoader: true,
  });
};

export const calculatePortion = (payload) => {
  return POST('/recipe-costing/portion-calculator', payload);
};

// ---- Menu Planning APIs ----
export const getDashboardSummary = (organizationId, subOutletId = null) => {
  const params =
    typeof organizationId === 'object' && organizationId !== null
      ? organizationId
      : organizationId !== undefined && organizationId !== null
        ? { organizationId, ...(subOutletId && { subOutletId }) }
        : {};
  return GET('/menu-plan/dashboard-summary', params);
};

export const getAllMenuPlans = ({ page, pageNo, size, pageSize, ...payload } = {}) => {
  const resolvedPage = page ?? pageNo ?? 0;
  const resolvedSize = size ?? pageSize ?? 10;
  return POST(
    '/menu-plan/get-all',
    {
      ...payload,
      page: resolvedPage,
      pageNo: resolvedPage,
      size: resolvedSize,
      pageSize: resolvedSize,
    },
    {
      params: {
        page: resolvedPage,
        size: resolvedSize,
      },
    }
  );
};

export const saveOrUpdateMenuPlan = (payload) => {
  return POST('/menu-plan/save', payload);
};

export const copyMenuPlan = (payload) => {
  return POST('/menu-plan/copy', payload);
};

export const getMenuPlanById = (id) => {
  return GET(`/menu-plan/get/${id}`);
};

export const getMenuPlanDayById = (dayId) => {
  return GET(`/menu-plan/day/get/${dayId}`);
};

export const saveShiftRecipes = (payload) => {
  return POST('/menu-plan/day/shift/save', payload);
};

export const deleteMenuPlanById = (id) => {
  return DELETE(`/menu-plan/delete/${id}`);
}
export const updateMenuPlanStatus = (payload) => {
  return PUT('/menu-plan/update-status', {
    menuPlanId: Number(payload.menuPlanId),
    rejectionReason: payload.rejectionReason || '',
    remarks: payload.remarks || '',
    status: payload.status,
    userId: Number(payload.userId),
  });
};
export const updateMenuPlanDayStatus = (payload) => {
  return PUT('/menu-plan/day/update-status', {
    menuPlanDayIds: Array.isArray(payload.menuPlanDayIds)
      ? payload.menuPlanDayIds.map(Number)
      : [Number(payload.menuPlanDayId)],
    ...(payload.menuPlanDayId ? { menuPlanDayId: Number(payload.menuPlanDayId) } : {}),
    rejectionReason: payload.rejectionReason || '',
    remarks: payload.remarks || '',
    status: payload.status,
    userId: Number(payload.userId),
  });
};
export const updateMenuPlanShiftStatus = (payload) => {
  const mealTypeIds = Array.isArray(payload.mealTypeId)
    ? payload.mealTypeId.map(Number)
    : payload.mealTypeId !== undefined && payload.mealTypeId !== null
      ? [Number(payload.mealTypeId)]
      : [];

  const shiftIds = Array.isArray(payload.menuPlanShiftId)
    ? payload.menuPlanShiftId.map(Number)
    : payload.menuPlanShiftId !== undefined && payload.menuPlanShiftId !== null
      ? [Number(payload.menuPlanShiftId)]
      : [];

  return PUT('/menu-plan/shift/update-status', {
    mealTypeId: mealTypeIds,
    menuPlanDayId: Number(payload.menuPlanDayId),
    menuPlanShiftId: shiftIds,
    rejectionReason: payload.rejectionReason || '',
    remarks: payload.remarks || '',
    status: payload.status,
    userId: Number(payload.userId),
  });
};

export const GenerateStoreIndent = (payload) => {
  return POST('/menu-plan/store-indent/generate', payload);
};

export const GetAllMenuPlanByDay = (payload = {}) => {
  const normalizedPayload = { ...payload };
  if (normalizedPayload.status !== undefined && normalizedPayload.status !== null && normalizedPayload.status !== '') {
    normalizedPayload.status = Array.isArray(normalizedPayload.status)
      ? normalizedPayload.status
      : [normalizedPayload.status];
  } else {
    delete normalizedPayload.status;
  }
  return POST('/menu-plan/day/get-all', normalizedPayload);
};


export const GetAllPrepWaste = (payload) => {
  return POST('/production-plan/prep-waste/get-all', payload);
};

export const GetPrepWaste = (payload) => {
  return POST('/production-plan/prep-waste/get', payload);
};

export const getPrepWaste = GetPrepWaste;

export const SavePreWaste = (payload = {}) => {
  if (typeof FormData !== 'undefined' && payload instanceof FormData) {
    return POST('/production-plan/prep-waste/save', payload);
  }
  const topMealTypeId = Number(payload.mealTypeId) || 0;
  const normalizedPayload = {
    ...payload,
    entries: Array.isArray(payload.entries)
      ? payload.entries.map((entry) => {
          const { images, imageUrl, imageUrls, ...rest } = entry || {};
          return {
            ...rest,
            materialSource: rest.materialSource || 'RECIPE',
            mealTypeId: Number(rest.mealTypeId || topMealTypeId) || 0,
            unitId: Number(rest.unitId) || 0,
          };
        })
      : [],
  };
  return POST('/production-plan/prep-waste/save', normalizedPayload);
};

// ---- Production Execution APIs ----
export const getProductionExecution = (payload) => {
  return POST('/production-plan/execution/get', payload, { skipGlobalToast: true });
};

export const saveProductionExecutionItem = (payload) => {
  return POST('/production-plan/execution/item/save', payload, { skipGlobalToast: true });
};

export const saveProductionExecutionDraft = (payload) => {
  return POST('/production-plan/execution/save-draft', payload, { skipGlobalToast: true });
};

export const completeProductionExecution = (payload) => {
  return POST('/production-plan/execution/complete', payload, { skipGlobalToast: true });
};

export const getAllProductionExecutions = (payload) => {
  return POST('/production-plan/execution/get-all', payload, { skipGlobalToast: true });
};



export const prefillProductionPlanFromMenu = (payload) => {
  return POST('/production-plan/prefill-from-menu', payload);
};

export const PrefillProductionPlanFromMenu = prefillProductionPlanFromMenu;

export const saveProductionPlan = async (payload) => {
  try {
    return await POST('/production-plan/save', payload);
  } catch (err) {
    if (err?.response?.status === 404) {
      return await POST('/production-plan/save', payload);
    }
    throw err;
  }
};


export const SaveProductionPlan = saveProductionPlan;

export const updateProductionPlanStatus = async (payload) => {
  try {
    return await POST('/production-plan/update-status', payload);
  } catch (err) {
    if (err?.response?.status === 405) {
      return await PUT('/production-plan/update-status', payload);
    }
    throw err;
  }
};


export const UpdateProductionPlanStatus = updateProductionPlanStatus;

export const SaveProductionPlanDispatch = (payload) => {
  return POST('/production-plan/dispatch/dispatch', payload);
};

export const SaveDraftProductionPlanDispatch = (payload) => {
  return POST('/production-plan/dispatch/save-draft', payload);
};

export const GetAllProductionPlanDispatch = (payload) => {
  return POST('/production-plan/dispatch/list', payload);
};

export const GetByIdDraftProductionPlanDispatch = (payload) => {
  return POST('/production-plan/dispatch/get', payload);
};

// ---- Shift Closing & Leftover Disposition APIs ----
export const getShiftClosing = (payload) => {
  return POST('/production-plan/shift-closing/get', payload, { skipGlobalToast: true });
};

export const saveShiftClosingDraft = (payload) => {
  return POST('/production-plan/shift-closing/save-draft', payload, { skipGlobalToast: true });
};

export const submitShiftClosing = (payload) => {
  return POST('/production-plan/shift-closing/submit', payload, { skipGlobalToast: true });
};

export const getAllShiftClosings = (payload) => {
  return POST('/production-plan/shift-closing/list', payload, { skipGlobalToast: true });
};

export const getAvailableLeftovers = (payload = {}) => {
  return POST('/production-plan/available-leftovers', payload, {
    skipGlobalToast: true,
    skipGlobalLoader: true,
  });
};

export const transferProductionPlanLeftover = (payload) => {
  return POST('/production-plan/leftover/transfer', payload, {
    skipGlobalToast: true,
  });
};

// ---- Plate Waste APIs ----
export const getPlateWaste = (payload) => {
  return POST('/production-plan/plate-waste/get', payload, { skipGlobalToast: true });
};

export const getAllPlateWastes = (payload) => {
  return POST('/production-plan/plate-waste/list', payload, { skipGlobalToast: true });
};

export const savePlateWasteDraft = (payload) => {
  return POST('/production-plan/plate-waste/save-draft', payload, { skipGlobalToast: true });
};

export const submitPlateWaste = (payload) => {
  return POST('/production-plan/plate-waste/submit', payload, { skipGlobalToast: true });
};

export const ProductionCosting = (payload) => {
  return POST('/production-plan/analytics/costing-summary', payload);
};

export const getRmcScreenData = (payload) => {
  return POST('/production-plan/rmc/screen-data', payload, { skipGlobalToast: true });
};

export const exportRmcData = (payload) => {
  return POST('/production-plan/rmc/export', payload, {
    responseType: 'blob',
    skipGlobalToast: true,
  });
};

export const generateProductionPlanStoreIndent = (payload) => {
  return POST('/production-plan/store-indent/generate', payload);
};

export const GenerateProductionPlanStoreIndent = generateProductionPlanStoreIndent;

export const saveProductionPlanStoreIndent = (payload) => {
  const sanitizedPayload =
    payload && Array.isArray(payload.storeIndents)
      ? {
          ...payload,
          storeIndents: payload.storeIndents.map((indent) => {
            if (!indent || typeof indent !== 'object') return indent;
            const { storeSplits, ...rest } = indent;
            const storeAllocations =
              Array.isArray(indent.storeAllocations) && indent.storeAllocations.length > 0
                ? indent.storeAllocations
                : Array.isArray(storeSplits)
                  ? storeSplits
                  : [];
            return {
              ...rest,
              storeAllocations,
            };
          }),
        }
      : payload;
  return POST('/production-plan/store-indent/save', sanitizedPayload);
};

export const SaveProductionPlanStoreIndent = saveProductionPlanStoreIndent;

export const getRawMaterialUsage = (payload) => {
  return POST('/production-plan/raw-material-usage', payload);
};

export const GetRawMaterialUsage = getRawMaterialUsage;

/** GET /production-plan/get/{id}. Pass { includeMaterials: false } to skip raw materials / captain recipes. */
export const getProductionPlanById = (id, params = {}) => {
  return GET(`/production-plan/get/${id}`, dropEmptyParams(params));
};

/** POST /production-plan/detail — body { id, includeMaterials }. */
export const getProductionPlanDetail = (body = {}) => {
  return POST('/production-plan/detail', body, { skipGlobalLoader: true });
};

/**
 * GET /production-plan/raw-materials — raw materials + captain recipes (+ light brandMappings) on demand.
 * Needs productionPlanItemId or productionPlanId; optional mealTypeId, kitchenMenuItemId,
 * includeBrandMappings (default true). Response data: list of plan items with rawMaterials / captainRecipes.
 */
export const getProductionPlanRawMaterials = (params = {}) => {
  return GET('/production-plan/raw-materials', dropEmptyParams({ includeBrandMappings: true, ...params }));
};

export const GetProductionPlanById = getProductionPlanById;

// ---- Production Plans List APIs ----
export const getAllProductionPlans = async (payload) => {
  return await POST('/production-plan/get-all', payload, { skipGlobalToast: true });
};

export const GetAllProductionPlans = getAllProductionPlans;

export const SaveUpdateMenuRecipe = async (payload) => {
  return await POST('/menuitemrawmaterial/addorupdate', payload);
};


export const GetMenuRecipeFilter = (id) => {
  return GET(`/menuitemrawmaterial/getallbyfilter`);
};

// ---- Terms & Conditions Master APIs ----
export const getAllTermsConditions = (params = {}) => {
  return GET('/termscondition/getall', params);
};

export const getTermsConditionById = async (id) => {
  try {
    return await GET('/termscondition/getbyid', { id }, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404) {
      return await GET(`/termscondition/getbyid/${id}`);
    }
    throw err;
  }
};


export const addOrUpdateTermsCondition = (payload) => {
  return POST('/termscondition/add-update', payload);
};

export const deleteTermsCondition = async (id) => {
  try {
    return await DELETE('/termscondition/delete', { id }, { skipGlobalToast: true });
  } catch (err) {
    if (err?.response?.status === 404 || err?.response?.status === 405) {
      return await DELETE(`/termscondition/delete/${id}`);
    }
    throw err;
  }
};


export const updateTermsConditionStatus = async (id, isActive) => {
  try {
    return await PUT(
      `/termscondition/isActive?id=${id}&isActive=${Boolean(isActive)}`,
      null,
      undefined,
      { skipGlobalToast: true }
    );
  } catch (err) {
    const status = err?.response?.status;
    if (status === 404 || status === 405) {
      return await POST(
        `/termscondition/isActive?id=${id}&isActive=${Boolean(isActive)}`,
        null
      );
    }
    throw err;
  }
};

// ---- Manual Purchase APIs ----

export const createManualPurchase = (payload) => {
  return POST('/manual-purchases/create', payload);
};

export const updateManualPurchase = (id, payload) => {
  return PUT(`/manual-purchases/update/${id}`, payload);
};

export const deleteManualPurchase = (id, params = {}) => {
  const queryParams =
    typeof params === 'object' && params !== null ? params : { userId: params };
  return DELETE(`/manual-purchases/delete/${id}`, queryParams);
};

export const getManualPurchasesPaginated = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    const val = cleanParams[key];
    if (val === undefined || val === null || val === '' || val === 'ALL') {
      delete cleanParams[key];
    }
  });
  const normalizedStatus = String(cleanParams.status || '').trim().toUpperCase();
  if (!normalizedStatus || normalizedStatus === 'DRAFT' || normalizedStatus === 'ALL') {
    cleanParams.status = 'PENDING';
  }
  return GET('/manual-purchases/getall/page', cleanParams);
};

export const getManualPurchaseById = (id) => {
  return GET(`/manual-purchases/${id}`);
};

export const lookupManualPurchaseItems = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    const val = cleanParams[key];
    if (val === undefined || val === null || val === '') {
      delete cleanParams[key];
    }
  });
  return GET('/manual-purchases/lookup-items', cleanParams, {
    skipGlobalToast: true,
  });
};

export const getManualPurchaseFiles = (id) => {
  return GET(`/manual-purchases/${id}/files`, undefined, {
    skipGlobalToast: true,
  });
};

export const uploadManualPurchaseFiles = async (id, files = []) => {
  const fileList = Array.isArray(files) ? files.filter((f) => f instanceof File) : [];
  if (fileList.length === 0) return { data: { data: [] } };

  const buildFormData = (fieldName) => {
    const formData = new FormData();
    fileList.forEach((file) => {
      formData.append(fieldName, file);
    });
    return formData;
  };

  try {
    return await UPLOAD(`/manual-purchases/${id}/files`, buildFormData('File'), {
      skipGlobalToast: true,
    });
  } catch (err) {
    const msg = String(
      err?.response?.data?.message || err?.response?.data?.msg || err?.message || ''
    ).toLowerCase();
    if (err?.response?.status === 400 && msg.includes('files')) {
      return await UPLOAD(`/manual-purchases/${id}/files`, buildFormData('files'));
    }
    throw err;
  }
};

export const deleteManualPurchaseFile = (id, fileId) => {
  return DELETE(`/manual-purchases/${id}/files/${fileId}`);
};

// ---- Job Work Order & Asset Repair APIs ----

export const createJobWorkOrder = (payload) => {
  return POST('/job-work-orders/create', payload);
};

export const updateJobWorkOrder = (id, payload) => {
  return PUT(`/job-work-orders/update/${id}`, payload);
};

export const getJobWorkOrderById = (id) => {
  return GET(`/job-work-orders/${id}`);
};

export const getJobWorkOrdersPaginated = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    if (
      cleanParams[key] === undefined ||
      cleanParams[key] === null ||
      cleanParams[key] === '' ||
      cleanParams[key] === 'ALL'
    ) {
      delete cleanParams[key];
    }
  });
  return GET('/job-work-orders/getall/page', cleanParams);
};

export const issueJobWorkOrder = (id, userId) => {
  return POST(`/job-work-orders/${id}/issue`, null, { userId });
};

export const markJobWorkOrderReturned = (id, params = {}) => {
  return POST(`/job-work-orders/${id}/mark-returned`, null, params);
};

export const markJobWorkOrderNotRepairable = (id, params = {}) => {
  return POST(`/job-work-orders/${id}/mark-not-repairable`, null, params);
};

export const cancelJobWorkOrder = (id, params = {}) => {
  return POST(`/job-work-orders/${id}/cancel`, null, params);
};

export const deleteJobWorkOrder = (id, userId) => {
  return DELETE(`/job-work-orders/delete/${id}`, { userId });
};

export const downloadJobWorkOrderPdf = (id) => {
  return axiosInstance.get(`/job-work-orders/${id}/pdf`, {
    responseType: 'blob',
    skipGlobalLoader: true,
  });
};

export const getEligibleJobWorkAssets = (params = {}) => {
  return GET('/job-work-orders/eligible-assets', params, { skipGlobalToast: true });
};

export const getEligibleJwosForPurchase = (params = {}) => {
  return GET('/job-work-orders/eligible-for-purchase', params, { skipGlobalToast: true });
};

export const getJobWorkOrdersByAsset = (assetId) => {
  return GET(`/job-work-orders/by-asset/${assetId}`);
};

export const getJobWorkPurchaseReport = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    if (cleanParams[key] === undefined || cleanParams[key] === null || cleanParams[key] === '') {
      delete cleanParams[key];
    }
  });
  return GET('/job-work-reports/purchases', cleanParams);
};

export const getAssetRepairHistoryReport = (params = {}) => {
  const cleanParams = { ...params };
  Object.keys(cleanParams).forEach((key) => {
    if (cleanParams[key] === undefined || cleanParams[key] === null || cleanParams[key] === '') {
      delete cleanParams[key];
    }
  });
  return GET('/job-work-reports/asset-repair-history', cleanParams);
};

export const getSupplierJobWorkSummary = (params = {}) => {
  return GET('/job-work-reports/supplier-summary', params);
};

export const getSiteJobWorkSummary = (params = {}) => {
  return GET('/job-work-reports/site-summary', params);
};
