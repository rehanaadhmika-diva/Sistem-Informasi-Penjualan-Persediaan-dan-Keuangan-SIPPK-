import { getSupabaseClient, isSupabaseConfigured } from "./supabase";
import { Jenis, MutasiStok, Peran, Produk, TipeMutasiStok, Transaksi, User } from "./types";

export const isRemoteApiEnabled = () => isSupabaseConfigured();

export interface ApiEnvelope<T> {
  ok: boolean;
  status?: number;
  data?: T;
  error?: string;
}

interface SupabaseErrLike {
  message?: string;
  code?: string;
  status?: number;
}

function mapSupabaseError<T>(err: SupabaseErrLike | null | undefined, fallback: string): ApiEnvelope<T> {
  const msg = err?.message ?? fallback;
  const code = err?.code ?? "";

  if (
    msg.includes("Failed to fetch") ||
    msg.includes("NetworkError") ||
    msg.includes("fetch failed")
  ) {
    return {
      ok: false,
      status: 0,
      error: "Tidak dapat terhubung ke server Supabase. Periksa koneksi internet Anda.",
    };
  }

  if (
    code === "PGRST205" ||
    code === "PGRST202" ||
    msg.includes("Could not find the table") ||
    msg.includes("Could not find the function")
  ) {
    return {
      ok: false,
      status: 500,
      error: "Skema tabel/fungsi Supabase belum tersedia. Jalankan file supabase/schema.sql di Supabase SQL Editor.",
    };
  }

  if (
    err?.status === 401 ||
    code === "42501" && msg.toLowerCase().includes("sesi") ||
    msg.toLowerCase().includes("jwt") ||
    msg.toLowerCase().includes("not authenticated") ||
    msg.toLowerCase().includes("sesi tidak valid")
  ) {
    return {
      ok: false,
      status: 401,
      error: msg,
    };
  }

  if (code === "42501" || err?.status === 403) {
    return {
      ok: false,
      status: 403,
      error: msg,
    };
  }

  return {
    ok: false,
    status: err?.status ?? 400,
    error: msg || fallback,
  };
}

