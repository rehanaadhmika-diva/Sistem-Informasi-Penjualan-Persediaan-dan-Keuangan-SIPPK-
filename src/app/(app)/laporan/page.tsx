"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getPermissions } from "@/lib/auth";
import { localDateInput, rupiah, tanggal, tanggalJam } from "@/lib/format";
import { useStore } from "@/lib/store";
import { JENIS_LIST, Jenis, Transaksi } from "@/lib/types";
import { WARNA_JENIS, itemJenis, labaTrx, modalTrx, qtyTrx } from "@/lib/ui";
import Icon from "@/components/Icon";

type Periode = "harian" | "mingguan" | "bulanan" | "kustom";
const LABEL_PERIODE: Record<Periode, string> = {
  harian: "Hari Ini",
  mingguan: "Minggu Ini",
  bulanan: "Bulan Ini",
  kustom: "Rentang Kustom",
};
const PER_HAL = 6;

function parseDateStart(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function parseDateEnd(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
}

function rentangTanggal(p: Periode, now: Date, dariStr: string, sampaiStr: string) {
  if (p === "kustom") {
    const a = parseDateStart(dariStr);
    const b = parseDateEnd(sampaiStr);
    return a <= b
      ? { mulai: a, akhir: b, dariYmd: dariStr, sampaiYmd: sampaiStr }
      : { mulai: parseDateStart(sampaiStr), akhir: parseDateEnd(dariStr), dariYmd: sampaiStr, sampaiYmd: dariStr };
  }
  const mulai = new Date(now);
  mulai.setHours(0, 0, 0, 0);
  if (p === "mingguan") mulai.setDate(mulai.getDate() - 6);
  if (p === "bulanan") mulai.setDate(1);
  const akhir = new Date(now);
  akhir.setHours(23, 59, 59, 999);
  return { mulai, akhir, dariYmd: localDateInput(mulai), sampaiYmd: localDateInput(akhir) };
}

export default function LaporanPage() {
  const { ready, user, dataMode, transaksi, produk, fetchLaporan } = useStore();
  const perms = getPermissions(user);

  const [tab, setTab] = useState<"penjualan" | "laba">("penjualan");
  const [periode, setPeriode] = useState<Periode>("bulanan");
  const [dari, setDari] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return localDateInput(d);
  });
  const [sampai, setSampai] = useState(() => localDateInput());
  const [hal, setHal] = useState(1);

  const [data, setData] = useState<Transaksi[]>([]);
  const [dibatalkanCount, setDibatalkanCount] = useState(0);
  const [loadingLaporan, setLoadingLaporan] = useState(false);
  const [laporanError, setLaporanError] = useState<string | null>(null);

  useEffect(() => {
    if (!perms.canViewProfitReport && tab === "laba") {
      setTab("penjualan");
    }
  }, [perms.canViewProfitReport, tab]);

  const { mulai, akhir, dariYmd, sampaiYmd, singleDay, rentang } = useMemo(() => {
    const now = new Date();
    const r = rentangTanggal(periode, now, dari, sampai);
    const isOneDay = r.mulai.toDateString() === r.akhir.toDateString();
    return {
      ...r,
      singleDay: isOneDay,
      rentang: isOneDay ? tanggal(r.mulai.toISOString()) : `${tanggal(r.mulai.toISOString())} – ${tanggal(r.akhir.toISOString())}`,
    };
  }, [periode, dari, sampai]);

  const loadLaporan = useCallback(async () => {
    if (!ready || !user) return;
    setLoadingLaporan(true);
    setLaporanError(null);
    const res = await fetchLaporan(dariYmd, sampaiYmd);
    if (!res.ok) {
      setLaporanError(res.error);
      setLoadingLaporan(false);
      return;
    }
    setData(res.transaksi);
    setDibatalkanCount(res.dibatalkanCount);
    setLoadingLaporan(false);
  }, [ready, user, fetchLaporan, dariYmd, sampaiYmd]);

  useEffect(() => {
    loadLaporan();
  }, [loadLaporan, dataMode, transaksi]);

  const omzet = data.reduce((s, t) => s + t.total, 0);
  const hpp = perms.canViewProfitReport ? data.reduce((s, t) => s + modalTrx(t), 0) : 0;
  const laba = perms.canViewProfitReport ? omzet - hpp : 0;
  const margin = perms.canViewProfitReport && omzet ? (laba / omzet) * 100 : 0;
  const aov = data.length ? omzet / data.length : 0;

  const jmlHal = Math.max(1, Math.ceil(data.length / PER_HAL));
  useEffect(() => {
    setHal(1);
  }, [periode, dari, sampai, tab]);
  useEffect(() => {
    if (hal > jmlHal) setHal(jmlHal);
  }, [hal, jmlHal]);
  const halaman = data.slice((hal - 1) * PER_HAL, hal * PER_HAL);

  const seri = useMemo(() => {
    const titik: { label: string; omzet: number; laba: number }[] = [];
    if (singleDay) {
      const hours = data.map((t) => new Date(t.waktu).getHours());
      const startH = Math.min(7, hours.length ? Math.min(...hours) : 7);
      const endH = Math.max(20, hours.length ? Math.max(...hours) : 20);
      for (let h = startH; h <= endH; h++) {
        titik.push({ label: `${String(h).padStart(2, "0")}:00`, omzet: 0, laba: 0 });
      }
      data.forEach((t) => {
        const idx = new Date(t.waktu).getHours() - startH;
        if (idx >= 0 && idx < titik.length) {
          titik[idx].omzet += t.total;
          if (perms.canViewProfitReport) {
            titik[idx].laba += labaTrx(t);
          }
        }
      });
    } else {
      const map = new Map<string, number>();
      const cursor = new Date(mulai);
      cursor.setHours(0, 0, 0, 0);
      const limit = new Date(akhir);
      limit.setHours(0, 0, 0, 0);
      let guard = 0;
      while (cursor <= limit && guard < 366) {
        map.set(cursor.toDateString(), titik.length);
        titik.push({ label: `${cursor.getDate()}/${cursor.getMonth() + 1}`, omzet: 0, laba: 0 });
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
      data.forEach((t) => {
        const idx = map.get(new Date(t.waktu).toDateString());
        if (idx !== undefined) {
          titik[idx].omzet += t.total;
          if (perms.canViewProfitReport) {
            titik[idx].laba += labaTrx(t);
          }
        }
      });
    }
    return titik;
  }, [data, singleDay, mulai, akhir, perms.canViewProfitReport]);

  const W = 640,
    H = 220,
    PAD = 28;
  const maks = Math.max(1, ...seri.map((s) => s.omzet));
  const xy = (i: number, v: number) => [
    PAD + (seri.length <= 1 ? (W - PAD * 2) / 2 : (i / (seri.length - 1)) * (W - PAD * 2)),
    H - PAD - (v / maks) * (H - PAD * 2),
  ];
  const garis = (key: "omzet" | "laba") => seri.map((s, i) => xy(i, s[key]).join(",")).join(" ");
  const area =
    seri.length > 0
      ? `${xy(0, 0)[0]},${H - PAD} ${garis("omzet")} ${xy(seri.length - 1, 0)[0]},${H - PAD}`
      : "";

  const perJenis = useMemo(() => {
    const m: Record<Jenis, { omzet: number; hpp: number }> = {
      Bunga: { omzet: 0, hpp: 0 },
      Pot: { omzet: 0, hpp: 0 },
      Polybag: { omzet: 0, hpp: 0 },
      Pupuk: { omzet: 0, hpp: 0 },
    };
    data.forEach((t) =>
      t.items.forEach((i) => {
        const j = itemJenis(i, produk);
        m[j].omzet += i.qty * i.hargaJual;
        if (perms.canViewProfitReport) {
          m[j].hpp += i.qty * i.hargaBeli;
        }
      })
    );
    return m;
  }, [data, produk, perms.canViewProfitReport]);

  const donut = (() => {
    let acc = 0;
    const seg = JENIS_LIST.map((j) => {
      const mulaiP = acc;
      acc += omzet ? (perJenis[j].omzet / omzet) * 100 : 0;
      return `${WARNA_JENIS[j]} ${mulaiP}% ${acc}%`;
    });
    return omzet ? `conic-gradient(${seg.join(",")})` : "conic-gradient(#e2e8f0 0 100%)";
  })();

  function ekspor() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    let baris: (string | number)[][];

    if (tab === "laba" && perms.canExportProfitReport) {
      baris = [
        ["Kategori", "Omzet", "HPP", "Laba Kotor", "Margin (%)"],
        ...JENIS_LIST.map((j) => {
          const o = perJenis[j].omzet;
          const h = perJenis[j].hpp;
          const m = o ? (((o - h) / o) * 100).toFixed(1) : "0.0";
          return [j, o, h, o - h, m];
        }),
        ["TOTAL", omzet, hpp, laba, margin.toFixed(1)],
      ];
    } else if (perms.canExportProfitReport) {
      baris = [
        ["No Faktur", "Waktu", "Pelanggan", "Kasir", "Qty", "Omzet", "HPP", "Laba Kotor"],
        ...data.map((t) => [
          t.id,
          tanggalJam(t.waktu),
          t.pelanggan,
          t.kasir ?? "-",
          qtyTrx(t),
          t.total,
          modalTrx(t),
          labaTrx(t),
        ]),
        [],
        ["TOTAL", "", "", "", "", omzet, hpp, laba],
      ];
    } else {
      baris = [
        ["No Faktur", "Waktu", "Pelanggan", "Kasir", "Qty", "Total Penjualan"],
        ...data.map((t) => [t.id, tanggalJam(t.waktu), t.pelanggan, t.kasir ?? "-", qtyTrx(t), t.total]),
        [],
        ["TOTAL", "", "", "", "", omzet],
      ];
    }

    const csv = "\uFEFF" + baris.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-${tab}-${dariYmd}-sd-${sampaiYmd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="print-header print-only">
        <h2>TOKO SARI BUNGA — LAPORAN {tab === "laba" ? "LABA RUGI" : "PENJUALAN"}</h2>
        <div>
          Periode: {rentang} · Dicetak oleh: {user?.nama} ({user?.peran}) ·{" "}
          {tanggalJam(new Date().toISOString())}
        </div>
      </div>

      <div className="page-head no-print">
        <div>
          <div className="eyebrow">
            <Icon name="chart" size={14} /> Laporan Keuangan
          </div>
          <h1>Laporan Keuangan &amp; Penjualan</h1>
          <p>
            {perms.canViewProfitReport
              ? "Ikhtisar omzet, harga pokok penjualan (HPP), dan laba kotor Toko Sari Bunga pada periode terpilih."
              : "Ikhtisar penjualan dan rekap transaksi kasir Toko Sari Bunga pada periode terpilih."}
          </p>
        </div>
        <div className="toolbar">
          <button className="btn" onClick={ekspor} disabled={loadingLaporan}>
            <Icon name="download" size={18} /> Ekspor Excel (CSV)
          </button>
          <button className="btn primary" onClick={() => window.print()} disabled={loadingLaporan}>
            <Icon name="printer" size={18} /> Cetak / Ekspor PDF
          </button>
        </div>
      </div>

      <div className="tabs no-print">
        <button className={`tab ${tab === "penjualan" ? "active" : ""}`} onClick={() => setTab("penjualan")}>
          <Icon name="cash" size={18} /> Laporan Penjualan &amp; Omzet
        </button>
        {perms.canViewProfitReport ? (
          <button className={`tab ${tab === "laba" ? "active" : ""}`} onClick={() => setTab("laba")}>
            <Icon name="coin" size={18} /> Laba Rugi (HPP &amp; Margin)
          </button>
        ) : (
          <span className="badge sage" title="Rincian HPP & Laba Rugi hanya dapat diakses Pemilik">
            <Icon name="shield" size={14} /> Laba Rugi khusus Pemilik
          </span>
        )}
      </div>

      <div className="card no-print" style={{ padding: 14, marginBottom: 16 }}>
        <div className="toolbar" style={{ justifyContent: "space-between" }}>
          <div className="toolbar">
            <span className="muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em" }}>
              PERIODE:
            </span>
            <div className="seg">
              {(Object.keys(LABEL_PERIODE) as Periode[]).map((p) => (
                <button key={p} className={periode === p ? "active" : ""} onClick={() => setPeriode(p)}>
                  {LABEL_PERIODE[p]}
                </button>
              ))}
            </div>
            {periode === "kustom" && (
              <div className="toolbar" style={{ gap: 8 }}>
                <input
                  type="date"
                  value={dari}
                  onChange={(e) => setDari(e.target.value)}
                  style={{ width: "auto", height: 34 }}
                  aria-label="Tanggal mulai"
                />
                <span className="muted">s/d</span>
                <input
                  type="date"
                  value={sampai}
                  onChange={(e) => setSampai(e.target.value)}
                  style={{ width: "auto", height: 34 }}
                  aria-label="Tanggal akhir"
                />
              </div>
            )}
          </div>
          <span className="topdate" style={{ display: "flex" }}>
            <Icon name="calendar" size={18} /> {rentang}
          </span>
        </div>
      </div>

      {laporanError && (
        <div className="error no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <span>{laporanError}</span>
          <button type="button" className="btn small" onClick={() => loadLaporan()} disabled={loadingLaporan}>
            Coba Lagi
          </button>
        </div>
      )}

      <div className="grid-4">
        <div className="card stat">
          <div className="top">
            <span className="label">Total Omzet Pendapatan</span>
            <span className="ico">
              <Icon name="trend" />
            </span>
          </div>
          <div className="value">{rupiah(omzet)}</div>
          <div className="foot">Periode: {LABEL_PERIODE[periode]}</div>
        </div>
        {perms.canViewProfitReport ? (
          <>
            <div className="card stat">
              <div className="top">
                <span className="label">Total HPP (Modal Barang)</span>
                <span className="ico">
                  <Icon name="box" />
                </span>
              </div>
              <div className="value">{rupiah(hpp)}</div>
              <div className="foot">{omzet ? ((hpp / omzet) * 100).toFixed(1) : "0.0"}% dari omzet</div>
            </div>
            <div className="card stat">
              <div className="top">
                <span className="label">Laba Kotor (Gross Profit)</span>
                <span className="ico">
                  <Icon name="coin" />
                </span>
              </div>
              <div className="value" style={{ color: "var(--forest-mid)" }}>
                {rupiah(laba)}
              </div>
              <div className="foot">
                <span className="trend">Margin {margin.toFixed(1)}%</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="card stat">
              <div className="top">
                <span className="label">Rata-Rata Per Nota</span>
                <span className="ico">
                  <Icon name="cash" />
                </span>
              </div>
              <div className="value">{rupiah(aov)}</div>
              <div className="foot">Nilai transaksi rata-rata</div>
            </div>
            <div className="card stat">
              <div className="top">
                <span className="label">Total Unit Terjual</span>
                <span className="ico">
                  <Icon name="box" />
                </span>
              </div>
              <div className="value">
                {data.reduce((s, t) => s + qtyTrx(t), 0).toLocaleString("id-ID")}
                <small>unit</small>
              </div>
              <div className="foot">Akumulasi item terjual</div>
            </div>
          </>
        )}
        <div className="card stat">
          <div className="top">
            <span className="label">Transaksi Selesai</span>
            <span className="ico">
              <Icon name="receipt" />
            </span>
          </div>
          <div className="value">
            {data.length}
            <small>Struk</small>
          </div>
          <div className="foot">
            {dibatalkanCount > 0 ? `${dibatalkanCount} dibatalkan (tidak dihitung)` : "Rata-rata: " + rupiah(aov)}
          </div>
        </div>
      </div>

      {loadingLaporan ? (
        <div className="card">
          <div className="empty">Memuat laporan periode {rentang}…</div>
        </div>
      ) : tab === "penjualan" ? (
        <>
          <div className="grid-main">
            <div className="card">
              <div className="card-title">
                Tren {perms.canViewProfitReport ? "Omzet & Laba" : "Omzet"} {singleDay ? "per Jam" : "Harian"}
              </div>
              <div className="card-sub">Fluktuasi penjualan pada {rentang}.</div>
              <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Grafik omzet dan laba">
                {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                  <line
                    key={f}
                    x1={PAD}
                    x2={W - PAD}
                    y1={H - PAD - f * (H - PAD * 2)}
                    y2={H - PAD - f * (H - PAD * 2)}
                    stroke="#e2e8f0"
                  />
                ))}
                <text x={PAD} y={PAD - 8} fontSize="10" fill="#64748b">
                  Maks: {rupiah(maks)}
                </text>
                {area && <polygon points={area} fill="#52b788" opacity="0.14" />}
                <polyline points={garis("omzet")} fill="none" stroke="#1b4332" strokeWidth="2.5" strokeLinejoin="round" />
                {perms.canViewProfitReport && (
                  <polyline
                    points={garis("laba")}
                    fill="none"
                    stroke="#52b788"
                    strokeWidth="2.5"
                    strokeDasharray="5 4"
                    strokeLinejoin="round"
                  />
                )}
                {seri.map((s, i) =>
                  seri.length <= 14 || i % Math.ceil(seri.length / 8) === 0 ? (
                    <text key={i} x={xy(i, 0)[0]} y={H - 8} fontSize="10" fill="#64748b" textAnchor="middle">
                      {s.label}
                    </text>
                  ) : null
                )}
              </svg>
              <div className="legend">
                <span>
                  <i style={{ background: "#1b4332" }} />
                  Omzet
                </span>
                {perms.canViewProfitReport && (
                  <span>
                    <i style={{ background: "#52b788" }} />
                    Laba kotor
                  </span>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-title">Kategori Produk</div>
              <div className="card-sub">Kontribusi omzet per jenis barang.</div>
              <div className="donut" style={{ background: donut }}>
                <div className="mid">
                  <div>
                    {omzet ? "100%" : "0%"}
                    <small>TOTAL OMZET</small>
                  </div>
                </div>
              </div>
              {JENIS_LIST.map((j) => (
                <div key={j} className="legend-row">
                  <span>
                    <i
                      style={{
                        display: "inline-block",
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: WARNA_JENIS[j],
                        marginRight: 8,
                      }}
                    />
                    {j}
                  </span>
                  <span className="mono">
                    {rupiah(perJenis[j].omzet)}{" "}
                    <span className="muted">({omzet ? ((perJenis[j].omzet / omzet) * 100).toFixed(0) : 0}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title">Rincian Rekap Penjualan{perms.canViewProfitReport ? " & Margin" : ""}</div>
            <div className="card-sub">Data transaksi kasir berstatus Selesai pada periode terpilih.</div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tanggal &amp; Waktu</th>
                    <th>No. Faktur</th>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Omzet (Bruto)</th>
                    {perms.canViewProfitReport && (
                      <>
                        <th className="num">HPP Bahan</th>
                        <th className="num">Laba Kotor</th>
                      </>
                    )}
                    <th>Metode</th>
                  </tr>
                </thead>
                <tbody>
                  {halaman.map((t) => (
                    <tr key={t.id} className="screen-only-row">
                      <td className="mono">{tanggalJam(t.waktu)}</td>
                      <td>
                        <b className="mono">{t.id}</b>
                      </td>
                      <td>
                        {t.items[0] ? (
                          <>
                            {t.items[0].nama}
                            {t.items.length > 1 && <span className="muted"> +{t.items.length - 1} lainnya</span>}
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="num">{qtyTrx(t)}</td>
                      <td className="num mono">
                        <b>{rupiah(t.total)}</b>
                      </td>
                      {perms.canViewProfitReport && (
                        <>
                          <td className="num mono muted">{rupiah(modalTrx(t))}</td>
                          <td className="num mono">
                            <b style={{ color: "var(--forest-mid)" }}>{rupiah(labaTrx(t))}</b>
                            <div className="muted" style={{ fontSize: 11 }}>
                              {t.total ? ((labaTrx(t) / t.total) * 100).toFixed(1) : "0.0"}%
                            </div>
                          </td>
                        </>
                      )}
                      <td>
                        <span className="badge">Tunai</span>
                      </td>
                    </tr>
                  ))}
                  {data.map((t) => (
                    <tr key={`p-${t.id}`} className="print-only-row">
                      <td className="mono">{tanggalJam(t.waktu)}</td>
                      <td>
                        <b className="mono">{t.id}</b>
                      </td>
                      <td>
                        {t.items[0] ? (
                          <>
                            {t.items[0].nama}
                            {t.items.length > 1 && ` +${t.items.length - 1} lainnya`}
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="num">{qtyTrx(t)}</td>
                      <td className="num mono">
                        <b>{rupiah(t.total)}</b>
                      </td>
                      {perms.canViewProfitReport && (
                        <>
                          <td className="num mono">{rupiah(modalTrx(t))}</td>
                          <td className="num mono">{rupiah(labaTrx(t))}</td>
                        </>
                      )}
                      <td>Tunai</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.length === 0 && <div className="empty">Tidak ada transaksi selesai pada periode ini.</div>}
            </div>
            <div className="pager no-print">
              <span>
                Menampilkan {data.length === 0 ? 0 : (hal - 1) * PER_HAL + 1}–{Math.min(hal * PER_HAL, data.length)} dari{" "}
                {data.length} transaksi
              </span>
              <div className="pages">
                <button disabled={hal === 1} onClick={() => setHal(hal - 1)}>
                  ‹
                </button>
                <button className="active">{hal}</button>
                <span style={{ alignSelf: "center" }}>/ {jmlHal}</span>
                <button disabled={hal === jmlHal} onClick={() => setHal(hal + 1)}>
                  ›
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="grid-main">
          <div className="card">
            <div className="card-title">Laporan Laba Rugi</div>
            <div className="card-sub">Laba kotor = omzet − harga pokok (harga beli × jumlah terjual).</div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th className="num">Omzet</th>
                    <th className="num">HPP</th>
                    <th className="num">Laba Kotor</th>
                    <th className="num">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {JENIS_LIST.map((j) => {
                    const o = perJenis[j].omzet;
                    const h = perJenis[j].hpp;
                    return (
                      <tr key={j}>
                        <td>
                          <span className="badge cat">{j}</span>
                        </td>
                        <td className="num mono">{rupiah(o)}</td>
                        <td className="num mono muted">{rupiah(h)}</td>
                        <td className="num mono">
                          <b>{rupiah(o - h)}</b>
                        </td>
                        <td className="num">{o ? (((o - h) / o) * 100).toFixed(1) : "0.0"}%</td>
                      </tr>
                    );
                  })}
                  <tr style={{ background: "var(--sage)" }}>
                    <td>
                      <b>TOTAL</b>
                    </td>
                    <td className="num mono">
                      <b>{rupiah(omzet)}</b>
                    </td>
                    <td className="num mono">
                      <b>{rupiah(hpp)}</b>
                    </td>
                    <td className="num mono">
                      <b style={{ color: "var(--forest-mid)" }}>{rupiah(laba)}</b>
                    </td>
                    <td className="num">
                      <b>{margin.toFixed(1)}%</b>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <div className="card-title">Ringkasan Laba Kotor</div>
            <div className="card-sub">{rentang}</div>
            <div className="sum-box">
              <div className="sum-row">
                <span>Pendapatan (omzet)</span>
                <b>{rupiah(omzet)}</b>
              </div>
              <div className="sum-row">
                <span>Harga pokok penjualan</span>
                <b>− {rupiah(hpp)}</b>
              </div>
              <div className="sum-row total">
                <b>Laba Kotor</b>
                <b>{rupiah(laba)}</b>
              </div>
            </div>
            <span className={`badge ${laba >= 0 ? "" : "crit"}`}>
              {laba >= 0 ? "Usaha menghasilkan laba" : "Usaha merugi"}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
