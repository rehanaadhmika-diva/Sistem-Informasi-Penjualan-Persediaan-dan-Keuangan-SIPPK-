-- =============================================================================
-- Skema Database PostgreSQL & Supabase untuk SIPPK Toko Sari Bunga
-- Jalankan file ini di Supabase Dashboard -> SQL Editor
-- =============================================================================

-- 1. Tabel Profil Pengguna (terhubung ke Supabase Auth auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nama TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  peran TEXT NOT NULL DEFAULT 'Admin' CHECK (peran IN ('Pemilik', 'Admin')),
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel Produk & Kategori (Bunga, Pot, Polybag, Pupuk)
CREATE TABLE IF NOT EXISTS public.produk (
  id BIGSERIAL PRIMARY KEY,
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('Bunga', 'Pot', 'Polybag', 'Pupuk')),
  harga_beli BIGINT NOT NULL CHECK (harga_beli >= 0),
  harga_jual BIGINT NOT NULL,
  stok INTEGER NOT NULL DEFAULT 0 CHECK (stok >= 0),
  stok_min INTEGER NOT NULL DEFAULT 5 CHECK (stok_min >= 0),
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_produk_harga CHECK (harga_jual >= harga_beli)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_produk_nama_lower ON public.produk (LOWER(nama));
CREATE INDEX IF NOT EXISTS idx_produk_jenis ON public.produk (jenis);
CREATE INDEX IF NOT EXISTS idx_produk_aktif_stok ON public.produk (aktif, stok, stok_min);

-- 3. Tabel Header Transaksi POS (Tunai)
CREATE TABLE IF NOT EXISTS public.transaksi (
  id TEXT PRIMARY KEY, -- Format: TRX-YYYYMMDD-XXX
  waktu TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  pelanggan TEXT NOT NULL DEFAULT 'Pelanggan Walk-in',
  user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  kasir_nama TEXT NOT NULL,
  total BIGINT NOT NULL CHECK (total >= 0),
  bayar BIGINT NOT NULL,
  kembalian BIGINT NOT NULL CHECK (kembalian >= 0),
  status TEXT NOT NULL DEFAULT 'Selesai' CHECK (status IN ('Selesai', 'Dibatalkan')),
  dibatalkan_oleh_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  dibatalkan_oleh TEXT NULL,
  waktu_batal TIMESTAMPTZ NULL,
  alasan_batal TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_transaksi_bayar CHECK (bayar >= total)
);

CREATE INDEX IF NOT EXISTS idx_transaksi_waktu ON public.transaksi (waktu DESC);
CREATE INDEX IF NOT EXISTS idx_transaksi_status_waktu ON public.transaksi (status, waktu DESC);

-- 4. Tabel Detail Item Transaksi POS
CREATE TABLE IF NOT EXISTS public.transaksi_detail (
  id BIGSERIAL PRIMARY KEY,
  transaksi_id TEXT NOT NULL REFERENCES public.transaksi(id) ON DELETE CASCADE,
  produk_id BIGINT NULL REFERENCES public.produk(id) ON DELETE SET NULL,
  produk_nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('Bunga', 'Pot', 'Polybag', 'Pupuk')),
  qty INTEGER NOT NULL CHECK (qty > 0),
  harga_jual BIGINT NOT NULL CHECK (harga_jual >= 0),
  harga_beli BIGINT NOT NULL CHECK (harga_beli >= 0)
);

CREATE INDEX IF NOT EXISTS idx_detail_transaksi ON public.transaksi_detail (transaksi_id);
CREATE INDEX IF NOT EXISTS idx_detail_produk ON public.transaksi_detail (produk_id);

