import { del, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { ensureSchema, getSql, requireAdmin, sendJson } from '../../server/core.js';

const MAX_PDF = 3_000_000;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' }); }
  if (!await requireAdmin(req, res)) return;
  try {
    const sql = await ensureSchema(getSql());
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, institution, month_key AS "monthKey", file_name AS "fileName", uploaded_at AS "uploadedAt" FROM certificate_files ORDER BY month_key DESC, institution, uploaded_at DESC`;
      return sendJson(res, 200, { files: rows });
    }
    const { institution, monthKey, fileName, pdfDataUrl } = req.body || {};
    if (typeof institution !== 'string' || !institution.trim() || institution.length > 120 || typeof monthKey !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey) || typeof fileName !== 'string' || !fileName.trim() || fileName.length > 180 || typeof pdfDataUrl !== 'string' || pdfDataUrl.length > MAX_PDF * 1.4 || !/^data:application\/pdf;base64,[A-Za-z0-9+/]+={0,2}$/.test(pdfDataUrl)) return sendJson(res, 400, { error: 'Periksa lembaga, bulan, nama file, dan file PDF (maksimal 3 MB).' });
    if (!process.env.BLOB_READ_WRITE_TOKEN) return sendJson(res, 503, { error: 'Penyimpanan file belum dikonfigurasi.' });
    const pdf = Buffer.from(pdfDataUrl.slice('data:application/pdf;base64,'.length), 'base64');
    if (pdf.length < 8 || pdf.length > MAX_PDF || pdf.subarray(0, 5).toString() !== '%PDF-') return sendJson(res, 400, { error: 'File PDF tidak valid atau lebih dari 3 MB.' });
    const blob = await put(`certificates/${randomUUID()}.pdf`, pdf, { access: 'private', contentType: 'application/pdf', addRandomSuffix: false });
    try {
      const rows = await sql`INSERT INTO certificate_files (institution, month_key, file_name, blob_path) VALUES (${institution.trim()}, ${monthKey}, ${fileName.trim()}, ${blob.pathname}) RETURNING id`;
      return sendJson(res, 201, { success: true, id: String(rows[0].id) });
    } catch (error) {
      try { await del(blob.pathname, { access: 'private' }); } catch { /* preserve database error */ }
      throw error;
    }
  } catch (error) {
    console.error('certificate_pdf_save_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'PDF belum dapat disimpan. Silakan coba lagi.' });
  }
}
