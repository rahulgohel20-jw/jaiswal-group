import {
  getAllKitchenMenuCategory,
  getAllKitchenMenuItem,
  getAllRecipesByFilter,
} from '@/services/apiServices';
import { RAW_MATERIAL_PAGE_SIZE } from '@/utils/rawMaterialPagination';

export const ITEM_TYPE_RAW_MATERIAL = 'RAW_MATERIAL';
export const ITEM_TYPE_FINISHED_FOOD = 'FINISHED_FOOD';

export const mapCatalogCategory = (item) => {
  const label = item?.nameEnglish || item?.categoryName || item?.name || item?.label || '';
  return {
    id: String(item.id),
    value: String(item.id),
    nameEnglish: label,
    label,
  };
};

export const extractUnitList = (res) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  const list = Array.isArray(payload?.['Unit Details'])
    ? payload['Unit Details']
    : Array.isArray(res?.data?.['Unit Details'])
      ? res.data['Unit Details']
      : Array.isArray(payload?.items)
        ? payload.items
        : Array.isArray(payload?.content)
          ? payload.content
          : Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload)
              ? payload
              : [];

  return list
    .filter((u) => u?.isActive !== false)
    .map((u) => {
      const id = u?.id ?? u?.unitId ?? u?.uomId;
      const name =
        u?.nameEnglish ||
        u?.unitNameEnglish ||
        u?.name ||
        u?.unitName ||
        u?.symbolEnglish ||
        u?.symbol ||
        '';
      return { id: id != null ? Number(id) : null, name };
    })
    .filter((u) => u.id != null && u.name);
};

export const extractFinishedFoodPage = (
  res,
  page = 1,
  pageSize = RAW_MATERIAL_PAGE_SIZE
) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  const rawList = Array.isArray(payload?.['Menu Item Details'])
    ? payload['Menu Item Details']
    : Array.isArray(payload?.['Kitchen Menu Item Details'])
      ? payload['Kitchen Menu Item Details']
      : Array.isArray(payload?.['Kitchen MenuItem Details'])
        ? payload['Kitchen MenuItem Details']
        : Array.isArray(payload?.headers)
          ? payload.headers
          : Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload?.content)
              ? payload.content
              : Array.isArray(payload?.data)
                ? payload.data
                : Array.isArray(payload)
                  ? payload
                  : [];

  const list = rawList
    .filter((item) => item?.isActive !== false)
    .map((item) => {
      const id = item?.kitchenMenuItemId ?? item?.menuItemId ?? item?.id;
      const name =
        item?.nameEnglish ||
        item?.kitchenMenuItemNameEnglish ||
        item?.kitchenMenuItemName ||
        item?.menuItemNameEnglish ||
        item?.menuItemName ||
        item?.itemName ||
        item?.recipeName ||
        item?.name ||
        (id != null ? `Item #${id}` : '');
      const categoryId =
        item?.menuCategory?.id ??
        item?.menuCategoryId ??
        item?.menuCatId ??
        item?.categoryId ??
        null;
      return {
        ...item,
        id,
        name,
        nameEnglish: name,
        categoryId: categoryId != null ? Number(categoryId) : null,
      };
    })
    .filter((item) => item.id != null && item.name);

  const totalPages = Number(payload?.totalPages ?? 0);
  const totalItems = Number(
    payload?.totalItems ??
      payload?.totalCount ??
      payload?.totalElements ??
      payload?.total ??
      0
  );

  let hasMore = false;
  if (totalPages > 0) {
    hasMore = page < totalPages;
  } else if (totalItems > 0) {
    hasMore = page * pageSize < totalItems;
  } else {
    hasMore = rawList.length >= pageSize;
  }

  return { items: list, hasMore };
};

export const fetchMenuCategoryList = async () => {
  const res = await getAllKitchenMenuCategory();
  const raw =
    res?.data?.data?.['Menu Category Details'] ||
    res?.data?.data ||
    [];
  return Array.isArray(raw)
    ? raw.filter((c) => c?.id != null && c.isActive !== false).map(mapCatalogCategory)
    : [];
};

export const fetchFinishedFoodItemsPage = async ({
  categoryIds = [],
  totalMenuCategories = 0,
  searchTerm = '',
  page = 1,
  pageSize = RAW_MATERIAL_PAGE_SIZE,
} = {}) => {
  const cleanCatIds = (categoryIds || [])
    .map((id) => String(id).trim())
    .filter((id) => id !== '' && id !== 'ALL' && id !== '0');

  if (cleanCatIds.length === 1) {
    const res = await getAllRecipesByFilter({
      page,
      size: pageSize,
      menuCatId: Number(cleanCatIds[0]),
      ...(searchTerm ? { itemName: searchTerm } : {}),
    });
    const extracted = extractFinishedFoodPage(res, page, pageSize);
    if (page === 1 && extracted.items.length === 0) {
      const fallbackRes = await getAllKitchenMenuItem({
        page: 1,
        size: 500,
        isAsc: true,
        ...(searchTerm ? { search: searchTerm } : {}),
      });
      const fallback = extractFinishedFoodPage(fallbackRes, 1, 500);
      return {
        items: fallback.items.filter(
          (it) => String(it.categoryId) === String(cleanCatIds[0])
        ),
        hasMore: false,
      };
    }
    return extracted;
  }

  const fetchUnfiltered =
    cleanCatIds.length === 0 ||
    (totalMenuCategories > 0 && cleanCatIds.length >= totalMenuCategories);

  if (fetchUnfiltered) {
    const res = await getAllKitchenMenuItem({
      page,
      size: pageSize,
      isAsc: true,
      ...(searchTerm ? { search: searchTerm } : {}),
    });
    return extractFinishedFoodPage(res, page, pageSize);
  }

  const catSet = new Set(cleanCatIds);
  const res = await getAllKitchenMenuItem({
    page: 1,
    size: 500,
    isAsc: true,
    ...(searchTerm ? { search: searchTerm } : {}),
  });
  const extracted = extractFinishedFoodPage(res, 1, 500);
  return {
    items: extracted.items.filter((it) => catSet.has(String(it.categoryId))),
    hasMore: false,
  };
};