-- 5. Tabel Riwayat Mutasi Stok
CREATE TABLE IF NOT EXISTS public.mutasi_stok (
  id BIGSERIAL PRIMARY KEY,
  produk_id BIGINT NULL REFERENCES public.produk(id) ON DELETE SET NULL,
  produk_nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('Bunga', 'Pot', 'Polybag', 'Pupuk')),
  tipe TEXT NOT NULL CHECK (tipe IN ('masuk', 'keluar', 'penjualan', 'pembatalan', 'penyesuaian')),
  jumlah INTEGER NOT NULL,
  stok_sebelum INTEGER NOT NULL,
  stok_sesudah INTEGER NOT NULL,
  tanggal TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  keterangan TEXT NOT NULL,
  user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  oleh TEXT NOT NULL,
  referensi_transaksi_id TEXT NULL REFERENCES public.transaksi(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mutasi_tanggal ON public.mutasi_stok (tanggal DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_mutasi_produk ON public.mutasi_stok (produk_id);
CREATE INDEX IF NOT EXISTS idx_mutasi_tipe ON public.mutasi_stok (tipe);

-- =============================================================================
-- Trigger otomatis membuat profil saat user ditambahkan lewat Supabase Auth
-- =============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nama TEXT;
  v_peran TEXT;
BEGIN
  v_nama := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'nama'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'Pengguna'), '@', 1)
  );
  v_peran := CASE
    WHEN NEW.raw_user_meta_data->>'peran' IN ('Pemilik', 'Admin') THEN NEW.raw_user_meta_data->>'peran'
    WHEN LOWER(COALESCE(NEW.email, '')) = 'pemilik@saribunga.id' THEN 'Pemilik'
    ELSE 'Admin'
  END;

  INSERT INTO public.profiles (id, nama, email, peran, aktif)
  VALUES (NEW.id, v_nama, COALESCE(NEW.email, ''), v_peran, TRUE)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- =============================================================================
-- Helper Otorisasi RBAC
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_active_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesi tidak valid atau belum login.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = auth.uid() AND aktif = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun tidak ditemukan atau tidak aktif.' USING ERRCODE = '42501';
  END IF;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND aktif = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_pemilik()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND aktif = TRUE AND peran = 'Pemilik'
  );
$$;

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaksi_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mutasi_stok ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_self_or_pemilik" ON public.profiles;
CREATE POLICY "profiles_select_self_or_pemilik" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_pemilik());

DROP POLICY IF EXISTS "produk_select_staff" ON public.produk;
CREATE POLICY "produk_select_staff" ON public.produk
  FOR SELECT TO authenticated
  USING (aktif = TRUE AND public.is_active_staff());

DROP POLICY IF EXISTS "mutasi_select_staff" ON public.mutasi_stok;
CREATE POLICY "mutasi_select_staff" ON public.mutasi_stok
  FOR SELECT TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "transaksi_select_staff" ON public.transaksi;
CREATE POLICY "transaksi_select_staff" ON public.transaksi
  FOR SELECT TO authenticated
  USING (public.is_active_staff());

-- Detail transaksi hanya dapat diakses via RPC atau oleh Pemilik langsung agar HPP terlindungi
DROP POLICY IF EXISTS "detail_select_pemilik" ON public.transaksi_detail;
CREATE POLICY "detail_select_pemilik" ON public.transaksi_detail
  FOR SELECT TO authenticated
  USING (public.is_pemilik());

-- =============================================================================
-- RPC Atomik untuk Produk, Stok, Transaksi POS, Pembatalan, dan Laporan
-- =============================================================================

