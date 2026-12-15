"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiClient, clearAuthToken, getAuthToken, isRemoteApiEnabled, setAuthToken } from "./api";
import { getPermissions } from "./auth";
import { localDateInput, nextTrxId } from "./format";
import { AKUN_DEMO, SEED_PRODUK, buatMutasiContoh, buatTransaksiContoh } from "./seed";
import { DataMode, ItemTransaksi, MutasiStok, Produk, ToastMessage, Transaksi, User } from "./types";

const MODE_KEY = "sippk-mode-v2";
const DEMO_AUTH_KEY = "sippk-auth-demo-v2";
const DEMO_DATA_KEY = "sippk-data-demo-v2";

interface DataSnapshot {
  produk: Produk[];
  transaksi: Transaksi[];
  mutasiStok: MutasiStok[];
}

export type ActionResult<T = undefined> = T extends undefined
  ? { ok: true } | { ok: false; error: string }
  : { ok: true; data: T } | { ok: false; error: string };

type SimpanHasil = { ok: true; trx: Transaksi } | { ok: false; error: string };
export type LaporanHasil =
  | { ok: true; transaksi: Transaksi[]; dibatalkanCount: number }
  | { ok: false; error: string };

interface Ctx {
  ready: boolean;
  loadingData: boolean;
  dataError: string | null;
  user: User | null;
  dataMode: DataMode;
  produk: Produk[];
  transaksi: Transaksi[];
  mutasiStok: MutasiStok[];
  toasts: ToastMessage[];
  notify: (tipe: ToastMessage["tipe"], teks: string) => void;
  dismissToast: (id: string) => void;
  refreshData: () => Promise<void>;
  login: (email: string, password: string, modeOverride?: DataMode) => Promise<string | null>;
  logout: () => Promise<void>;
  tambahProduk: (p: Omit<Produk, "id">) => Promise<ActionResult<Produk>>;
  ubahProduk: (p: Produk, catatanStok?: string) => Promise<ActionResult>;
  hapusProduk: (id: number) => Promise<ActionResult>;
  catatStokMasuk: (id: number, jumlah: number, tanggalIso?: string, keterangan?: string) => Promise<ActionResult>;
  catatStokKeluar: (id: number, jumlah: number, tanggalIso?: string, keterangan?: string) => Promise<ActionResult>;
  simpanTransaksi: (items: { produkId: number; qty: number }[], bayar: number, pelanggan: string) => Promise<SimpanHasil>;
  batalkanTransaksi: (trxId: string, alasan: string) => Promise<ActionResult>;
  fetchLaporan: (dari: string, sampai: string) => Promise<LaporanHasil>;
  setDataMode: (mode: DataMode) => Promise<ActionResult>;
  resetDemoData: () => ActionResult;
}

const StoreCtx = createContext<Ctx | null>(null);

function defaultDemoSnapshot(): DataSnapshot {
  return {
    produk: SEED_PRODUK,
    transaksi: buatTransaksiContoh(),
    mutasiStok: buatMutasiContoh(),
  };
}

function readDemoSnapshot(): DataSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_DATA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DataSnapshot>;
      if (Array.isArray(parsed.produk) && Array.isArray(parsed.transaksi)) {
        return {
          produk: parsed.produk,
          transaksi: parsed.transaksi,
          mutasiStok: Array.isArray(parsed.mutasiStok) ? parsed.mutasiStok : [],
        };
      }
    }
  } catch {
    /* abaikan jika storage rusak */
  }
  return defaultDemoSnapshot();
}

function writeDemoSnapshot(snap: DataSnapshot) {
  try {
    localStorage.setItem(DEMO_DATA_KEY, JSON.stringify(snap));
  } catch {
    /* penyimpanan penuh / diblokir */
  }
}

function readDemoUser(): User | null {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<User>;
    if (parsed?.email && parsed?.nama && (parsed?.peran === "Pemilik" || parsed?.peran === "Admin")) {
      return parsed as User;
    }
  } catch {
    /* abaikan */
  }
  return null;
}

