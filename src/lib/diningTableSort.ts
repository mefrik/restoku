export type TableSortMode = "created_at" | "area" | "name";

type SortableDiningTable = {
  table_name: string;
  area_name: string | null;
  created_at?: string | null;
};

const collator = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" });

export const sortDiningTables = <T extends SortableDiningTable>(tables: T[], mode: TableSortMode): T[] =>
  [...tables].sort((left, right) => {
    if (mode === "created_at") {
      const dateOrder = Date.parse(right.created_at ?? "") - Date.parse(left.created_at ?? "");
      if (Number.isFinite(dateOrder) && dateOrder !== 0) return dateOrder;
      return collator.compare(left.table_name, right.table_name);
    }
    if (mode === "area") {
      const leftArea = left.area_name?.trim() ?? "";
      const rightArea = right.area_name?.trim() ?? "";
      if (!leftArea && rightArea) return 1;
      if (leftArea && !rightArea) return -1;
      const areaOrder = collator.compare(leftArea, rightArea);
      if (areaOrder) return areaOrder;
    }
    return collator.compare(left.table_name, right.table_name);
  });