-- 1. Tambah Produk (atau reaktivasi bila pernah dihapus soft-delete)
CREATE OR REPLACE FUNCTION public.rpc_create_produk(
  p_nama TEXT,
  p_jenis TEXT,
  p_harga_beli BIGINT,
  p_harga_jual BIGINT,
  p_stok INTEGER,
  p_stok_min INTEGER DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_nama TEXT;
  v_existing RECORD;
  v_id BIGINT;
BEGIN
  v_user := public.get_active_profile();
  v_nama := TRIM(COALESCE(p_nama, ''));

  IF v_nama = '' OR p_jenis NOT IN ('Bunga', 'Pot', 'Polybag', 'Pupuk') THEN
    RAISE EXCEPTION 'Nama produk dan kategori (Bunga/Pot/Polybag/Pupuk) wajib valid.';
  END IF;
  IF p_harga_beli < 0 OR p_harga_jual < p_harga_beli OR p_stok < 0 OR p_stok_min < 0 THEN
    RAISE EXCEPTION 'Harga jual harus >= harga beli dan stok tidak boleh negatif.';
  END IF;

  SELECT id, aktif INTO v_existing
  FROM public.produk
  WHERE LOWER(nama) = LOWER(v_nama)
  LIMIT 1
  FOR UPDATE;

  IF FOUND AND v_existing.aktif = TRUE THEN
    RAISE EXCEPTION 'Produk "%" sudah terdaftar.', v_nama;
  END IF;

  IF FOUND AND v_existing.aktif = FALSE THEN
    UPDATE public.produk
    SET nama = v_nama,
        jenis = p_jenis,
        harga_beli = p_harga_beli,
        harga_jual = p_harga_jual,
        stok = p_stok,
        stok_min = p_stok_min,
        aktif = TRUE,
        updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.produk (nama, jenis, harga_beli, harga_jual, stok, stok_min)
    VALUES (v_nama, p_jenis, p_harga_beli, p_harga_jual, p_stok, p_stok_min)
    RETURNING id INTO v_id;
  END IF;

  IF p_stok > 0 THEN
    INSERT INTO public.mutasi_stok (
      produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh
    ) VALUES (
      v_id, v_nama, p_jenis, 'masuk', p_stok, 0, p_stok, NOW(), 'Stok awal produk baru', v_user.id, v_user.nama
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_id,
    'nama', v_nama,
    'jenis', p_jenis,
    'hargaBeli', p_harga_beli,
    'hargaJual', p_harga_jual,
    'stok', p_stok,
    'stokMin', p_stok_min
  );
END;
$$;

-- 2. Edit Produk (+ catat penyesuaian stok jika berubah)
CREATE OR REPLACE FUNCTION public.rpc_update_produk(
  p_id BIGINT,
  p_nama TEXT,
  p_jenis TEXT,
  p_harga_beli BIGINT,
  p_harga_jual BIGINT,
  p_stok INTEGER,
  p_stok_min INTEGER,
  p_catatan_stok TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_nama TEXT;
  v_old_stok INTEGER;
  v_delta INTEGER;
  v_ket TEXT;
BEGIN
  v_user := public.get_active_profile();
  v_nama := TRIM(COALESCE(p_nama, ''));

  IF p_id IS NULL OR p_id <= 0 OR v_nama = '' OR p_jenis NOT IN ('Bunga', 'Pot', 'Polybag', 'Pupuk') THEN
    RAISE EXCEPTION 'Data produk tidak valid.';
  END IF;
  IF p_harga_beli < 0 OR p_harga_jual < p_harga_beli OR p_stok < 0 OR p_stok_min < 0 THEN
    RAISE EXCEPTION 'Harga jual harus >= harga beli dan stok tidak boleh negatif.';
  END IF;

  SELECT stok INTO v_old_stok
  FROM public.produk
  WHERE id = p_id AND aktif = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.produk WHERE LOWER(nama) = LOWER(v_nama) AND id <> p_id
  ) THEN
    RAISE EXCEPTION 'Nama produk "%" sudah digunakan produk lain.', v_nama;
  END IF;

  UPDATE public.produk
  SET nama = v_nama,
      jenis = p_jenis,
      harga_beli = p_harga_beli,
      harga_jual = p_harga_jual,
      stok = p_stok,
      stok_min = p_stok_min,
      updated_at = NOW()
  WHERE id = p_id;

  v_delta := p_stok - v_old_stok;
  IF v_delta <> 0 THEN
    v_ket := COALESCE(NULLIF(TRIM(p_catatan_stok), ''), 'Penyesuaian stok melalui edit produk');
    INSERT INTO public.mutasi_stok (
      produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh
    ) VALUES (
      p_id, v_nama, p_jenis, 'penyesuaian', v_delta, v_old_stok, p_stok, NOW(), LEFT(v_ket, 255), v_user.id, v_user.nama
    );
  END IF;

  RETURN jsonb_build_object(
    'id', p_id,
    'nama', v_nama,
    'jenis', p_jenis,
    'hargaBeli', p_harga_beli,
    'hargaJual', p_harga_jual,
    'stok', p_stok,
    'stokMin', p_stok_min
  );
END;
$$;

-- 3. Soft Delete Produk (Khusus Pemilik)
CREATE OR REPLACE FUNCTION public.rpc_delete_produk(p_id BIGINT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
BEGIN
  v_user := public.get_active_profile();
  IF v_user.peran <> 'Pemilik' THEN
    RAISE EXCEPTION 'Hanya Pemilik yang berhak menghapus produk.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.produk
  SET aktif = FALSE, updated_at = NOW()
  WHERE id = p_id AND aktif = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan atau sudah dihapus.';
  END IF;

  RETURN jsonb_build_object('deleted', p_id);
END;
$$;

-- 4. Catat Stok Masuk / Keluar secara atomik
CREATE OR REPLACE FUNCTION public.rpc_catat_mutasi_stok(
  p_produk_id BIGINT,
  p_tipe TEXT,
  p_jumlah INTEGER,
  p_tanggal TIMESTAMPTZ DEFAULT NOW(),
  p_keterangan TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_prod RECORD;
  v_delta INTEGER;
  v_sesudah INTEGER;
  v_ket TEXT;
BEGIN
  v_user := public.get_active_profile();

  IF p_produk_id IS NULL OR p_produk_id <= 0 OR p_tipe NOT IN ('masuk', 'keluar') OR p_jumlah IS NULL OR p_jumlah <= 0 THEN
    RAISE EXCEPTION 'Parameter mutasi stok tidak valid.';
  END IF;

  v_ket := TRIM(COALESCE(p_keterangan, ''));
  IF p_tipe = 'keluar' AND v_ket = '' THEN
    RAISE EXCEPTION 'Alasan stok keluar wajib diisi.';
  END IF;

  SELECT id, nama, jenis, stok INTO v_prod
  FROM public.produk
  WHERE id = p_produk_id AND aktif = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan.';
  END IF;

  v_delta := CASE WHEN p_tipe = 'masuk' THEN p_jumlah ELSE -p_jumlah END;
  v_sesudah := v_prod.stok + v_delta;
  IF v_sesudah < 0 THEN
    RAISE EXCEPTION 'Stok % tidak mencukupi (tersisa %).', v_prod.nama, v_prod.stok;
  END IF;

  UPDATE public.produk
  SET stok = v_sesudah, updated_at = NOW()
  WHERE id = p_produk_id;

  IF v_ket = '' THEN
    v_ket := 'Penambahan stok masuk';
  END IF;

  INSERT INTO public.mutasi_stok (
    produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh
  ) VALUES (
    v_prod.id, v_prod.nama, v_prod.jenis, p_tipe, v_delta, v_prod.stok, v_sesudah, COALESCE(p_tanggal, NOW()), LEFT(v_ket, 255), v_user.id, v_user.nama
  );

  RETURN jsonb_build_object('stokSesudah', v_sesudah);
END;
$$;

-- 5. Simpan Transaksi POS Tunai Atomik
CREATE OR REPLACE FUNCTION public.rpc_simpan_transaksi(
  p_items JSONB,
  p_bayar BIGINT,
  p_pelanggan TEXT DEFAULT 'Pelanggan Walk-in'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_is_pemilik BOOLEAN;
  v_pelanggan TEXT;
  v_item RECORD;
  v_prod RECORD;
  v_total BIGINT := 0;
  v_kembalian BIGINT;
  v_now TIMESTAMPTZ := NOW();
  v_prefix TEXT;
  v_max_seq INTEGER;
  v_trx_id TEXT;
  v_sesudah INTEGER;
  v_resp_items JSONB := '[]'::JSONB;
BEGIN
  v_user := public.get_active_profile();
  v_is_pemilik := (v_user.peran = 'Pemilik');
  v_pelanggan := COALESCE(NULLIF(LEFT(TRIM(COALESCE(p_pelanggan, '')), 120), ''), 'Pelanggan Walk-in');

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang masih kosong.';
  END IF;
  IF p_bayar IS NULL OR p_bayar < 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran tidak valid.';
  END IF;

  -- Agregasi item duplikat terlebih dahulu & kunci baris produk secara terurut untuk mencegah deadlock
  FOR v_item IN
    SELECT (elem->>'produkId')::BIGINT AS produk_id, SUM((elem->>'qty')::INTEGER)::INTEGER AS qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'produkId')::BIGINT
    ORDER BY (elem->>'produkId')::BIGINT
  LOOP
    IF v_item.produk_id IS NULL OR v_item.produk_id <= 0 OR v_item.qty IS NULL OR v_item.qty <= 0 THEN
      RAISE EXCEPTION 'Item dan jumlah transaksi harus bilangan bulat minimal 1.';
    END IF;

    SELECT id, nama, jenis, harga_beli, harga_jual, stok INTO v_prod
    FROM public.produk
    WHERE id = v_item.produk_id AND aktif = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produk tidak ditemukan.';
    END IF;
    IF v_item.qty > v_prod.stok THEN
      RAISE EXCEPTION 'Stok % tidak mencukupi (tersisa %).', v_prod.nama, v_prod.stok;
    END IF;

    v_total := v_total + (v_item.qty::BIGINT * v_prod.harga_jual);
  END LOOP;

  IF p_bayar < v_total THEN
    RAISE EXCEPTION 'Jumlah uang tunai kurang.';
  END IF;

  v_kembalian := p_bayar - v_total;
  v_prefix := 'TRX-' || TO_CHAR(v_now AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '-';

  -- Lock urutan ID hari ini dengan advisory lock agar transaksi bersamaan tidak bentrok
  PERFORM pg_advisory_xact_lock(hashtext(v_prefix));

  SELECT COALESCE(MAX(SUBSTRING(id FROM 14)::INTEGER), 0) INTO v_max_seq
  FROM public.transaksi
  WHERE id LIKE v_prefix || '%';

  v_trx_id := v_prefix || LPAD((v_max_seq + 1)::TEXT, 3, '0');

  INSERT INTO public.transaksi (id, waktu, pelanggan, user_id, kasir_nama, total, bayar, kembalian, status)
  VALUES (v_trx_id, v_now, v_pelanggan, v_user.id, v_user.nama, v_total, p_bayar, v_kembalian, 'Selesai');

  FOR v_item IN
    SELECT (elem->>'produkId')::BIGINT AS produk_id, SUM((elem->>'qty')::INTEGER)::INTEGER AS qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'produkId')::BIGINT
    ORDER BY (elem->>'produkId')::BIGINT
  LOOP
    SELECT id, nama, jenis, harga_beli, harga_jual, stok INTO v_prod
    FROM public.produk
    WHERE id = v_item.produk_id;

    v_sesudah := v_prod.stok - v_item.qty;

    INSERT INTO public.transaksi_detail (transaksi_id, produk_id, produk_nama, jenis, qty, harga_jual, harga_beli)
    VALUES (v_trx_id, v_prod.id, v_prod.nama, v_prod.jenis, v_item.qty, v_prod.harga_jual, v_prod.harga_beli);

    UPDATE public.produk
    SET stok = v_sesudah, updated_at = NOW()
    WHERE id = v_prod.id;

    INSERT INTO public.mutasi_stok (
      produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh, referensi_transaksi_id
    ) VALUES (
      v_prod.id, v_prod.nama, v_prod.jenis, 'penjualan', -v_item.qty, v_prod.stok, v_sesudah, v_now,
      'Penjualan ' || v_trx_id, v_user.id, v_user.nama, v_trx_id
    );

    v_resp_items := v_resp_items || jsonb_build_array(
      jsonb_build_object(
        'produkId', v_prod.id,
        'nama', v_prod.nama,
        'jenis', v_prod.jenis,
        'qty', v_item.qty,
        'hargaJual', v_prod.harga_jual,
        'hargaBeli', CASE WHEN v_is_pemilik THEN v_prod.harga_beli ELSE 0 END
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_trx_id,
    'waktu', v_now,
    'pelanggan', v_pelanggan,
    'kasir', v_user.nama,
    'items', v_resp_items,
    'total', v_total,
    'bayar', p_bayar,
    'kembalian', v_kembalian,
    'status', 'Selesai'
  );
END;
$$;

-- 6. Batalkan Transaksi POS (sekali saja & mengembalikan stok)
CREATE OR REPLACE FUNCTION public.rpc_batalkan_transaksi(
  p_id TEXT,
  p_alasan TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_trx RECORD;
  v_det RECORD;
  v_prod RECORD;
  v_alasan TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_sesudah INTEGER;
BEGIN
  v_user := public.get_active_profile();
  v_alasan := LEFT(TRIM(COALESCE(p_alasan, '')), 255);

  IF TRIM(COALESCE(p_id, '')) = '' OR v_alasan = '' THEN
    RAISE EXCEPTION 'Nomor transaksi dan alasan pembatalan wajib diisi.';
  END IF;

  SELECT * INTO v_trx
  FROM public.transaksi
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;
  IF v_trx.status = 'Dibatalkan' THEN
    RAISE EXCEPTION 'Transaksi sudah dibatalkan sebelumnya.';
  END IF;

  FOR v_det IN
    SELECT * FROM public.transaksi_detail WHERE transaksi_id = p_id ORDER BY id
  LOOP
    IF v_det.produk_id IS NULL THEN
      CONTINUE;
    END IF;

    SELECT id, nama, jenis, stok INTO v_prod
    FROM public.produk
    WHERE id = v_det.produk_id
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_sesudah := v_prod.stok + v_det.qty;
    UPDATE public.produk SET stok = v_sesudah, updated_at = NOW() WHERE id = v_prod.id;

    INSERT INTO public.mutasi_stok (
      produk_id, produk_nama, jenis, tipe, jumlah, stok_sebelum, stok_sesudah, tanggal, keterangan, user_id, oleh, referensi_transaksi_id
    ) VALUES (
      v_prod.id, v_prod.nama, v_prod.jenis, 'pembatalan', v_det.qty, v_prod.stok, v_sesudah, v_now,
      LEFT('Pembatalan ' || p_id || ': ' || v_alasan, 255), v_user.id, v_user.nama, p_id
    );
  END LOOP;

  UPDATE public.transaksi
  SET status = 'Dibatalkan',
      dibatalkan_oleh_id = v_user.id,
      dibatalkan_oleh = v_user.nama,
      waktu_batal = v_now,
      alasan_batal = v_alasan
  WHERE id = p_id;

  RETURN jsonb_build_object(
    'id', p_id,
    'status', 'Dibatalkan',
    'dibatalkanOleh', v_user.nama,
    'waktuBatal', v_now,
    'alasanBatal', v_alasan
  );
END;
$$;

-- 7. Ambil Riwayat Transaksi POS (HPP disamarkan untuk Admin)
CREATE OR REPLACE FUNCTION public.rpc_get_transaksi()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_is_pemilik BOOLEAN;
  v_result JSONB;
BEGIN
  v_user := public.get_active_profile();
  v_is_pemilik := (v_user.peran = 'Pemilik');

  SELECT COALESCE(jsonb_agg(row_json ORDER BY waktu DESC), '[]'::JSONB) INTO v_result
  FROM (
    SELECT
      t.waktu,
      jsonb_build_object(
        'id', t.id,
        'waktu', t.waktu,
        'pelanggan', t.pelanggan,
        'kasir', t.kasir_nama,
        'total', t.total,
        'bayar', t.bayar,
        'kembalian', t.kembalian,
        'status', t.status,
        'dibatalkanOleh', t.dibatalkan_oleh,
        'waktuBatal', t.waktu_batal,
        'alasanBatal', t.alasan_batal,
        'items', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'produkId', COALESCE(d.produk_id, 0),
              'nama', d.produk_nama,
              'jenis', d.jenis,
              'qty', d.qty,
              'hargaJual', d.harga_jual,
              'hargaBeli', CASE WHEN v_is_pemilik THEN d.harga_beli ELSE 0 END
            )
            ORDER BY d.id ASC
          )
          FROM public.transaksi_detail d
          WHERE d.transaksi_id = t.id
        ), '[]'::JSONB)
      ) AS row_json
    FROM public.transaksi t
    ORDER BY t.waktu DESC
    LIMIT 500
  ) sub;

  RETURN v_result;
END;
$$;

-- 8. Ambil Laporan Penjualan & Laba berdasarkan rentang tanggal WIB (HPP disamarkan untuk Admin)
CREATE OR REPLACE FUNCTION public.rpc_get_laporan(
  p_dari DATE,
  p_sampai DATE
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.profiles;
  v_is_pemilik BOOLEAN;
  v_dari DATE;
  v_sampai DATE;
  v_trx JSONB;
  v_batal_cnt INTEGER;
BEGIN
  v_user := public.get_active_profile();
  v_is_pemilik := (v_user.peran = 'Pemilik');

  IF p_dari <= p_sampai THEN
    v_dari := p_dari;
    v_sampai := p_sampai;
  ELSE
    v_dari := p_sampai;
    v_sampai := p_dari;
  END IF;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY waktu DESC), '[]'::JSONB) INTO v_trx
  FROM (
    SELECT
      t.waktu,
      jsonb_build_object(
        'id', t.id,
        'waktu', t.waktu,
        'pelanggan', t.pelanggan,
        'kasir', t.kasir_nama,
        'total', t.total,
        'bayar', t.bayar,
        'kembalian', t.kembalian,
        'status', t.status,
        'items', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'produkId', COALESCE(d.produk_id, 0),
              'nama', d.produk_nama,
              'jenis', d.jenis,
              'qty', d.qty,
              'hargaJual', d.harga_jual,
              'hargaBeli', CASE WHEN v_is_pemilik THEN d.harga_beli ELSE 0 END
            )
            ORDER BY d.id ASC
          )
          FROM public.transaksi_detail d
          WHERE d.transaksi_id = t.id
        ), '[]'::JSONB)
      ) AS row_json
    FROM public.transaksi t
    WHERE t.status = 'Selesai'
      AND (t.waktu AT TIME ZONE 'Asia/Jakarta')::DATE BETWEEN v_dari AND v_sampai
    ORDER BY t.waktu DESC
  ) sub;

  SELECT COUNT(*)::INTEGER INTO v_batal_cnt
  FROM public.transaksi t
  WHERE t.status = 'Dibatalkan'
    AND (t.waktu AT TIME ZONE 'Asia/Jakarta')::DATE BETWEEN v_dari AND v_sampai;

  RETURN jsonb_build_object(
    'transaksi', v_trx,
    'dibatalkanCount', COALESCE(v_batal_cnt, 0)
  );
