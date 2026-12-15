export const rupiah = (n: number) =>
  "Rp " + Math.round(n).toLocaleString("id-ID");

export const tanggal = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const jam = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });

export const tanggalJam = (iso: string) => `${tanggal(iso)} ${jam(iso)}`;

/** Mengembalikan string tanggal lokal YYYYMMDD (aman untuk WIB / non-UTC). */
export const localDateKey = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
};

/** Mengembalikan string tanggal lokal YYYY-MM-DD untuk input[type=date]. */
export const localDateInput = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** Menghasilkan ID transaksi unik TRX-YYYYMMDD-XXX berdasarkan urutan tertinggi hari itu. */
export const nextTrxId = (existingIds: string[], date = new Date()) => {
  const prefix = `TRX-${localDateKey(date)}-`;
  let maxSeq = 0;
  for (const id of existingIds) {
    if (!id.startsWith(prefix)) continue;
    const seq = Number(id.slice(prefix.length));
    if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
};
