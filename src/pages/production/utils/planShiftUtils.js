import {
  getMenuPlanById,
  getMenuPlanDayById,
  getProductionPlanById,
} from '@/services/apiServices';

/**
 * Extracts distinct meal types / shifts belonging to a Production Plan (or Menu Plan)
 * from plan detail objects, menu plan day objects, execution records, or response metadata.
 */
export const extractMealTypesForPlan = (sources = [], masterMealTypes = []) => {
  const idToName = new Map();
  const nameToId = new Map();

  (Array.isArray(masterMealTypes) ? masterMealTypes : []).forEach((mt) => {
    const id = Number(mt?.id ?? mt?.mealTypeId ?? 0);
    const name = String(mt?.name || mt?.mealTypeName || '').trim();
    if (id > 0) {
      idToName.set(id, name || `Meal #${id}`);
      if (name) {
        nameToId.set(name.toLowerCase(), { id, name });
      }
    }
  });

  const foundMap = new Map();

  const addMeal = (idVal, nameVal) => {
    const numId = Number(idVal || 0);
    const rawName = nameVal ? String(nameVal).trim() : '';

    if (numId > 0) {
      const resolvedName =
        rawName && !rawName.includes(',')
          ? rawName
          : idToName.get(numId) || rawName || `Meal #${numId}`;
      if (!foundMap.has(String(numId))) {
        foundMap.set(String(numId), { id: numId, name: resolvedName });
      }
      return;
    }

    if (rawName) {
      rawName
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((part) => {
          const match = nameToId.get(part.toLowerCase());
          if (match && !foundMap.has(String(match.id))) {
            foundMap.set(String(match.id), { id: match.id, name: match.name });
          }
        });
    }
  };

  const inspectShiftLikeArray = (arr) => {
    if (!Array.isArray(arr)) return;
    arr.forEach((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.shift && typeof m.shift === 'object') {
        addMeal(m.shift.mealTypeId, m.shift.mealTypeName ?? m.shift.name);
      }
      addMeal(
        m.mealTypeId ?? m.shiftMealTypeId,
        m.mealTypeName ?? m.shiftMealTypeName ?? m.shiftName
      );
    });
  };

  const inspectSource = (src) => {
    if (!src || typeof src !== 'object') return;

    // Arrays whose elements represent MealType objects directly (id is mealTypeId)
    [src.mealTypes, src.meals, src.availableMealTypes].forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((m) => {
        if (!m || typeof m !== 'object') return;
        addMeal(m.mealTypeId ?? m.id, m.mealTypeName ?? m.name);
      });
    });

    // Arrays whose elements are shifts, mealStructures, recipes, indents, etc. (id is row id, NOT mealTypeId)
    [
      src.shifts,
      src.mealStructures,
      src.mealBreakdown,
      src.items,
      src.additionalMaterials,
      src.storeIndents,
    ].forEach(inspectShiftLikeArray);

    if (Array.isArray(src.days)) {
      src.days.forEach((day) => {
        if (!day || typeof day !== 'object') return;
        inspectShiftLikeArray(day.shifts);
        inspectShiftLikeArray(day.mealStructures);
      });
    }

    if (src.shift && typeof src.shift === 'object') {
      addMeal(src.shift.mealTypeId, src.shift.mealTypeName ?? src.shift.name);
    }

    if (Array.isArray(src.mealTypeIds)) {
      src.mealTypeIds.forEach((idVal) => {
        const num = Number(idVal || 0);
        if (num > 0) addMeal(num, idToName.get(num));
      });
    }

    if (src.mealTypeName && String(src.mealTypeName).includes(',')) {
      addMeal(0, src.mealTypeName);
    }

    if (Number(src.mealTypeId || 0) > 0) {
      addMeal(src.mealTypeId, src.mealTypeName);
    }
  };

  for (const src of Array.isArray(sources) ? sources : []) {
    inspectSource(src);
  }

  return Array.from(foundMap.values());
};