function writeDemoUser(u: User | null) {
  try {
    if (u) localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(u));
    else localStorage.removeItem(DEMO_AUTH_KEY);
  } catch {
    /* abaikan */
  }
}

function makeMutId() {
  return `MUT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [dataMode, setDataModeState] = useState<DataMode>(() => (isRemoteApiEnabled() ? "produksi" : "demo"));
  const [produk, setProduk] = useState<Produk[]>([]);
  const [transaksi, setTransaksi] = useState<Transaksi[]>([]);
  const [mutasiStok, setMutasiStok] = useState<MutasiStok[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const stateRef = useRef({ user, dataMode, produk, transaksi, mutasiStok });
  stateRef.current = { user, dataMode, produk, transaksi, mutasiStok };

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((tipe: ToastMessage["tipe"], teks: string) => {
    const id = `T-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tipe, teks }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearAuthToken();
    setUser(null);
    setProduk([]);
    setTransaksi([]);
    setMutasiStok([]);
    setDataError(null);
    notify("error", "Sesi Anda berakhir atau token tidak valid. Silakan masuk kembali.");
  }, [notify]);

  const loadProductionData = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    const [pRes, tRes, mRes] = await Promise.all([
      apiClient.getProduk(),
      apiClient.getTransaksi(),
      apiClient.getMutasiStok(),
    ]);

    if (pRes.status === 401 || tRes.status === 401 || mRes.status === 401) {
      setLoadingData(false);
      handleUnauthorized();
      return;
    }

    if (!pRes.ok || !tRes.ok || !mRes.ok) {
      const errMsg = pRes.error || tRes.error || mRes.error || "Gagal memuat data dari server.";
      setDataError(errMsg);
      setLoadingData(false);
      return;
    }

    setProduk(pRes.data ?? []);
    setTransaksi(tRes.data ?? []);
    setMutasiStok(mRes.data ?? []);
    setLoadingData(false);
  }, [handleUnauthorized]);

  const refreshData = useCallback(async () => {
    if (stateRef.current.dataMode === "produksi" && stateRef.current.user) {
      await loadProductionData();
    }
  }, [loadProductionData]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      let initialMode: DataMode = isRemoteApiEnabled() ? "produksi" : "demo";
      try {
        const storedMode = localStorage.getItem(MODE_KEY);
        if (storedMode === "demo" || storedMode === "produksi") {
          initialMode = storedMode === "produksi" && !isRemoteApiEnabled() ? "demo" : storedMode;
        }
      } catch {
        /* abaikan */
      }

      if (cancelled) return;
      setDataModeState(initialMode);

      if (initialMode === "demo") {
        const demoUser = readDemoUser();
        const snap = readDemoSnapshot();
        setUser(demoUser);
        setProduk(snap.produk);
        setTransaksi(snap.transaksi);
        setMutasiStok(snap.mutasiStok);
        setDataError(null);
        setReady(true);
        return;
      }

      const token = getAuthToken();
      if (!token) {
        setUser(null);
        setProduk([]);
        setTransaksi([]);
        setMutasiStok([]);
        setReady(true);
        return;
      }

      const meRes = await apiClient.me();
      if (cancelled) return;
      if (!meRes.ok || !meRes.data) {
        clearAuthToken();
        setUser(null);
        setProduk([]);
        setTransaksi([]);
        setMutasiStok([]);
        setReady(true);
        if (meRes.status === 401) {
          notify("warn", "Sesi login sudah kedaluwarsa. Silakan masuk kembali.");
        }
        return;
      }

      setUser(meRes.data);
      setReady(true);
      await loadProductionData();
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [loadProductionData, notify]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(MODE_KEY, dataMode);
    } catch {
      /* abaikan */
    }
    if (dataMode === "demo") {
      writeDemoSnapshot({ produk, transaksi, mutasiStok });
    }
  }, [ready, dataMode, produk, transaksi, mutasiStok]);

  const login = useCallback(
    async (email: string, password: string, modeOverride?: DataMode): Promise<string | null> => {
      const targetMode = modeOverride ?? stateRef.current.dataMode;

      if (targetMode === "produksi") {
        if (!isRemoteApiEnabled()) {
          return "API backend belum dikonfigurasi (NEXT_PUBLIC_API_BASE_URL kosong).";
        }
        const res = await apiClient.login(email, password);
        if (!res.ok || !res.data) {
          return res.error ?? "Email atau kata sandi salah.";
        }
        setAuthToken(res.data.token);
        writeDemoUser(null);
        setDataModeState("produksi");
        setUser(res.data.user);
        setDataError(null);
        await loadProductionData();
        notify("ok", `Selamat datang, ${res.data.user.nama} (${res.data.user.peran}).`);
        return null;
      }

      const normalized = email.trim().toLowerCase();
      const akun = AKUN_DEMO.find((a) => a.email.toLowerCase() === normalized && a.password === password);
      if (!akun) return "Email atau kata sandi akun demo salah.";
      const nextUser: User = { email: akun.email, nama: akun.nama, peran: akun.peran };
      const snap = readDemoSnapshot();
      setDataModeState("demo");
      writeDemoUser(nextUser);
      setUser(nextUser);
      setProduk(snap.produk);
      setTransaksi(snap.transaksi);
      setMutasiStok(snap.mutasiStok);
      setDataError(null);
      notify("ok", `Selamat datang di Mode Demo, ${akun.nama} (${akun.peran}).`);
      return null;
    },
    [loadProductionData, notify]
  );

  const logout = useCallback(async () => {
    const mode = stateRef.current.dataMode;
    if (mode === "produksi") {
      await apiClient.logout().catch(() => undefined);
      clearAuthToken();
    } else {
      writeDemoUser(null);
    }
    setUser(null);
    setProduk([]);
    setTransaksi([]);
    setMutasiStok([]);
    setDataError(null);
    notify("info", "Anda telah keluar dari sistem.");
  }, [notify]);

  const tambahProduk = useCallback(
    async (p: Omit<Produk, "id">): Promise<ActionResult<Produk>> => {
      const { user: activeUser, dataMode: mode, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canManageProduct) {
        return { ok: false, error: "Anda tidak memiliki hak akses menambah produk." };
      }
      const nama = p.nama.trim();
      if (!nama) return { ok: false, error: "Nama produk wajib diisi." };
      if (!Number.isFinite(p.hargaBeli) || p.hargaBeli < 0 || !Number.isFinite(p.hargaJual) || p.hargaJual < 0) {
        return { ok: false, error: "Harga beli dan harga jual tidak valid." };
      }
      if (p.hargaJual < p.hargaBeli) {
        return { ok: false, error: "Harga jual tidak boleh lebih rendah dari harga beli." };
      }
      if (!Number.isInteger(p.stok) || p.stok < 0 || !Number.isInteger(p.stokMin) || p.stokMin < 0) {
        return { ok: false, error: "Stok dan batas minimum harus berupa bilangan bulat >= 0." };
      }

      if (mode === "produksi") {
        const res = await apiClient.createProduk({ ...p, nama });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? "Gagal menambah produk." };
        }
        await loadProductionData();
        notify("ok", `Produk "${res.data.nama}" berhasil disimpan ke database.`);
        return { ok: true, data: res.data };
      }

      if (currProduk.some((x) => x.nama.trim().toLowerCase() === nama.toLowerCase())) {
        return { ok: false, error: `Produk "${nama}" sudah terdaftar.` };
      }
      const newId = Math.max(0, ...currProduk.map((x) => x.id)) + 1;
      const created: Produk = { ...p, id: newId, nama };
      setProduk((prev) => [...prev, created]);

      if (created.stok > 0) {
        const mut: MutasiStok = {
          id: makeMutId(),
          produkId: created.id,
          produkNama: created.nama,
          jenis: created.jenis,
          tipe: "masuk",
          jumlah: created.stok,
          stokSebelum: 0,
          stokSesudah: created.stok,
          tanggal: new Date().toISOString(),
          keterangan: "Stok awal produk baru",
          oleh: activeUser?.nama ?? "Sistem",
        };
        setMutasiStok((prev) => [mut, ...prev]);
      }

      notify("ok", `Produk "${created.nama}" berhasil ditambahkan.`);
      return { ok: true, data: created };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const ubahProduk = useCallback(
    async (p: Produk, catatanStok?: string): Promise<ActionResult> => {
      const { user: activeUser, dataMode: mode, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canManageProduct) {
        return { ok: false, error: "Anda tidak memiliki hak akses mengubah produk." };
      }
      const nama = p.nama.trim();
      if (!nama) return { ok: false, error: "Nama produk wajib diisi." };
      if (!Number.isFinite(p.hargaBeli) || p.hargaBeli < 0 || !Number.isFinite(p.hargaJual) || p.hargaJual < 0) {
        return { ok: false, error: "Harga beli dan harga jual tidak valid." };
      }
      if (p.hargaJual < p.hargaBeli) {
        return { ok: false, error: "Harga jual tidak boleh lebih rendah dari harga beli." };
      }
      if (!Number.isInteger(p.stok) || p.stok < 0 || !Number.isInteger(p.stokMin) || p.stokMin < 0) {
        return { ok: false, error: "Stok dan batas minimum harus berupa bilangan bulat >= 0." };
      }

      if (mode === "produksi") {
        const res = await apiClient.updateProduk({ ...p, nama, catatanStok });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok) {
          return { ok: false, error: res.error ?? "Gagal memperbarui produk." };
        }
        await loadProductionData();
        notify("ok", `Data produk "${nama}" diperbarui.`);
        return { ok: true };
      }

      const existing = currProduk.find((x) => x.id === p.id);
      if (!existing) return { ok: false, error: "Produk tidak ditemukan." };
      if (currProduk.some((x) => x.id !== p.id && x.nama.trim().toLowerCase() === nama.toLowerCase())) {
        return { ok: false, error: `Nama produk "${nama}" sudah digunakan produk lain.` };
      }

      const updated: Produk = { ...p, nama };
      setProduk((prev) => prev.map((x) => (x.id === p.id ? updated : x)));

      const delta = updated.stok - existing.stok;
      if (delta !== 0) {
        const mut: MutasiStok = {
          id: makeMutId(),
          produkId: updated.id,
          produkNama: updated.nama,
          jenis: updated.jenis,
          tipe: "penyesuaian",
          jumlah: delta,
          stokSebelum: existing.stok,
          stokSesudah: updated.stok,
          tanggal: new Date().toISOString(),
          keterangan: catatanStok?.trim() || "Penyesuaian stok melalui edit produk",
          oleh: activeUser?.nama ?? "Sistem",
        };
        setMutasiStok((prev) => [mut, ...prev]);
      }

      notify("ok", `Data produk "${updated.nama}" diperbarui.`);
      return { ok: true };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const hapusProduk = useCallback(
    async (id: number): Promise<ActionResult> => {
      const { user: activeUser, dataMode: mode, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canDeleteProduct) {
        const msg = "Hanya Pemilik yang berhak menghapus produk.";
        notify("error", msg);
        return { ok: false, error: msg };
      }
      const target = currProduk.find((x) => x.id === id);

      if (mode === "produksi") {
        const res = await apiClient.deleteProduk(id);
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok) {
          const msg = res.error ?? "Gagal menghapus produk.";
          notify("error", msg);
          return { ok: false, error: msg };
        }
        await loadProductionData();
        notify("info", `Produk "${target?.nama ?? id}" telah dihapus (soft delete).`);
        return { ok: true };
      }

      if (!target) return { ok: false, error: "Produk tidak ditemukan." };
      setProduk((prev) => prev.filter((x) => x.id !== id));
      notify("info", `Produk "${target.nama}" telah dihapus.`);
      return { ok: true };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const catatStokMasuk = useCallback(
    async (id: number, jumlah: number, tanggalIso?: string, keterangan?: string): Promise<ActionResult> => {
      const { user: activeUser, dataMode: mode, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canManageStock) {
        return { ok: false, error: "Anda tidak memiliki hak akses mengelola stok." };
      }
      if (!Number.isInteger(jumlah) || jumlah <= 0) {
        return { ok: false, error: "Jumlah stok masuk harus bilangan bulat lebih dari 0." };
      }
      const target = currProduk.find((x) => x.id === id);
      if (!target) return { ok: false, error: "Produk tidak ditemukan." };

      if (mode === "produksi") {
        const res = await apiClient.catatMutasiStok({
          produkId: id,
          tipe: "masuk",
          jumlah,
          tanggal: tanggalIso || new Date().toISOString(),
          keterangan: keterangan?.trim() || "Penambahan stok masuk",
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok) {
          return { ok: false, error: res.error ?? "Gagal mencatat stok masuk." };
        }
        await loadProductionData();
        notify("ok", `Stok masuk ${target.nama} (+${jumlah}) tersimpan ke database.`);
        return { ok: true };
      }

      const stokSebelum = target.stok;
      const stokSesudah = stokSebelum + jumlah;
      setProduk((prev) => prev.map((x) => (x.id === id ? { ...x, stok: stokSesudah } : x)));

      const mut: MutasiStok = {
        id: makeMutId(),
        produkId: target.id,
        produkNama: target.nama,
        jenis: target.jenis,
        tipe: "masuk",
        jumlah,
        stokSebelum,
        stokSesudah,
        tanggal: tanggalIso || new Date().toISOString(),
        keterangan: keterangan?.trim() || "Penambahan stok masuk",
        oleh: activeUser?.nama ?? "Sistem",
      };
      setMutasiStok((prev) => [mut, ...prev]);
      notify("ok", `Stok masuk ${target.nama} (+${jumlah}) berhasil dicatat.`);
      return { ok: true };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const catatStokKeluar = useCallback(
    async (id: number, jumlah: number, tanggalIso?: string, keterangan?: string): Promise<ActionResult> => {
      const { user: activeUser, dataMode: mode, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canManageStock) {
        return { ok: false, error: "Anda tidak memiliki hak akses mengelola stok." };
      }
      if (!Number.isInteger(jumlah) || jumlah <= 0) {
        return { ok: false, error: "Jumlah stok keluar harus bilangan bulat lebih dari 0." };
      }
      const target = currProduk.find((x) => x.id === id);
      if (!target) return { ok: false, error: "Produk tidak ditemukan." };
      if (jumlah > target.stok) {
        return { ok: false, error: `Stok ${target.nama} tidak mencukupi (tersisa ${target.stok} unit).` };
      }
      if (!keterangan?.trim()) {
        return { ok: false, error: "Alasan/keterangan stok keluar wajib diisi." };
      }

      if (mode === "produksi") {
        const res = await apiClient.catatMutasiStok({
          produkId: id,
          tipe: "keluar",
          jumlah,
          tanggal: tanggalIso || new Date().toISOString(),
          keterangan: keterangan.trim(),
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok) {
          return { ok: false, error: res.error ?? "Gagal mencatat stok keluar." };
        }
        await loadProductionData();
        const stokBaru = res.data?.stokSesudah ?? target.stok - jumlah;
        if (stokBaru <= target.stokMin) {
          notify("warn", `Stok keluar dicatat. Perhatian: stok ${target.nama} menipis (${stokBaru} unit).`);
        } else {
          notify("ok", `Stok keluar ${target.nama} (-${jumlah}) tersimpan ke database.`);
        }
        return { ok: true };
      }

      const stokSebelum = target.stok;
      const stokSesudah = stokSebelum - jumlah;
      setProduk((prev) => prev.map((x) => (x.id === id ? { ...x, stok: stokSesudah } : x)));

      const mut: MutasiStok = {
        id: makeMutId(),
        produkId: target.id,
        produkNama: target.nama,
        jenis: target.jenis,
        tipe: "keluar",
        jumlah: -jumlah,
        stokSebelum,
        stokSesudah,
        tanggal: tanggalIso || new Date().toISOString(),
        keterangan: keterangan.trim(),
        oleh: activeUser?.nama ?? "Sistem",
      };
      setMutasiStok((prev) => [mut, ...prev]);

      if (stokSesudah <= target.stokMin) {
        notify("warn", `Stok keluar dicatat. Perhatian: stok ${target.nama} menipis (${stokSesudah} unit).`);
      } else {
        notify("ok", `Stok keluar ${target.nama} (-${jumlah}) berhasil dicatat.`);
      }
      return { ok: true };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const simpanTransaksi = useCallback(
    async (items: { produkId: number; qty: number }[], bayar: number, pelanggan: string): Promise<SimpanHasil> => {
      const { user: activeUser, dataMode: mode, produk: currProduk, transaksi: currTrx } = stateRef.current;
      if (items.length === 0) return { ok: false, error: "Keranjang masih kosong." };

      for (const it of items) {
        if (!Number.isInteger(it.qty) || it.qty <= 0) {
          return { ok: false, error: "Jumlah (qty) setiap barang harus bilangan bulat minimal 1." };
        }
        const p = currProduk.find((x) => x.id === it.produkId);
        if (!p) return { ok: false, error: "Produk tidak ditemukan." };
        if (it.qty > p.stok) return { ok: false, error: `Stok ${p.nama} tidak mencukupi (tersisa ${p.stok}).` };
      }

      if (mode === "produksi") {
        const res = await apiClient.simpanTransaksi({
          items,
          bayar,
          pelanggan: pelanggan.trim() || "Pelanggan Walk-in",
        });
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? "Gagal menyimpan transaksi." };
        }
        const savedTrx = res.data;
        await loadProductionData();
        notify("ok", `Transaksi ${savedTrx.id} berhasil disimpan ke database.`);
        return { ok: true, trx: savedTrx };
      }

      const lines: ItemTransaksi[] = [];
      for (const it of items) {
        const p = currProduk.find((x) => x.id === it.produkId)!;
        lines.push({
          produkId: p.id,
          nama: p.nama,
          jenis: p.jenis,
          qty: it.qty,
          hargaJual: p.hargaJual,
          hargaBeli: p.hargaBeli,
        });
      }

      const total = lines.reduce((s, x) => s + x.qty * x.hargaJual, 0);
      if (!Number.isFinite(bayar) || bayar < total) return { ok: false, error: "Jumlah uang tunai kurang." };

      const now = new Date();
      const trxId = nextTrxId(
        currTrx.map((t) => t.id),
        now
      );
      const trx: Transaksi = {
        id: trxId,
        waktu: now.toISOString(),
        pelanggan: pelanggan.trim() || "Pelanggan Walk-in",
        kasir: activeUser?.nama ?? "Kasir",
        items: lines,
        total,
        bayar,
        kembalian: bayar - total,
        status: "Selesai",
      };

      const mutasiBaru: MutasiStok[] = [];
      let adaMenipis = false;
      const updatedProduk = currProduk.map((p) => {
        const it = lines.find((l) => l.produkId === p.id);
        if (!it) return p;
        const stokSebelum = p.stok;
        const stokSesudah = stokSebelum - it.qty;
        if (stokSesudah <= p.stokMin) adaMenipis = true;
        mutasiBaru.push({
          id: makeMutId(),
          produkId: p.id,
          produkNama: p.nama,
          jenis: p.jenis,
          tipe: "penjualan",
          jumlah: -it.qty,
          stokSebelum,
          stokSesudah,
          tanggal: now.toISOString(),
          keterangan: `Penjualan ${trx.id}`,
          oleh: activeUser?.nama ?? "Kasir",
        });
        return { ...p, stok: stokSesudah };
      });

      setTransaksi((prev) => [...prev, trx]);
      setProduk(updatedProduk);
      setMutasiStok((prev) => [...mutasiBaru, ...prev]);

      if (adaMenipis) {
        notify("warn", `Transaksi ${trx.id} disimpan. Sebagian stok produk kini menipis/habis!`);
      } else {
        notify("ok", `Transaksi ${trx.id} berhasil disimpan.`);
      }
      return { ok: true, trx };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const batalkanTransaksi = useCallback(
    async (trxId: string, alasan: string): Promise<ActionResult> => {
      const { user: activeUser, dataMode: mode, transaksi: currTrx, produk: currProduk } = stateRef.current;
      if (!getPermissions(activeUser).canCancelTransaction) {
        return { ok: false, error: "Anda tidak memiliki hak akses membatalkan transaksi." };
      }
      if (!alasan.trim()) return { ok: false, error: "Alasan pembatalan wajib diisi." };

      if (mode === "produksi") {
        const res = await apiClient.batalkanTransaksi(trxId, alasan.trim());
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok) {
          return { ok: false, error: res.error ?? "Gagal membatalkan transaksi." };
        }
        await loadProductionData();
        notify("info", `Transaksi ${trxId} dibatalkan dan stok produk dikembalikan.`);
        return { ok: true };
      }

      const target = currTrx.find((t) => t.id === trxId);
      if (!target) return { ok: false, error: "Transaksi tidak ditemukan." };
      if (target.status === "Dibatalkan") return { ok: false, error: "Transaksi ini sudah dibatalkan sebelumnya." };

      const now = new Date().toISOString();
      const mutasiKembali: MutasiStok[] = [];

      const updatedProduk = currProduk.map((p) => {
        const it = target.items.find((i) => i.produkId === p.id);
        if (!it) return p;
        const stokSebelum = p.stok;
        const stokSesudah = stokSebelum + it.qty;
        mutasiKembali.push({
          id: makeMutId(),
          produkId: p.id,
          produkNama: p.nama,
          jenis: p.jenis,
          tipe: "pembatalan",
          jumlah: it.qty,
          stokSebelum,
          stokSesudah,
          tanggal: now,
          keterangan: `Pembatalan ${target.id}: ${alasan.trim()}`,
          oleh: activeUser?.nama ?? "Kasir",
        });
        return { ...p, stok: stokSesudah };
      });

      setTransaksi((prev) =>
        prev.map((t) =>
          t.id === trxId
            ? {
                ...t,
                status: "Dibatalkan",
                dibatalkanOleh: activeUser?.nama ?? "Kasir",
                waktuBatal: now,
                alasanBatal: alasan.trim(),
              }
            : t
        )
      );
      setProduk(updatedProduk);
      if (mutasiKembali.length > 0) {
        setMutasiStok((prev) => [...mutasiKembali, ...prev]);
      }

      notify("info", `Transaksi ${trxId} dibatalkan dan stok produk telah dikembalikan.`);
      return { ok: true };
    },
    [handleUnauthorized, loadProductionData, notify]
  );

  const fetchLaporan = useCallback(
    async (dari: string, sampai: string): Promise<LaporanHasil> => {
      const { dataMode: mode, transaksi: currTrx } = stateRef.current;
      if (mode === "produksi") {
        const res = await apiClient.getLaporan(dari, sampai);
        if (res.status === 401) {
          handleUnauthorized();
          return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
        }
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? "Gagal mengambil laporan." };
        }
        return {
          ok: true,
          transaksi: res.data.transaksi,
          dibatalkanCount: res.data.dibatalkanCount,
        };
      }

      const [a, b] = dari <= sampai ? [dari, sampai] : [sampai, dari];
      const inRange = currTrx.filter((t) => {
        const ymd = localDateInput(new Date(t.waktu));
        return ymd >= a && ymd <= b;
      });
      return {
        ok: true,
        transaksi: inRange.filter((t) => t.status === "Selesai").sort((x, y) => y.waktu.localeCompare(x.waktu)),
        dibatalkanCount: inRange.filter((t) => t.status === "Dibatalkan").length,
      };
    },
    [handleUnauthorized]
  );

  const setDataMode = useCallback(
    async (mode: DataMode): Promise<ActionResult> => {
      const { user: activeUser, dataMode: currentMode, produk: currP, transaksi: currT, mutasiStok: currM } =
        stateRef.current;
      if (!getPermissions(activeUser).canSwitchDataMode) {
        const msg = "Hanya Pemilik yang dapat mengganti mode data (Demo / Produksi).";
        notify("error", msg);
        return { ok: false, error: msg };
      }
      if (mode === currentMode) return { ok: true };

      if (mode === "produksi") {
        if (!isRemoteApiEnabled()) {
          const msg = "NEXT_PUBLIC_API_BASE_URL belum dikonfigurasi untuk Mode Produksi.";
          notify("error", msg);
          return { ok: false, error: msg };
        }
        writeDemoSnapshot({ produk: currP, transaksi: currT, mutasiStok: currM });
        writeDemoUser(null);
        setDataModeState("produksi");
        setProduk([]);
        setTransaksi([]);
        setMutasiStok([]);
        setDataError(null);

        const token = getAuthToken();
        if (!token) {
          setUser(null);
          notify("info", "Beralih ke Mode Produksi. Silakan masuk dengan akun MySQL Anda.");
          return { ok: true };
        }
        const meRes = await apiClient.me();
        if (!meRes.ok || !meRes.data) {
          clearAuthToken();
          setUser(null);
          notify("info", "Beralih ke Mode Produksi. Silakan masuk dengan akun MySQL Anda.");
          return { ok: true };
        }
        setUser(meRes.data);
        await loadProductionData();
        notify("info", "Beralih ke Mode Data Nyata (MySQL Produksi).");
        return { ok: true };
      }

      // Beralih ke Mode Demo: isolasi penuh dari data MySQL Produksi
      const snap = readDemoSnapshot();
      setDataModeState("demo");
      if (activeUser) writeDemoUser(activeUser);
      setProduk(snap.produk);
      setTransaksi(snap.transaksi);
      setMutasiStok(snap.mutasiStok);
      setDataError(null);
      notify("info", "Beralih ke Mode Demo (data simulasi terpisah dari data nyata).");
      return { ok: true };
    },
    [loadProductionData, notify]
  );

  const resetDemoData = useCallback((): ActionResult => {
    const { user: activeUser, dataMode: currentMode } = stateRef.current;
    if (!getPermissions(activeUser).canSwitchDataMode) {
      return { ok: false, error: "Hanya Pemilik yang dapat mereset data demo." };
    }
    if (currentMode !== "demo") {
      return { ok: false, error: "Reset demo hanya tersedia saat berada di Mode Demo." };
    }
    const fresh = defaultDemoSnapshot();
    setProduk(fresh.produk);
    setTransaksi(fresh.transaksi);
    setMutasiStok(fresh.mutasiStok);
    notify("info", "Data Mode Demo berhasil diatur ulang ke kondisi awal.");
    return { ok: true };
  }, [notify]);

  return (
    <StoreCtx.Provider
      value={{
        ready,
        loadingData,
        dataError,
        user,
        dataMode,
        produk,
        transaksi,
        mutasiStok,
        toasts,
        notify,
        dismissToast,
        refreshData,
        login,
        logout,
        tambahProduk,
        ubahProduk,
        hapusProduk,
        catatStokMasuk,
        catatStokKeluar,
        simpanTransaksi,
        batalkanTransaksi,
        fetchLaporan,
        setDataMode,
        resetDemoData,
      }}
    >
      {children}
    </StoreCtx.Provider>
  );
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore harus dipakai di dalam StoreProvider");
  return c;
}