END;
$$;

-- Izinkan role authenticated mengakses schema, SELECT pada tabel (tetap dibatasi RLS), dan memanggil RPC
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.produk TO authenticated;
GRANT SELECT ON TABLE public.transaksi TO authenticated;
GRANT SELECT ON TABLE public.transaksi_detail TO authenticated;
GRANT SELECT ON TABLE public.mutasi_stok TO authenticated;

REVOKE ALL ON FUNCTION public.get_active_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_pemilik() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_produk(TEXT, TEXT, BIGINT, BIGINT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_update_produk(BIGINT, TEXT, TEXT, BIGINT, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_delete_produk(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_catat_mutasi_stok(BIGINT, TEXT, INTEGER, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_simpan_transaksi(JSONB, BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_batalkan_transaksi(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_transaksi() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_laporan(DATE, DATE) TO authenticated;

-- Backfill profil untuk akun auth.users yang mungkin sudah dibuat sebelum trigger terpasang
INSERT INTO public.profiles (id, nama, email, peran, aktif)
SELECT
  u.id,
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data->>'nama'), ''),
    SPLIT_PART(COALESCE(u.email, 'Pengguna'), '@', 1)
  ),
  COALESCE(u.email, ''),
  CASE
    WHEN u.raw_user_meta_data->>'peran' IN ('Pemilik', 'Admin') THEN u.raw_user_meta_data->>'peran'
    WHEN LOWER(COALESCE(u.email, '')) = 'pemilik@saribunga.id' THEN 'Pemilik'
    ELSE 'Admin'
  END,
  TRUE
FROM auth.users u
ON CONFLICT (id) DO NOTHING;