/**
 * Fetches a Production Plan by ID and enriches it with shifts from its linked
 * Menu Plan Day or Menu Plan when explicit shifts aren't already embedded.
 */
export const fetchPlanWithMenuShifts = async (planId) => {
  const planNum = Number(planId || 0);
  if (!planNum) return null;

  const res = await getProductionPlanById(planNum);
  const raw = res?.data?.data ?? res?.data ?? null;
  let planData =
    raw && typeof raw === 'object' && raw.data && !raw.id && !raw.planCode
      ? raw.data
      : raw;

  if (!planData || typeof planData !== 'object') {
    return null;
  }

  const hasExplicitShifts =
    Array.isArray(planData.shifts) && planData.shifts.length > 0;
  const hasItemMealTypes =
    Array.isArray(planData.items) &&
    planData.items.some((it) => Number(it?.mealTypeId || 0) > 0);
  const hasExplicitSingleShift =
    Number(planData.menuPlanDayShiftId || 0) > 0 &&
    Number(planData.mealTypeId || 0) > 0;

  const menuDayId = Number(planData.menuPlanDayId ?? planData.menuDayId ?? 0);
  const menuPlanId = Number(planData.menuPlanId ?? planData.mealPlanId ?? 0);

  if (!hasExplicitShifts && !hasItemMealTypes && !hasExplicitSingleShift) {
    if (menuDayId > 0) {
      try {
        const dayRes = await getMenuPlanDayById(menuDayId);
        const dayData = dayRes?.data?.data ?? dayRes?.data ?? null;
        if (dayData && typeof dayData === 'object') {
          planData = {
            ...planData,
            shifts:
              Array.isArray(dayData.shifts) && dayData.shifts.length > 0
                ? dayData.shifts
                : planData.shifts,
            mealStructures:
              Array.isArray(dayData.mealStructures) &&
              dayData.mealStructures.length > 0
                ? dayData.mealStructures
                : planData.mealStructures,
          };
        }
      } catch {
        // ignore secondary menu day lookup failure
      }
    }

    const stillMissingShifts =
      !(Array.isArray(planData.shifts) && planData.shifts.length > 0) &&
      !(Array.isArray(planData.mealStructures) && planData.mealStructures.length > 0);

    if (stillMissingShifts && menuPlanId > 0) {
      try {
        const menuRes = await getMenuPlanById(menuPlanId);
        const menuData = menuRes?.data?.data ?? menuRes?.data ?? null;
        if (menuData && typeof menuData === 'object') {
          const days = Array.isArray(menuData.days) ? menuData.days : [];
          const planDateStr = String(
            planData.productionDate || planData.planDate || ''
          ).split('T')[0];
          const matchedDay =
            (menuDayId > 0 &&
              days.find((d) => Number(d?.id ?? d?.menuPlanDayId ?? 0) === menuDayId)) ||
            (planDateStr &&
              days.find(
                (d) =>
                  String(d?.planDate || d?.date || '').split('T')[0] === planDateStr
              )) ||
            null;

          const dayShifts =
            Array.isArray(matchedDay?.shifts) && matchedDay.shifts.length > 0
              ? matchedDay.shifts
              : null;
          const menuStructures =
            Array.isArray(matchedDay?.mealStructures) &&
            matchedDay.mealStructures.length > 0
              ? matchedDay.mealStructures
              : Array.isArray(menuData.mealStructures) &&
                  menuData.mealStructures.length > 0
                ? menuData.mealStructures
                : null;

          planData = {
            ...planData,
            ...(dayShifts ? { shifts: dayShifts } : {}),
            ...(menuStructures ? { mealStructures: menuStructures } : {}),
            ...(!dayShifts && !menuStructures && days.length > 0 ? { days } : {}),
          };
        }
      } catch {
        // ignore secondary menu plan lookup failure
      }
    }
  }

  return planData;
};
