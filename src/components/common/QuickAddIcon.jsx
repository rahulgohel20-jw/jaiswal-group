import React from "react";
import { CirclePlus } from "lucide-react";

/**
 * Compact quick-add icon button placed beside master dropdown labels
 * to open the corresponding master creation modal.
 */
export const QuickAddIcon = ({
  onClick,
  title = "Add new",
  disabled = false,
  className = "",
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    aria-label={title}
    className={`inline-flex items-center justify-center rounded-md p-0.5 text-[#084E92] hover:bg-blue-50 hover:text-[#00376C] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
  >
    <CirclePlus className="w-4 h-4" />
  </button>
);

/**
 * Resolves a newly created item from a refreshed lookup list by explicit ID,
 * case-insensitive name match, or highest numeric ID fallback.
 */
export const findCreatedMasterItem = (list = [], createdInfo = null) => {
  if (!Array.isArray(list) || list.length === 0) return null;

  const getItemId = (item) => item?.id ?? item?.value;
  const getItemName = (item) =>
    (item?.name || item?.nameEnglish || item?.stateName || item?.cityName || item?.label || "")
      .trim()
      .toLowerCase();

  if (createdInfo?.id != null) {
    const byId = list.find((item) => String(getItemId(item)) === String(createdInfo.id));
    if (byId) return byId;
  }

  const targetName = createdInfo?.name?.trim().toLowerCase();
  if (targetName) {
    const byName = list.find((item) => getItemName(item) === targetName);
    if (byName) return byName;
  }

  return [...list].sort((a, b) => (Number(getItemId(b)) || 0) - (Number(getItemId(a)) || 0))[0] || null;
};
