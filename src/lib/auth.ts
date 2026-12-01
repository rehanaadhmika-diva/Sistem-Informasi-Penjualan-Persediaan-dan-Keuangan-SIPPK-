import { Peran, User } from "./types";

export interface RolePermissions {
  canDeleteProduct: boolean;
  canViewProfitReport: boolean;
  canExportProfitReport: boolean;
  canSwitchDataMode: boolean;
  canCancelTransaction: boolean;
  canManageStock: boolean;
  canManageProduct: boolean;
}

const ROLE_PERMISSIONS: Record<Peran, RolePermissions> = {
  Pemilik: {
    canDeleteProduct: true,
    canViewProfitReport: true,
    canExportProfitReport: true,
    canSwitchDataMode: true,
    canCancelTransaction: true,
    canManageStock: true,
    canManageProduct: true,
  },
  Admin: {
    canDeleteProduct: false,
    canViewProfitReport: false,
    canExportProfitReport: false,
    canSwitchDataMode: false,
    canCancelTransaction: true,
    canManageStock: true,
    canManageProduct: true,
  },
};

export function getPermissions(user: User | null): RolePermissions {
  if (!user) {
    return {
      canDeleteProduct: false,
      canViewProfitReport: false,
      canExportProfitReport: false,
      canSwitchDataMode: false,
      canCancelTransaction: false,
      canManageStock: false,
      canManageProduct: false,
    };
  }
  return ROLE_PERMISSIONS[user.peran];
}

export function canAccessRoute(user: User | null, pathname: string): boolean {
  if (!user) return false;
  const allowed = ["/beranda", "/transaksi", "/stok", "/laporan"];
  return allowed.some((r) => pathname.startsWith(r));
}
