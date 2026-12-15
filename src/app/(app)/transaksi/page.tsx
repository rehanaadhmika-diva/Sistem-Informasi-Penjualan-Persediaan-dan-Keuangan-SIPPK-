"use client";

import { FormEvent, useMemo, useState } from "react";
import { getPermissions } from "@/lib/auth";
import { nextTrxId, rupiah, tanggalJam } from "@/lib/format";
import { useStore } from "@/lib/store";
import { JENIS_LIST, Jenis, Transaksi } from "@/lib/types";
import { EMOJI, qtyTrx, statusStok } from "@/lib/ui";
import Icon from "@/components/Icon";
import Modal from "@/components/Modal";
import Nota from "@/components/Nota";

export default function TransaksiPage() {
  const { user, loadingData, produk, transaksi, simpanTransaksi, batalkanTransaksi } = useStore();
  const perms = getPermissions(user);

  const [tab, setTab] = useState<"pos" | "riwayat">("pos");
  const [cari, setCari] = useState("");
  const [jenis, setJenis] = useState<Jenis | "Semua">("Semua");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [qtyDraft, setQtyDraft] = useState<Record<number, string>>({});
  const [bayarStr, setBayarStr] = useState("");
  const [pelanggan, setPelanggan] = useState("");
  const [pesan, setPesan] = useState<{ tipe: "error" | "ok"; teks: string } | null>(null);
  const [trxTerakhir, setTrxTerakhir] = useState<Transaksi | null>(null);
  const [nota, setNota] = useState<Transaksi | null>(null);
  const [submittingPos, setSubmittingPos] = useState(false);

  const [cariTrx, setCariTrx] = useState("");
  const [filterStatus, setFilterStatus] = useState<"Semua" | "Selesai" | "Dibatalkan">("Semua");
  const [batalTarget, setBatalTarget] = useState<Transaksi | null>(null);
  const [alasanBatal, setAlasanBatal] = useState("");
  const [errBatal, setErrBatal] = useState<string | null>(null);
  const [submittingBatal, setSubmittingBatal] = useState(false);

  const katalog = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return produk.filter(
      (p) =>
        (jenis === "Semua" || p.jenis === jenis) &&
        (kata === "" || p.nama.toLowerCase().includes(kata) || p.jenis.toLowerCase().includes(kata))
    );
  }, [produk, cari, jenis]);

  const baris = Object.entries(cart)
    .map(([id, qty]) => ({ p: produk.find((x) => x.id === Number(id)), qty }))
    .filter((r): r is { p: NonNullable<typeof r.p>; qty: number } => !!r.p && r.qty > 0);

  const totalItem = baris.reduce((s, r) => s + r.qty, 0);
  const total = baris.reduce((s, r) => s + r.qty * r.p.hargaJual, 0);
  const bayar = Number(bayarStr.replace(/\D/g, "")) || 0;
  const kembalian = bayar - total;

  const idBerikut = useMemo(() => nextTrxId(transaksi.map((t) => t.id)), [transaksi]);

  const cepat = Array.from(new Set([Math.ceil(total / 50000) * 50000, Math.ceil(total / 100000) * 100000])).filter(
    (n) => n > total && total > 0
  );

  const riwayat = useMemo(
    () =>
      [...transaksi]
        .filter(
          (t) =>
            (filterStatus === "Semua" || t.status === filterStatus) &&
            (t.id.toLowerCase().includes(cariTrx.trim().toLowerCase()) ||
              t.pelanggan.toLowerCase().includes(cariTrx.trim().toLowerCase()))
        )
        .sort((a, b) => b.waktu.localeCompare(a.waktu)),
    [transaksi, filterStatus, cariTrx]
  );

  function clearDraft(id: number) {
    setQtyDraft((d) => {
      if (!(id in d)) return d;
      const n = { ...d };
      delete n[id];
      return n;
    });
  }

  function ubahQty(id: number, qty: number) {
    const p = produk.find((x) => x.id === id);
    if (!p) return;
    if (!Number.isFinite(qty) || qty <= 0) {
      clearDraft(id);
      setCart((c) => {
        const n = { ...c };
        delete n[id];
        return n;
      });
      return;
    }
    const bulat = Math.floor(qty);
    if (bulat > p.stok) {
      setPesan({ tipe: "error", teks: `Stok ${p.nama} tidak mencukupi (tersisa ${p.stok}).` });
      return;
    }
    setPesan(null);
    clearDraft(id);
    setCart((c) => ({ ...c, [id]: bulat }));
  }

  function onQtyInputChange(id: number, raw: string) {
    const digits = raw.replace(/\D/g, "");
    setQtyDraft((d) => ({ ...d, [id]: digits }));
    if (digits === "") return;
    const val = Number(digits);
    if (val > 0) {
      const p = produk.find((x) => x.id === id);
      if (p && val > p.stok) {
        setPesan({ tipe: "error", teks: `Stok ${p.nama} tidak mencukupi (tersisa ${p.stok}).` });
        setCart((c) => ({ ...c, [id]: p.stok }));
        setQtyDraft((d) => ({ ...d, [id]: String(p.stok) }));
        return;
      }
      setPesan(null);
      setCart((c) => ({ ...c, [id]: val }));
    }
  }

  function onQtyInputBlur(id: number) {
    const draft = qtyDraft[id];
    if (draft === undefined) return;
    const val = Number(draft);
    if (!draft || !Number.isFinite(val) || val <= 0) {
      ubahQty(id, 0);
    } else {
      ubahQty(id, val);
    }
  }

  async function simpan() {
    if (submittingPos) return;
    setSubmittingPos(true);
    setPesan(null);
    const hasil = await simpanTransaksi(
      baris.map((r) => ({ produkId: r.p.id, qty: r.qty })),
      bayar,
      pelanggan.trim()
    );
    setSubmittingPos(false);
    if (!hasil.ok) {
      setPesan({ tipe: "error", teks: hasil.error });
      return;
    }
    setTrxTerakhir(hasil.trx);
    setCart({});
    setQtyDraft({});
    setBayarStr("");
    setPelanggan("");
    setPesan({
      tipe: "ok",
      teks: `Transaksi ${hasil.trx.id} berhasil diproses (Kembalian: ${rupiah(hasil.trx.kembalian)}). Klik Cetak Struk bila diperlukan.`,
    });
  }

  function cetakStruk() {
    if (!trxTerakhir) return;
    const terbaru = transaksi.find((t) => t.id === trxTerakhir.id) ?? trxTerakhir;
    setNota(terbaru);
  }

  function batal() {
    setCart({});
    setQtyDraft({});
    setBayarStr("");
    setPelanggan("");
    setPesan(null);
  }

  async function submitBatalkan(e: FormEvent) {
    e.preventDefault();
    if (!batalTarget || submittingBatal) return;
    setSubmittingBatal(true);
    setErrBatal(null);
    const res = await batalkanTransaksi(batalTarget.id, alasanBatal);
    setSubmittingBatal(false);
    if (!res.ok) {
      setErrBatal(res.error);
      return;
    }
    setBatalTarget(null);
    setAlasanBatal("");
  }

  return (
    <>
      <div className={nota ? "no-print" : ""}>
        <div className="tabs no-print">
          <button className={`tab ${tab === "pos" ? "active" : ""}`} onClick={() => setTab("pos")}>
            <Icon name="cart" size={18} /> Kasir (POS)
          </button>
          <button className={`tab ${tab === "riwayat" ? "active" : ""}`} onClick={() => setTab("riwayat")}>
            <Icon name="receipt" size={18} /> Riwayat &amp; Pembatalan ({transaksi.length})
          </button>
        </div>

        {tab === "pos" ? (
          <div className="pos">
            <div>
              <div className="card" style={{ padding: 16 }}>
                <div className="pos-bar" style={{ marginBottom: 0 }}>
                  <div className="search">
                    <span className="ico">
                      <Icon name="search" size={18} />
                    </span>
                    <input
                      placeholder="Cari nama barang atau label…"
                      value={cari}
                      onChange={(e) => setCari(e.target.value)}
                    />
                  </div>
                  <span className="sku-pill">
                    <Icon name="box" size={18} /> Total: {produk.length} Barang
                  </span>
                </div>
              </div>

              <div className="chips" style={{ marginTop: 14 }}>
                {(["Semua", ...JENIS_LIST] as const).map((j) => (
                  <button key={j} className={`chip ${jenis === j ? "active" : ""}`} onClick={() => setJenis(j)}>
                    {j === "Semua" ? "Semua Koleksi" : j}
                  </button>
                ))}
              </div>

              {loadingData && produk.length === 0 ? (
                <div className="empty">Memuat katalog produk dari server…</div>
              ) : (
                <>
                  <div className="catalog">
                    {katalog.map((p) => {
                      const st = statusStok(p);
                      return (
                        <button
                          key={p.id}
                          className="prod"
                          disabled={p.stok <= 0 || submittingPos}
                          onClick={() => ubahQty(p.id, (cart[p.id] ?? 0) + 1)}
                        >
                          <div className="img">
                            {EMOJI[p.jenis]}
                            <span className="tag">{p.jenis}</span>
                            <span className={`badge stk ${st === "aman" ? "" : st === "menipis" ? "warn" : "crit"}`}>
                              {st === "habis" ? "Habis" : st === "menipis" ? `Sisa ${p.stok}` : `Stok: ${p.stok}`}
                            </span>
                          </div>
                          <div className="nm">{p.nama}</div>
                          <div className="foot">
                            <span className="pr">{rupiah(p.hargaJual)}</span>
                            <span className="add">
                              <Icon name="plus" size={18} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {katalog.length === 0 && (
                    <div className="empty">
                      {produk.length === 0
                        ? "Belum ada produk tersedia. Tambahkan produk terlebih dahulu di menu Stok & Produk."
                        : "Produk tidak ditemukan"}
                    </div>
                  )}
                </>
              )}
            </div>

            <aside className="card cart">
              <div className="cart-head">
                <div>
                  <h3>Pesanan Aktif</h3>
                  <small>Kasir: {user?.nama} · POS 01</small>
                </div>
                <span className="cart-id">#{idBerikut}</span>
              </div>

              <div className="cart-body">
                <label className="field" style={{ marginBottom: 12 }}>
                  Nama pelanggan (opsional)
                  <input
                    value={pelanggan}
                    onChange={(e) => setPelanggan(e.target.value)}
                    placeholder="Pelanggan Walk-in"
                    disabled={submittingPos}
                  />
                </label>
                {pesan && <div className={pesan.tipe === "error" ? "error" : "success"}>{pesan.teks}</div>}
                {baris.length === 0 ? (
                  <div className="empty">
                    Keranjang masih kosong.
                    <br />
                    Pilih barang dari katalog.
                  </div>
                ) : (
                  baris.map(({ p, qty }) => (
                    <div key={p.id} className="cart-row">
                      <div>
                        <div className="nm">{p.nama}</div>
                        <div className="unit">{rupiah(p.hargaJual)} / unit</div>
                      </div>
                      <button
                        className="rm"
                        onClick={() => ubahQty(p.id, 0)}
                        disabled={submittingPos}
                        aria-label={`Hapus ${p.nama}`}
                      >
                        <Icon name="x" size={18} />
                      </button>
                      <div className="qty">
                        <button onClick={() => ubahQty(p.id, qty - 1)} disabled={submittingPos} aria-label="Kurangi">
                          <Icon name="minus" size={16} />
                        </button>
                        <input
                          inputMode="numeric"
                          value={qtyDraft[p.id] ?? String(qty)}
                          onChange={(e) => onQtyInputChange(p.id, e.target.value)}
                          onBlur={() => onQtyInputBlur(p.id)}
                          disabled={submittingPos}
                          aria-label={`Jumlah ${p.nama}`}
                        />
                        <button onClick={() => ubahQty(p.id, qty + 1)} disabled={submittingPos} aria-label="Tambah">
                          <Icon name="plus" size={16} />
                        </button>
                      </div>
                      <div className="sub">{rupiah(qty * p.hargaJual)}</div>
                    </div>
                  ))
                )}
              </div>

              <div className="cart-sum">
                <div className="sum-box">
                  <div className="sum-row">
                    <span>Subtotal Barang ({totalItem} item)</span>
                    <b>{rupiah(total)}</b>
                  </div>
                  <div className="sum-row total">
                    <b>Total Tagihan</b>
                    <b>{rupiah(total)}</b>
                  </div>
                </div>

                <div className="sec-label">Metode Pembayaran</div>
                <div className="pay-methods">
                  <div className="pay">
                    <Icon name="cash" size={20} /> Tunai / Cash
                  </div>
                </div>

                <div className="sec-label">Uang Diterima</div>
                <input
                  inputMode="numeric"
                  value={bayar ? bayar.toLocaleString("id-ID") : ""}
                  onChange={(e) => setBayarStr(e.target.value)}
                  placeholder="Rp 0"
                  disabled={submittingPos}
                />
                {total > 0 && (
                  <div className="quick">
                    <button onClick={() => setBayarStr(String(total))} disabled={submittingPos}>
                      Uang Pas
                    </button>
                    {cepat.map((n) => (
                      <button key={n} onClick={() => setBayarStr(String(n))} disabled={submittingPos}>
                        {rupiah(n)}
                      </button>
                    ))}
                  </div>
                )}
                <div className="sum-row" style={{ marginTop: 8 }}>
                  <span>Kembalian</span>
                  <span className={`kembalian ${bayar > 0 && kembalian < 0 ? "neg" : ""}`}>
                    {bayar === 0 ? rupiah(0) : kembalian < 0 ? `Kurang ${rupiah(-kembalian)}` : rupiah(kembalian)}
                  </span>
                </div>

                <div className="cart-actions">
                  <button
                    className="btn primary touch block"
                    onClick={simpan}
                    disabled={submittingPos || baris.length === 0 || bayar < total}
                  >
                    <Icon name="check" size={20} /> {submittingPos ? "Memproses Pembayaran…" : "Proses Pembayaran"}
                  </button>
                  <button
                    className="btn touch block"
                    onClick={cetakStruk}
                    disabled={submittingPos || !trxTerakhir}
                    title={trxTerakhir ? `Cetak nota ${trxTerakhir.id}` : "Proses pembayaran terlebih dahulu untuk mencetak struk"}
                  >
                    <Icon name="printer" size={20} /> {trxTerakhir ? `Cetak Struk (${trxTerakhir.id})` : "Cetak Struk"}
                  </button>
                  <button
                    className="btn block"
                    onClick={batal}
                    disabled={submittingPos || (baris.length === 0 && !bayar && !pelanggan)}
                  >
                    Kosongkan Keranjang
                  </button>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <div className="card">
            <div className="toolbar" style={{ marginBottom: 16 }}>
              <div className="search">
                <span className="ico">
                  <Icon name="search" size={18} />
                </span>
                <input
                  placeholder="Cari nomor faktur (TRX-...) atau nama pelanggan…"
                  value={cariTrx}
                  onChange={(e) => setCariTrx(e.target.value)}
                />
              </div>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as "Semua" | "Selesai" | "Dibatalkan")}
              >
                <option value="Semua">Semua Status</option>
                <option value="Selesai">Selesai</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
            </div>

            {loadingData && transaksi.length === 0 ? (
              <div className="empty">Memuat riwayat transaksi dari server…</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>No. Transaksi</th>
                      <th>Waktu</th>
                      <th>Pelanggan</th>
                      <th>Item</th>
                      <th className="num">Total</th>
                      <th>Status</th>
                      <th className="num">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riwayat.slice(0, 30).map((t) => (
                      <tr key={t.id}>
                        <td>
                          <b className="mono">{t.id}</b>
                          {t.kasir && (
                            <div className="muted" style={{ fontSize: 11 }}>
                              Kasir: {t.kasir}
                            </div>
                          )}
                        </td>
                        <td className="mono" style={{ fontSize: 12 }}>
                          {tanggalJam(t.waktu)}
                        </td>
                        <td>{t.pelanggan}</td>
                        <td>
                          {t.items[0] ? (
                            <>
                              {t.items[0].qty}× {t.items[0].nama}
                              {t.items.length > 1 && <span className="muted"> +{t.items.length - 1} lainnya</span>}
                            </>
                          ) : (
                            <span className="muted">-</span>
                          )}
                          <div className="muted" style={{ fontSize: 11 }}>
                            {qtyTrx(t)} unit
                          </div>
                        </td>
                        <td className="num mono">
                          <b>{rupiah(t.total)}</b>
                        </td>
                        <td>
                          <span className={`badge ${t.status === "Selesai" ? "" : "crit"}`}>{t.status}</span>
                          {t.status === "Dibatalkan" && t.alasanBatal && (
                            <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                              {t.alasanBatal}
                            </div>
                          )}
                        </td>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          <button className="btn small" onClick={() => setNota(t)}>
                            <Icon name="printer" size={14} /> Nota
                          </button>{" "}
                          {t.status === "Selesai" && perms.canCancelTransaction && (
                            <button
                              className="btn small danger"
                              onClick={() => {
                                setBatalTarget(t);
                                setAlasanBatal("");
                                setErrBatal(null);
                              }}
                            >
                              Batalkan
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {riwayat.length === 0 && <div className="empty">Belum ada transaksi yang sesuai.</div>}
              </div>
            )}
            {riwayat.length > 30 && (
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Menampilkan 30 transaksi terbaru. Untuk rekap lengkap dan ekspor, buka menu Laporan Keuangan.
              </p>
            )}
          </div>
        )}
      </div>

      {nota && <Nota trx={nota} onClose={() => setNota(null)} />}

      {batalTarget && (
        <Modal title={`Batalkan Transaksi · ${batalTarget.id}`} onClose={() => !submittingBatal && setBatalTarget(null)}>
          <form onSubmit={submitBatalkan}>
            {errBatal && <div className="error">{errBatal}</div>}
            <p style={{ marginBottom: 10 }}>
              Pembatalan akan mengubah status transaksi menjadi <b>Dibatalkan</b> dan{" "}
              <b>mengembalikan stok seluruh barang</b> berikut:
            </p>
            <div className="sum-box" style={{ marginBottom: 14 }}>
              {batalTarget.items.map((it) => (
                <div key={it.produkId} className="sum-row">
                  <span>{it.nama}</span>
                  <b>+{it.qty} unit</b>
                </div>
              ))}
              <div className="sum-row total">
                <span>Nilai Transaksi</span>
                <b>{rupiah(batalTarget.total)}</b>
              </div>
            </div>
            <label className="field">
              Alasan pembatalan (wajib)
              <input
                value={alasanBatal}
                onChange={(e) => setAlasanBatal(e.target.value)}
                placeholder="Misal: Salah input jumlah atau pelanggan batal"
                disabled={submittingBatal}
                autoFocus
              />
            </label>
            <div className="quick" style={{ marginTop: -6, marginBottom: 14 }}>
              {["Salah input item/qty", "Pelanggan batal membeli", "Kesalahan nominal tunai"].map((al) => (
                <button key={al} type="button" onClick={() => setAlasanBatal(al)} disabled={submittingBatal}>
                  {al}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setBatalTarget(null)} disabled={submittingBatal}>
                Tutup
              </button>
              <button type="submit" className="btn danger" disabled={submittingBatal || !alasanBatal.trim()}>
                {submittingBatal ? "Membatalkan…" : "Konfirmasi Batalkan & Kembalikan Stok"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
