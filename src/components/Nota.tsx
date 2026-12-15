"use client";

import Modal from "./Modal";
import { rupiah, tanggalJam } from "@/lib/format";
import { Transaksi } from "@/lib/types";

export default function Nota({ trx, onClose }: { trx: Transaksi; onClose: () => void }) {
  return (
    <Modal title="Nota Penjualan" onClose={onClose}>
      <div className="nota">
        <h3>SARI BUNGA</h3>
        <div className="c">Jl. Deandles, Sidayu, Gresik</div>
        {trx.status === "Dibatalkan" && (
          <div className="nota-void">TRANSAKSI DIBATALKAN</div>
        )}
        <div className="ln"><span>No</span><span>{trx.id}</span></div>
        <div className="ln"><span>Tanggal</span><span>{tanggalJam(trx.waktu)}</span></div>
        {trx.kasir && <div className="ln"><span>Kasir</span><span>{trx.kasir}</span></div>}
        <div className="ln"><span>Pelanggan</span><span>{trx.pelanggan}</span></div>
        <hr />
        {trx.items.map((it) => (
          <div key={it.produkId} style={{ marginBottom: 4 }}>
            <div>{it.nama}</div>
            <div className="ln">
              <span>{it.qty} x {rupiah(it.hargaJual)}</span>
              <span>{rupiah(it.qty * it.hargaJual)}</span>
            </div>
          </div>
        ))}
        <hr />
        <div className="ln"><b>Total</b><b>{rupiah(trx.total)}</b></div>
        <div className="ln"><span>Bayar (Tunai)</span><span>{rupiah(trx.bayar)}</span></div>
        <div className="ln"><span>Kembalian</span><span>{rupiah(trx.kembalian)}</span></div>
        {trx.status === "Dibatalkan" && trx.alasanBatal && (
          <>
            <hr />
            <div className="c" style={{ marginBottom: 0 }}>
              Alasan Batal: {trx.alasanBatal}
            </div>
          </>
        )}
        <hr />
        <div className="c">Terima kasih atas kunjungan Anda</div>
      </div>
      <div className="modal-actions no-print">
        <button className="btn" onClick={onClose}>Tutup</button>
        <button className="btn primary" onClick={() => window.print()}>Cetak</button>
      </div>
    </Modal>
  );
}
