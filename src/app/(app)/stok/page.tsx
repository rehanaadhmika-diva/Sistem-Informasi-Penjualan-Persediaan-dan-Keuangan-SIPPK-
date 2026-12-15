"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { getPermissions } from "@/lib/auth";
import { localDateInput, rupiah, tanggalJam } from "@/lib/format";
import { useStore } from "@/lib/store";
import { JENIS_LIST, Jenis, Produk, TipeMutasiStok } from "@/lib/types";
import { EMOJI, LABEL_MUTASI, StatusStok, statusStok } from "@/lib/ui";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";

type Form = { nama: string; jenis: Jenis; hargaBeli: string; hargaJual: string; stok: string; stokMin: string };
const KOSONG: Form = { nama: "", jenis: "Bunga", hargaBeli: "", hargaJual: "", stok: "", stokMin: "5" };
const PER_HAL = 7;
const PER_HAL_MUT = 8;

function toTanggalIso(dateInput: string) {
  if (!dateInput) return new Date().toISOString();
  const [y, m, d] = dateInput.split("-").map(Number);
  const now = new Date();
  const dt = new Date(y, (m || 1) - 1, d || 1, now.getHours(), now.getMinutes(), now.getSeconds());
  return dt.toISOString();
}

export default function StokPage() {
  const {
    user,
    loadingData,
    produk,
    mutasiStok,
    tambahProduk,
    ubahProduk,
    hapusProduk,
    catatStokMasuk,
    catatStokKeluar,
  } = useStore();
  const perms = getPermissions(user);

  const [tab, setTab] = useState<"produk" | "riwayat">("produk");
  const [cari, setCari] = useState("");
  const [filter, setFilter] = useState<Jenis | "Semua">("Semua");
  const [status, setStatus] = useState<StatusStok | "semua">("semua");
  const [hal, setHal] = useState(1);

  const [cariMut, setCariMut] = useState("");
  const [tipeMut, setTipeMut] = useState<TipeMutasiStok | "semua">("semua");
  const [halMut, setHalMut] = useState(1);

  const [editing, setEditing] = useState<Produk | "baru" | null>(null);
  const [form, setForm] = useState<Form>(KOSONG);
  const [catatanEditStok, setCatatanEditStok] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittingForm, setSubmittingForm] = useState(false);

  const [stokMasukTarget, setStokMasukTarget] = useState<Produk | null>(null);
  const [jumlahMasuk, setJumlahMasuk] = useState("");
  const [tglMasuk, setTglMasuk] = useState(() => localDateInput());
  const [ketMasuk, setKetMasuk] = useState("");
  const [errMasuk, setErrMasuk] = useState<string | null>(null);
  const [submittingMasuk, setSubmittingMasuk] = useState(false);

  const [stokKeluarTarget, setStokKeluarTarget] = useState<Produk | null>(null);
  const [jumlahKeluar, setJumlahKeluar] = useState("");
  const [tglKeluar, setTglKeluar] = useState(() => localDateInput());
  const [ketKeluar, setKetKeluar] = useState("");
  const [errKeluar, setErrKeluar] = useState<string | null>(null);
  const [submittingKeluar, setSubmittingKeluar] = useState(false);

  const [hapusTarget, setHapusTarget] = useState<Produk | null>(null);
  const [submittingHapus, setSubmittingHapus] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("status");
    if (q === "aman" || q === "menipis" || q === "habis") {
      setStatus(q);
    }
  }, []);

  const tampil = useMemo(
    () =>
      produk.filter(
        (p) =>
          (filter === "Semua" || p.jenis === filter) &&
          (status === "semua" || statusStok(p) === status) &&
          p.nama.toLowerCase().includes(cari.trim().toLowerCase())
      ),
    [produk, filter, status, cari]
  );

  const jmlHal = Math.max(1, Math.ceil(tampil.length / PER_HAL));
  useEffect(() => {
    if (hal > jmlHal) setHal(jmlHal);
  }, [hal, jmlHal]);
  const halaman = tampil.slice((hal - 1) * PER_HAL, hal * PER_HAL);

  const mutasiTampil = useMemo(
    () =>
      mutasiStok.filter(
        (m) =>
          (tipeMut === "semua" || m.tipe === tipeMut) &&
          (m.produkNama.toLowerCase().includes(cariMut.trim().toLowerCase()) ||
            m.keterangan.toLowerCase().includes(cariMut.trim().toLowerCase()))
      ),
    [mutasiStok, tipeMut, cariMut]
  );

  const jmlHalMut = Math.max(1, Math.ceil(mutasiTampil.length / PER_HAL_MUT));
  useEffect(() => {
    if (halMut > jmlHalMut) setHalMut(jmlHalMut);
  }, [halMut, jmlHalMut]);
  const halamanMut = mutasiTampil.slice((halMut - 1) * PER_HAL_MUT, halMut * PER_HAL_MUT);

  const aman = produk.filter((p) => statusStok(p) === "aman").length;
  const menipis = produk.filter((p) => statusStok(p) === "menipis").length;
  const habis = produk.filter((p) => statusStok(p) === "habis").length;

  function bukaForm(p: Produk | "baru") {
    setError(null);
    setCatatanEditStok("");
    setEditing(p);
    setForm(
      p === "baru"
        ? KOSONG
        : {
            nama: p.nama,
            jenis: p.jenis,
            hargaBeli: String(p.hargaBeli),
            hargaJual: String(p.hargaJual),
            stok: String(p.stok),
            stokMin: String(p.stokMin),
          }
    );
  }

  async function simpan(e: FormEvent) {
    e.preventDefault();
    if (submittingForm) return;
    const hargaBeli = Number(form.hargaBeli);
    const hargaJual = Number(form.hargaJual);
    const stok = Number(form.stok);
    const stokMin = Number(form.stokMin);
    if (!form.nama.trim()) return setError("Nama produk wajib diisi.");
    if (
      [hargaBeli, hargaJual, stok, stokMin].some((n) => !Number.isFinite(n) || n < 0) ||
      form.hargaBeli === "" ||
      form.hargaJual === "" ||
      form.stok === "" ||
      form.stokMin === ""
    ) {
      return setError("Harga dan stok wajib diisi dengan angka tidak negatif.");
    }
    if (!Number.isInteger(stok) || !Number.isInteger(stokMin)) {
      return setError("Stok dan batas minimum stok harus berupa bilangan bulat.");
    }
    if (hargaJual < hargaBeli) return setError("Harga jual lebih rendah dari harga beli (modal).");

    const data = { nama: form.nama.trim(), jenis: form.jenis, hargaBeli, hargaJual, stok, stokMin };
    setSubmittingForm(true);
    setError(null);
    const res =
      editing === "baru"
        ? await tambahProduk(data)
        : editing
          ? await ubahProduk({ ...editing, ...data }, catatanEditStok)
          : null;
    setSubmittingForm(false);

    if (res && !res.ok) {
      setError(res.error);
      return;
    }
    setEditing(null);
  }

  function bukaStokMasuk(p: Produk) {
    setStokMasukTarget(p);
    setJumlahMasuk("");
    setTglMasuk(localDateInput());
    setKetMasuk("");
    setErrMasuk(null);
  }

  async function simpanStokMasuk(e: FormEvent) {
    e.preventDefault();
    if (!stokMasukTarget || submittingMasuk) return;
    const n = Number(jumlahMasuk);
    setSubmittingMasuk(true);
    setErrMasuk(null);
    const res = await catatStokMasuk(stokMasukTarget.id, n, toTanggalIso(tglMasuk), ketMasuk);
    setSubmittingMasuk(false);
    if (!res.ok) {
      setErrMasuk(res.error);
      return;
    }
    setStokMasukTarget(null);
  }

  function bukaStokKeluar(p: Produk) {
    setStokKeluarTarget(p);
    setJumlahKeluar("");
    setTglKeluar(localDateInput());
    setKetKeluar("");
    setErrKeluar(null);
  }

  async function simpanStokKeluar(e: FormEvent) {
    e.preventDefault();
    if (!stokKeluarTarget || submittingKeluar) return;
    const n = Number(jumlahKeluar);
    setSubmittingKeluar(true);
    setErrKeluar(null);
    const res = await catatStokKeluar(stokKeluarTarget.id, n, toTanggalIso(tglKeluar), ketKeluar);
    setSubmittingKeluar(false);
    if (!res.ok) {
      setErrKeluar(res.error);
      return;
    }
    setStokKeluarTarget(null);
  }

  async function konfirmasiHapus() {
    if (!hapusTarget || submittingHapus) return;
    setSubmittingHapus(true);
    const res = await hapusProduk(hapusTarget.id);
    setSubmittingHapus(false);
    if (res.ok) {
      setHapusTarget(null);
    }
  }

  function ekspor() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const baris =
      tab === "produk"
        ? [
            ["Nama", "Jenis", "Harga Beli", "Harga Jual", "Stok", "Batas Minimum", "Status"],
            ...tampil.map((p) => [p.nama, p.jenis, p.hargaBeli, p.hargaJual, p.stok, p.stokMin, statusStok(p)]),
          ]
        : [
            ["Waktu", "Produk", "Kategori", "Jenis Mutasi", "Perubahan", "Stok Sebelum", "Stok Sesudah", "Keterangan", "Petugas"],
            ...mutasiTampil.map((m) => [
              tanggalJam(m.tanggal),
              m.produkNama,
              m.jenis,
              LABEL_MUTASI[m.tipe],
              m.jumlah,
              m.stokSebelum,
              m.stokSesudah,
              m.keterangan,
              m.oleh,
            ]),
          ];
    const csv = "\uFEFF" + baris.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = tab === "produk" ? "stok-produk.csv" : "riwayat-mutasi-stok.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const stokBerubahSaatEdit = editing && editing !== "baru" && Number(form.stok) !== editing.stok;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <Icon name="box" size={14} /> Katalog Inventaris
          </div>
          <h1>Manajemen Stok &amp; Produk</h1>
          <p>Pantau persediaan bunga dan perlengkapan berkebun, catat stok masuk/keluar, dan atur batas minimum stok.</p>
        </div>
        <div className="toolbar">
          <button className="btn" onClick={ekspor}>
            <Icon name="download" size={18} /> Ekspor CSV
          </button>
          <button className="btn primary" onClick={() => bukaForm("baru")}>
            <Icon name="plus" size={18} /> Tambah Produk Baru
          </button>
        </div>
      </div>

      <div className="grid-4">
        <div className="card stat">
          <div className="top">
            <span className="label">Total Produk Aktif</span>
            <span className="ico">
              <Icon name="leaf" />
            </span>
          </div>
          <div className="value">
            {produk.length}
            <small>Barang</small>
          </div>
          <div className="foot">{JENIS_LIST.length} kategori perlengkapan</div>
        </div>
        <div className="card stat">
          <div className="top">
            <span className="label">Stok Aman</span>
            <span className="ico">
              <Icon name="check" />
            </span>
          </div>
          <div className="value">
            {aman}
            <small>Barang</small>
          </div>
          <div className="foot">Di atas batas minimum</div>
        </div>
        <div className="card stat">
          <div className="top">
            <span className="label">Stok Menipis</span>
            <span className="ico" style={{ background: "var(--warning-bg)", color: "var(--warning)" }}>
              <Icon name="warning" />
            </span>
          </div>
          <div className="value" style={{ color: "var(--warning)" }}>
            {menipis}
            <small>Barang</small>
          </div>
          <div className="foot">Stok ≤ batas minimum</div>
        </div>
        <div className="card stat alert">
          <div className="top">
            <span className="label">Stok Habis</span>
            <span className="ico">
              <Icon name="warning" />
            </span>
          </div>
          <div className="value">
            {habis}
            <small style={{ color: "var(--rose)" }}>Barang</small>
          </div>
          <div className="foot" style={{ color: "var(--rose)" }}>
            Tidak bisa dijual
          </div>
        </div>
      </div>

      {menipis + habis > 0 && (
        <div className="banner">
          <Icon name="warning" size={18} />
          <span>
            {menipis + habis} produk berada pada atau di bawah batas minimum stok ({habis} habis, {menipis} menipis). Lakukan pembelian ulang.
          </span>
        </div>
      )}

      <div className="tabs">
        <button className={`tab ${tab === "produk" ? "active" : ""}`} onClick={() => setTab("produk")}>
          <Icon name="leaf" size={18} /> Daftar Produk &amp; Stok
        </button>
        <button className={`tab ${tab === "riwayat" ? "active" : ""}`} onClick={() => setTab("riwayat")}>
          <Icon name="history" size={18} /> Riwayat Perubahan Stok ({mutasiStok.length})
        </button>
      </div>

      {tab === "produk" ? (
        <div className="card">
          <div className="toolbar" style={{ marginBottom: 16 }}>
            <div className="search">
              <span className="ico">
                <Icon name="search" size={18} />
              </span>
              <input
                placeholder="Cari nama barang…"
                value={cari}
                onChange={(e) => {
                  setCari(e.target.value);
                  setHal(1);
                }}
              />
            </div>
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as Jenis | "Semua");
                setHal(1);
              }}
            >
              <option value="Semua">Semua Kategori</option>
              {JENIS_LIST.map((j) => (
                <option key={j}>{j}</option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as StatusStok | "semua");
                setHal(1);
              }}
            >
              <option value="semua">Semua Status Stok</option>
              <option value="aman">Aman</option>
              <option value="menipis">Menipis</option>
              <option value="habis">Habis</option>
            </select>
          </div>

          {loadingData && produk.length === 0 ? (
            <div className="empty">Memuat daftar produk dari server…</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nama Produk</th>
                    <th>Kategori</th>
                    <th className="num">Modal (Beli)</th>
                    <th className="num">Harga Jual</th>
                    <th>Stok Saat Ini</th>
                    <th className="num">Min.</th>
                    <th className="num">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {halaman.map((p) => {
                    const st = statusStok(p);
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="prod-cell">
                            <div className="thumb-sm">{EMOJI[p.jenis]}</div>
                            <div>
                              <b>{p.nama}</b>
                              {st !== "aman" && (
                                <div style={{ color: "var(--rose)", fontSize: 11, fontWeight: 700 }}>
                                  RESTOK {st === "habis" ? "URGEN" : "SEGERA"}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="badge cat">{p.jenis}</span>
                        </td>
                        <td className="num mono">{rupiah(p.hargaBeli)}</td>
                        <td className="num mono">
                          <b>{rupiah(p.hargaJual)}</b>
                        </td>
                        <td>
                          <span className={`badge ${st === "aman" ? "" : st === "menipis" ? "warn" : "crit"}`}>
                            {st === "aman" ? <i className="dot" /> : <Icon name="warning" size={12} />} {p.stok} unit
                          </span>
                        </td>
                        <td className="num muted">{p.stokMin}</td>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          <button className="btn small" onClick={() => bukaForm(p)} title="Edit produk">
                            <Icon name="edit" size={14} /> Edit
                          </button>{" "}
                          <button className="btn small primary" onClick={() => bukaStokMasuk(p)} title="Catat stok masuk">
                            <Icon name="plus" size={14} /> Masuk
                          </button>{" "}
                          <button
                            className="btn small"
                            onClick={() => bukaStokKeluar(p)}
                            disabled={p.stok <= 0}
                            title="Catat stok keluar (rusak/layu/pakai)"
                          >
                            <Icon name="minus" size={14} /> Keluar
                          </button>{" "}
                          {perms.canDeleteProduct ? (
                            <button
                              className="btn small danger"
                              aria-label={`Hapus ${p.nama}`}
                              onClick={() => setHapusTarget(p)}
                              title="Hapus produk"
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          ) : (
                            <button
                              className="btn small"
                              disabled
                              title="Hanya Pemilik yang dapat menghapus produk"
                              aria-label={`Hapus ${p.nama} (khusus Pemilik)`}
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {tampil.length === 0 && (
                <div className="empty">
                  {produk.length === 0
                    ? "Belum ada produk terdaftar. Klik 'Tambah Produk Baru' untuk memulai."
                    : "Produk tidak ditemukan sesuai filter."}
                </div>
              )}
            </div>
          )}

          <div className="pager">
            <span>
              Menampilkan {tampil.length === 0 ? 0 : (hal - 1) * PER_HAL + 1}–{Math.min(hal * PER_HAL, tampil.length)} dari{" "}
              {tampil.length} produk
            </span>
            <div className="pages">
              <button disabled={hal === 1} onClick={() => setHal(hal - 1)}>
                Sebelumnya
              </button>
              {Array.from({ length: jmlHal }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === hal ? "active" : ""} onClick={() => setHal(n)}>
                  {n}
                </button>
              ))}
              <button disabled={hal === jmlHal} onClick={() => setHal(hal + 1)}>
                Selanjutnya
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="toolbar" style={{ marginBottom: 16 }}>
            <div className="search">
              <span className="ico">
                <Icon name="search" size={18} />
              </span>
              <input
                placeholder="Cari nama produk atau keterangan…"
                value={cariMut}
                onChange={(e) => {
                  setCariMut(e.target.value);
                  setHalMut(1);
                }}
              />
            </div>
            <select
              value={tipeMut}
              onChange={(e) => {
                setTipeMut(e.target.value as TipeMutasiStok | "semua");
                setHalMut(1);
              }}
            >
              <option value="semua">Semua Jenis Mutasi</option>
              <option value="masuk">Stok Masuk</option>
              <option value="keluar">Stok Keluar</option>
              <option value="penjualan">Penjualan POS</option>
              <option value="pembatalan">Batal Transaksi</option>
              <option value="penyesuaian">Penyesuaian</option>
            </select>
          </div>

          {loadingData && mutasiStok.length === 0 ? (
            <div className="empty">Memuat riwayat mutasi stok dari server…</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tanggal &amp; Jam</th>
                    <th>Produk</th>
                    <th>Jenis Mutasi</th>
                    <th className="num">Perubahan</th>
                    <th className="num">Stok Awal → Akhir</th>
                    <th>Keterangan</th>
                    <th>Petugas</th>
                  </tr>
                </thead>
                <tbody>
                  {halamanMut.map((m) => (
                    <tr key={m.id}>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {tanggalJam(m.tanggal)}
                      </td>
                      <td>
                        <b>{m.produkNama}</b>
                        <div className="muted" style={{ fontSize: 11 }}>
                          {m.jenis}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            m.tipe === "masuk" || m.tipe === "pembatalan"
                              ? ""
                              : m.tipe === "keluar"
                                ? "crit"
                                : m.tipe === "penyesuaian"
                                  ? "warn"
                                  : "cat"
                          }`}
                        >
                          {LABEL_MUTASI[m.tipe]}
                        </span>
                      </td>
                      <td className="num mono">
                        <b style={{ color: m.jumlah >= 0 ? "var(--ok-ink)" : "var(--rose-ink)" }}>
                          {m.jumlah >= 0 ? `+${m.jumlah}` : m.jumlah}
                        </b>
                      </td>
                      <td className="num mono muted">
                        {m.stokSebelum} → <b style={{ color: "var(--ink)" }}>{m.stokSesudah}</b>
                      </td>
                      <td>{m.keterangan}</td>
                      <td>{m.oleh}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {mutasiTampil.length === 0 && <div className="empty">Belum ada riwayat perubahan stok.</div>}
            </div>
          )}

          <div className="pager">
            <span>
              Menampilkan {mutasiTampil.length === 0 ? 0 : (halMut - 1) * PER_HAL_MUT + 1}–
              {Math.min(halMut * PER_HAL_MUT, mutasiTampil.length)} dari {mutasiTampil.length} catatan
            </span>
            <div className="pages">
              <button disabled={halMut === 1} onClick={() => setHalMut(halMut - 1)}>
                Sebelumnya
              </button>
              <button className="active">{halMut}</button>
              <span style={{ alignSelf: "center" }}>/ {jmlHalMut}</span>
              <button disabled={halMut === jmlHalMut} onClick={() => setHalMut(halMut + 1)}>
                Selanjutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <Modal title={editing === "baru" ? "Tambah Produk Baru" : "Edit Produk"} onClose={() => !submittingForm && setEditing(null)}>
          <form onSubmit={simpan}>
            {error && <div className="error">{error}</div>}
            <label className="field">
              Nama produk
              <input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} disabled={submittingForm} />
            </label>
            <label className="field">
              Kategori
              <select value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as Jenis })} disabled={submittingForm}>
                {JENIS_LIST.map((j) => (
                  <option key={j}>{j}</option>
                ))}
              </select>
            </label>
            <div className="row">
              <label className="field">
                Harga beli (modal)
                <input
                  type="number"
                  min={0}
                  value={form.hargaBeli}
                  onChange={(e) => setForm({ ...form, hargaBeli: e.target.value })}
                  disabled={submittingForm}
                />
              </label>
              <label className="field">
                Harga jual
                <input
                  type="number"
                  min={0}
                  value={form.hargaJual}
                  onChange={(e) => setForm({ ...form, hargaJual: e.target.value })}
                  disabled={submittingForm}
                />
              </label>
              <label className="field">
                Stok saat ini
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.stok}
                  onChange={(e) => setForm({ ...form, stok: e.target.value })}
                  disabled={submittingForm}
                />
              </label>
              <label className="field">
                Batas minimum stok
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.stokMin}
                  onChange={(e) => setForm({ ...form, stokMin: e.target.value })}
                  disabled={submittingForm}
                />
              </label>
            </div>
            {stokBerubahSaatEdit && (
              <label className="field">
                Catatan penyesuaian stok (opsional)
                <input
                  value={catatanEditStok}
                  onChange={(e) => setCatatanEditStok(e.target.value)}
                  placeholder="Misal: hasil stok opname fisik"
                  disabled={submittingForm}
                />
              </label>
            )}
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setEditing(null)} disabled={submittingForm}>
                Batal
              </button>
              <button type="submit" className="btn primary" disabled={submittingForm}>
                {submittingForm ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {stokMasukTarget && (
        <Modal title={`Stok Masuk · ${stokMasukTarget.nama}`} onClose={() => !submittingMasuk && setStokMasukTarget(null)}>
          <form onSubmit={simpanStokMasuk}>
            {errMasuk && <div className="error">{errMasuk}</div>}
            <p className="muted" style={{ marginBottom: 14 }}>
              Stok saat ini: <b>{stokMasukTarget.stok} unit</b>
            </p>
            <label className="field">
              Jumlah barang masuk
              <input
                type="number"
                min={1}
                step={1}
                value={jumlahMasuk}
                onChange={(e) => setJumlahMasuk(e.target.value)}
                disabled={submittingMasuk}
                autoFocus
              />
            </label>
            <label className="field">
              Tanggal masuk / pembelian
              <input type="date" value={tglMasuk} onChange={(e) => setTglMasuk(e.target.value)} disabled={submittingMasuk} />
            </label>
            <label className="field">
              Keterangan / pemasok (opsional)
              <input
                value={ketMasuk}
                onChange={(e) => setKetMasuk(e.target.value)}
                placeholder="Misal: Restok dari kebun Batu"
                disabled={submittingMasuk}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setStokMasukTarget(null)} disabled={submittingMasuk}>
                Batal
              </button>
              <button type="submit" className="btn primary" disabled={submittingMasuk || !(Number(jumlahMasuk) > 0)}>
                {submittingMasuk ? "Menyimpan…" : "Simpan Stok Masuk"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {stokKeluarTarget && (
        <Modal title={`Stok Keluar · ${stokKeluarTarget.nama}`} onClose={() => !submittingKeluar && setStokKeluarTarget(null)}>
          <form onSubmit={simpanStokKeluar}>
            {errKeluar && <div className="error">{errKeluar}</div>}
            <p className="muted" style={{ marginBottom: 14 }}>
              Stok tersedia: <b>{stokKeluarTarget.stok} unit</b>
            </p>
            <label className="field">
              Jumlah barang keluar
              <input
                type="number"
                min={1}
                max={stokKeluarTarget.stok}
                step={1}
                value={jumlahKeluar}
                onChange={(e) => setJumlahKeluar(e.target.value)}
                disabled={submittingKeluar}
                autoFocus
              />
            </label>
            <label className="field">
              Tanggal keluar
              <input type="date" value={tglKeluar} onChange={(e) => setTglKeluar(e.target.value)} disabled={submittingKeluar} />
            </label>
            <label className="field">
              Alasan / keterangan stok keluar (wajib)
              <input
                value={ketKeluar}
                onChange={(e) => setKetKeluar(e.target.value)}
                placeholder="Misal: Bunga layu, pot retak, atau pemakaian toko"
                disabled={submittingKeluar}
              />
            </label>
            <div className="quick" style={{ marginTop: -6, marginBottom: 14 }}>
              {["Bunga layu / rusak", "Barang pecah / cacat", "Pemakaian internal toko"].map((alasan) => (
                <button key={alasan} type="button" onClick={() => setKetKeluar(alasan)} disabled={submittingKeluar}>
                  {alasan}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setStokKeluarTarget(null)} disabled={submittingKeluar}>
                Batal
              </button>
              <button
                type="submit"
                className="btn danger"
                disabled={submittingKeluar || !(Number(jumlahKeluar) > 0) || !ketKeluar.trim()}
              >
                {submittingKeluar ? "Menyimpan…" : "Catat Stok Keluar"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {hapusTarget && (
        <Modal title="Konfirmasi Hapus Produk" onClose={() => !submittingHapus && setHapusTarget(null)}>
          <p style={{ marginBottom: 16 }}>
            Apakah Anda yakin ingin menghapus produk <b>{hapusTarget.nama}</b> ({hapusTarget.jenis})? Riwayat transaksi
            dan mutasi stok sebelumnya tetap tersimpan.
          </p>
          <div className="modal-actions">
            <button type="button" className="btn ghost" onClick={() => setHapusTarget(null)} disabled={submittingHapus}>
              Batal
            </button>
            <button type="button" className="btn danger" onClick={konfirmasiHapus} disabled={submittingHapus}>
              {submittingHapus ? "Menghapus…" : "Ya, Hapus Produk"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
