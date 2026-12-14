import { del, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { ensureSchema, getSql, requireAdmin, sendJson } from '../../server/core.js';

const MAX_SELFIE_BYTES = 2_500_000;
const LIMITS = { namaLengkap: 120, tempatTanggalLahir: 150, jabatan: 100, asalInstansi: 150, tujuanKunjungan: 1000 };

function parseJpegDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_SELFIE_BYTES * 1.4 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl)) {
    return null;
  }
  const buffer = Buffer.from(dataUrl.slice('data:image/jpeg;base64,'.length), 'base64');
  if (buffer.length < 8 || buffer.length > MAX_SELFIE_BYTES || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer.at(-2) !== 0xff || buffer.at(-1) !== 0xd9) {
    return null;
  }
  return buffer;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['PUT', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'PUT, DELETE');
    return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' });
  }
  if (!await requireAdmin(req, res)) return;
  // Vercel supplies the dynamic segment through query; the local Express adapter uses params.
  const id = String(req.params?.id || req.query?.id || '');
  if (!/^\d{1,18}$/.test(id)) return sendJson(res, 400, { error: 'Nomor data tidak valid.' });
  try {
    const sql = await ensureSchema(getSql());
    if (req.method === 'PUT') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return sendJson(res, 400, { error: 'Format data tidak valid.' }); } }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { error: 'Data perubahan tidak valid.' });
      const values = {};
      for (const [key, max] of Object.entries(LIMITS)) {
        if (typeof body[key] !== 'string') return sendJson(res, 400, { error: 'Lengkapi seluruh data pengunjung.' });
        const value = body[key].trim();
        if ((key !== 'tujuanKunjungan' && !value) || value.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) return sendJson(res, 400, { error: 'Periksa kembali data dan batas panjang isian.' });
        values[key] = value;
      }

      let replacementPhoto = null;
      if (typeof body.selfieDataUrl === 'string' && body.selfieDataUrl.trim()) {
        replacementPhoto = parseJpegDataUrl(body.selfieDataUrl.trim());
        if (!replacementPhoto) return sendJson(res, 400, { error: 'Format foto baru tidak valid atau terlalu besar.' });
        if (!process.env.BLOB_READ_WRITE_TOKEN) return sendJson(res, 503, { error: 'Penyimpanan foto belum dikonfigurasi.' });
      }

      const existingRows = await sql`SELECT id, selfie_path FROM visitor_records WHERE id = ${id} LIMIT 1`;
      if (!existingRows.length) return sendJson(res, 404, { error: 'Data pengunjung tidak ditemukan.' });

      let nextSelfiePath = existingRows[0].selfie_path;
      if (replacementPhoto) {
        const targetPath = nextSelfiePath || `selfies/${randomUUID()}.jpg`;
        const uploaded = await put(targetPath, replacementPhoto, {
          access: 'private',
          contentType: 'image/jpeg',
          addRandomSuffix: false,
          allowOverwrite: true,
        });
        nextSelfiePath = uploaded.pathname;
      }

      await sql`UPDATE visitor_records SET nama_lengkap = ${values.namaLengkap}, tempat_tanggal_lahir = ${values.tempatTanggalLahir}, jabatan = ${values.jabatan}, asal_instansi = ${values.asalInstansi}, tujuan_kunjungan = ${values.tujuanKunjungan}, selfie_path = ${nextSelfiePath} WHERE id = ${id}`;
      return sendJson(res, 200, { success: true, photoReplaced: Boolean(replacementPhoto) });
    }
    const rows = await sql`DELETE FROM visitor_records WHERE id = ${id} RETURNING selfie_path`;
    if (!rows.length) return sendJson(res, 404, { error: 'Data pengunjung tidak ditemukan.' });
    try { await del(rows[0].selfie_path, { access: 'private' }); }
    catch (error) { console.error('visitor_photo_delete_failed', { code: String(error?.code || error?.name || 'unknown') }); }
    return sendJson(res, 200, { success: true });
  } catch (error) {
    console.error('visitor_record_mutation_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'Perubahan data belum dapat disimpan. Silakan coba kembali.' });
  }
}
