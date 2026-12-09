interface SectionPermissionRule {
  anyOf?: string[];
  allOf?: string[];
}

export const restaurantSectionPermissions: Record<string, SectionPermissionRule> = {
  "": { anyOf: ["report.view"] },
  kasir: { allOf: ["order.create"] },
  pesanan: { anyOf: ["order.view"] },
  dapur: { anyOf: ["kitchen.view"] },
  menu: { anyOf: ["menu.view"] },
  meja: { anyOf: ["table.view", "qr.view"] },
  inventori: { anyOf: [
    "inventory.view",
    "inventory.stock.view",
    "inventory.purchase.view",
    "inventory.stocktake.view",
    "inventory.stocktake.create",
    "inventory.stocktake.complete",
  ] },
  karyawan: { anyOf: ["employee.manage", "team.manage", "role.manage", "employee.invite"] },
  finance: { anyOf: ["settings.view", "tax.view", "service_charge.view"] },
  pengaturan: { anyOf: ["settings.view", "operations.mode.update"] },
};

export function getAllowedRestaurantSections(
  permissionCodes: ReadonlySet<string>,
  isOwner: boolean,
): string[] {
  return Object.entries(restaurantSectionPermissions)
    .filter(([, rule]) => {
      if (isOwner) return true;
      const matchesAll =
        !rule.allOf?.length ||
        rule.allOf.every((code) => permissionCodes.has(code));
      const matchesAny =
        !rule.anyOf?.length ||
        rule.anyOf.some((code) => permissionCodes.has(code));
      return matchesAll && matchesAny;
    })
    .map(([section]) => section);
}