export const apiClient = {
  async login(email: string, password: string): Promise<ApiEnvelope<{ user: User; token: string }>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    try {
      const { data, error } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.user || !data.session) {
        const raw = error?.message ?? "";
        if (raw.toLowerCase().includes("invalid login credentials")) {
          return { ok: false, status: 401, error: "Email atau kata sandi salah." };
        }
        if (raw.toLowerCase().includes("email not confirmed")) {
          return { ok: false, status: 401, error: "Email belum dikonfirmasi di Supabase Auth." };
        }
        return mapSupabaseError(error, "Gagal masuk ke Supabase.");
      }

      const { data: profile, error: profErr } = await sb
        .from("profiles")
        .select("nama, email, peran, aktif")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profErr) {
        await sb.auth.signOut().catch(() => undefined);
        return mapSupabaseError(profErr, "Gagal membaca profil pengguna.");
      }

      if (!profile || !profile.aktif) {
        await sb.auth.signOut().catch(() => undefined);
        return {
          ok: false,
          status: 401,
          error: "Profil akun tidak ditemukan atau tidak aktif di tabel profiles.",
        };
      }

      return {
        ok: true,
        status: 200,
        data: {
          user: {
            email: String(profile.email),
            nama: String(profile.nama),
            peran: profile.peran as Peran,
          },
          token: data.session.access_token,
        },
      };
    } catch {
      return mapSupabaseError({ message: "Failed to fetch" }, "Gagal menghubungi Supabase.");
    }
  },

  async me(): Promise<ApiEnvelope<User>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    try {
      const { data: sessionData } = await sb.auth.getSession();
      if (!sessionData.session) {
        return { ok: false, status: 401, error: "Belum login." };
      }

      const { data: userData, error: userErr } = await sb.auth.getUser();
      if (userErr || !userData.user) {
        await sb.auth.signOut().catch(() => undefined);
        return { ok: false, status: 401, error: "Sesi tidak valid atau kedaluwarsa." };
      }

      const { data: profile, error: profErr } = await sb
        .from("profiles")
        .select("nama, email, peran, aktif")
        .eq("id", userData.user.id)
        .maybeSingle();

      if (profErr) {
        return mapSupabaseError(profErr, "Gagal memverifikasi profil pengguna.");
      }

      if (!profile || !profile.aktif) {
        await sb.auth.signOut().catch(() => undefined);
        return { ok: false, status: 401, error: "Akun tidak aktif atau belum terdaftar di tabel profiles." };
      }

      return {
        ok: true,
        status: 200,
        data: {
          email: String(profile.email),
          nama: String(profile.nama),
          peran: profile.peran as Peran,
        },
      };
    } catch {
      return mapSupabaseError({ message: "Failed to fetch" }, "Gagal memeriksa sesi.");
    }
  },

  async logout(): Promise<ApiEnvelope<{ loggedOut: boolean }>> {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut().catch(() => undefined);
    }
    return { ok: true, status: 200, data: { loggedOut: true } };
  },

  async getProduk(): Promise<ApiEnvelope<Produk[]>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb
      .from("produk")
      .select("id, nama, jenis, harga_beli, harga_jual, stok, stok_min")
      .eq("aktif", true)
      .order("id", { ascending: true });

    if (error) return mapSupabaseError(error, "Gagal mengambil daftar produk.");

    const list: Produk[] = (data ?? []).map((r) => ({
      id: Number(r.id),
      nama: String(r.nama),
      jenis: r.jenis as Jenis,
      hargaBeli: Number(r.harga_beli),
      hargaJual: Number(r.harga_jual),
      stok: Number(r.stok),
      stokMin: Number(r.stok_min),
    }));

    return { ok: true, status: 200, data: list };
  },

  async createProduk(payload: Omit<Produk, "id">): Promise<ApiEnvelope<Produk>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_create_produk", {
      p_nama: payload.nama,
      p_jenis: payload.jenis,
      p_harga_beli: payload.hargaBeli,
      p_harga_jual: payload.hargaJual,
      p_stok: payload.stok,
      p_stok_min: payload.stokMin,
    });

    if (error) return mapSupabaseError(error, "Gagal menambah produk.");
    return { ok: true, status: 201, data: data as Produk };
  },

  async updateProduk(payload: Produk & { catatanStok?: string }): Promise<ApiEnvelope<Produk>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_update_produk", {
      p_id: payload.id,
      p_nama: payload.nama,
      p_jenis: payload.jenis,
      p_harga_beli: payload.hargaBeli,
      p_harga_jual: payload.hargaJual,
      p_stok: payload.stok,
      p_stok_min: payload.stokMin,
      p_catatan_stok: payload.catatanStok ?? null,
    });

    if (error) return mapSupabaseError(error, "Gagal memperbarui produk.");
    return { ok: true, status: 200, data: data as Produk };
  },

  async deleteProduk(id: number): Promise<ApiEnvelope<{ deleted: number }>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_delete_produk", { p_id: id });
    if (error) return mapSupabaseError(error, "Gagal menghapus produk.");
    return { ok: true, status: 200, data: data as { deleted: number } };
  },

  async getMutasiStok(): Promise<ApiEnvelope<MutasiStok[]>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb
      .from("mutasi_stok")
      .select("id, produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, oleh")
      .order("tanggal", { ascending: false })
      .order("id", { ascending: false })
      .limit(300);

    if (error) return mapSupabaseError(error, "Gagal mengambil riwayat mutasi stok.");

    const list: MutasiStok[] = (data ?? []).map((r) => ({
      id: `MUT-${r.id}`,
      produkId: Number(r.produk_id ?? 0),
      produkNama: String(r.produk_nama),
      jenis: r.jenis as Jenis,
      tipe: r.tipe as TipeMutasiStok,
      jumlah: Number(r.jumlah),
      stokSebelum: Number(r.stok_sebelum),
      stokSesudah: Number(r.stok_sesudah),
      tanggal: String(r.tanggal),
      keterangan: String(r.keterangan),
      oleh: String(r.oleh),
    }));

    return { ok: true, status: 200, data: list };
  },

  async catatMutasiStok(payload: {
    produkId: number;
    tipe: "masuk" | "keluar";
    jumlah: number;
    tanggal: string;
    keterangan: string;
  }): Promise<ApiEnvelope<{ stokSesudah: number }>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_catat_mutasi_stok", {
      p_produk_id: payload.produkId,
      p_tipe: payload.tipe,
      p_jumlah: payload.jumlah,
      p_tanggal: payload.tanggal,
      p_keterangan: payload.keterangan,
    });

    if (error) return mapSupabaseError(error, "Gagal mencatat mutasi stok.");
    return { ok: true, status: 201, data: data as { stokSesudah: number } };
  },

  async getTransaksi(): Promise<ApiEnvelope<Transaksi[]>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_get_transaksi");
    if (error) return mapSupabaseError(error, "Gagal mengambil riwayat transaksi.");
    return { ok: true, status: 200, data: (data ?? []) as Transaksi[] };
  },

  async simpanTransaksi(payload: {
    items: { produkId: number; qty: number }[];
    bayar: number;
    pelanggan: string;
  }): Promise<ApiEnvelope<Transaksi>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_simpan_transaksi", {
      p_items: payload.items,
      p_bayar: payload.bayar,
      p_pelanggan: payload.pelanggan,
    });

    if (error) return mapSupabaseError(error, "Gagal menyimpan transaksi POS.");
    return { ok: true, status: 201, data: data as Transaksi };
  },

  async batalkanTransaksi(
    id: string,
    alasan: string
  ): Promise<
    ApiEnvelope<{
      id: string;
      status: "Dibatalkan";
      dibatalkanOleh: string;
      waktuBatal: string | null;
      alasanBatal: string;
    }>
  > {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_batalkan_transaksi", {
      p_id: id,
      p_alasan: alasan,
    });

    if (error) return mapSupabaseError(error, "Gagal membatalkan transaksi.");
    return {
      ok: true,
      status: 200,
      data: data as {
        id: string;
        status: "Dibatalkan";
        dibatalkanOleh: string;
        waktuBatal: string | null;
        alasanBatal: string;
      },
    };
  },

  async getLaporan(
    dari: string,
    sampai: string
  ): Promise<ApiEnvelope<{ transaksi: Transaksi[]; dibatalkanCount: number }>> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, status: 0, error: "Konfigurasi Supabase belum tersedia." };

    const { data, error } = await sb.rpc("rpc_get_laporan", {
      p_dari: dari,
      p_sampai: sampai,
    });

    if (error) return mapSupabaseError(error, "Gagal mengambil laporan.");
    return { ok: true, status: 200, data: data as { transaksi: Transaksi[]; dibatalkanCount: number } };
  },
};
