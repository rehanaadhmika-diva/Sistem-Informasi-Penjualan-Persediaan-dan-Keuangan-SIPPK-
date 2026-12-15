import { MutasiStok, Produk, Transaksi, User } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "";
const TOKEN_KEY = "sippk-token-v2";

export const isRemoteApiEnabled = () => API_BASE.length > 0;
export const getApiBaseUrl = () => API_BASE;

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* abaikan jika storage diblokir */
  }
}

export function clearAuthToken() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* abaikan */
  }
}

export interface ApiEnvelope<T> {
  ok: boolean;
  status?: number;
  data?: T;
  error?: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<ApiEnvelope<T>> {
  if (!API_BASE) {
    return { ok: false, status: 0, error: "NEXT_PUBLIC_API_BASE_URL belum dikonfigurasi." };
  }
  const token = getAuthToken();
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const body = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
    if (!res.ok || !body.ok) {
      return {
        ok: false,
        status: res.status,
        error: body.error ?? `Kesalahan server (${res.status}).`,
      };
    }
    return { ok: true, status: res.status, data: body.data };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "Tidak dapat terhubung ke server API PHP. Pastikan backend berjalan di " + API_BASE,
    };
  }
}

export const apiClient = {
  login: (email: string, password: string) =>
    request<{ user: User; token: string }>("/auth.php?action=login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<User>("/auth.php?action=me"),

  logout: () =>
    request<{ loggedOut: boolean }>("/auth.php?action=logout", {
      method: "POST",
    }),

  getProduk: () => request<Produk[]>("/produk.php"),

  createProduk: (payload: Omit<Produk, "id">) =>
    request<Produk>("/produk.php", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProduk: (payload: Produk & { catatanStok?: string }) =>
    request<Produk>("/produk.php", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteProduk: (id: number) =>
    request<{ deleted: number }>(`/produk.php?id=${encodeURIComponent(String(id))}`, {
      method: "DELETE",
    }),

  getMutasiStok: () => request<MutasiStok[]>("/stok.php"),

  catatMutasiStok: (payload: {
    produkId: number;
    tipe: "masuk" | "keluar";
    jumlah: number;
    tanggal: string;
    keterangan: string;
  }) =>
    request<{ stokSesudah: number }>("/stok.php", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTransaksi: () => request<Transaksi[]>("/transaksi.php"),

  simpanTransaksi: (payload: {
    items: { produkId: number; qty: number }[];
    bayar: number;
    pelanggan: string;
  }) =>
    request<Transaksi>("/transaksi.php", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  batalkanTransaksi: (id: string, alasan: string) =>
    request<{
      id: string;
      status: "Dibatalkan";
      dibatalkanOleh: string;
      waktuBatal: string | null;
      alasanBatal: string;
    }>("/transaksi.php?action=batal", {
      method: "POST",
      body: JSON.stringify({ id, alasan }),
    }),

  getLaporan: (dari: string, sampai: string) =>
    request<{ transaksi: Transaksi[]; dibatalkanCount: number }>(
      `/laporan.php?dari=${encodeURIComponent(dari)}&sampai=${encodeURIComponent(sampai)}`
    ),
};
