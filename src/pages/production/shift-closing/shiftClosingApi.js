import {
  getShiftClosing,
  saveShiftClosingDraft,
  submitShiftClosing,
  getAllShiftClosings,
} from '@/services/apiServices';

export const fetchShiftClosing = (context = {}) => {
  return getShiftClosing({
    id: Number(context.id || 0),
    mealTypeId: Number(context.mealTypeId || 0),
    organizationId: Number(context.organizationId || 0),
    productionPlanId: Number(context.productionPlanId || 0),
    shiftClosingId: Number(context.shiftClosingId || 0),
    subOutletId:
      context.subOutletId !== undefined &&
      context.subOutletId !== null &&
      context.subOutletId !== '' &&
      Number(context.subOutletId) > 0
        ? Number(context.subOutletId)
        : 0,
  });
};

export const postShiftClosingDraft = (payload) => {
  return saveShiftClosingDraft(payload);
};

export const postShiftClosingSubmit = (payload) => {
  return submitShiftClosing(payload);
};

export const fetchShiftClosingList = (filters) => {
  return getAllShiftClosings(filters);
};

