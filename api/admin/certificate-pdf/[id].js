import { del, get } from '@vercel/blob';
import { Readable } from 'node:stream';
import { ensureSchema, getSql, requireAdmin, sendJson } from '../../../server/core.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'DELETE'].includes(req.method)) { res.setHeader('Allow', 'GET, DELETE'); return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' }); }
  if (!await requireAdmin(req, res)) return;
  const id = String(req.params?.id || req.query?.id || '');
  if (!/^\d{1,18}$/.test(id)) return sendJson(res, 400, { error: 'ID file tidak valid.' });
  try {
    const sql = await ensureSchema(getSql());
    const rows = req.method === 'DELETE'
      ? await sql`DELETE FROM certificate_files WHERE id = ${id} RETURNING blob_path`
      : await sql`SELECT blob_path, file_name FROM certificate_files WHERE id = ${id} LIMIT 1`;
    if (!rows.length) return sendJson(res, 404, { error: 'File arsip tidak ditemukan.' });
    if (req.method === 'DELETE') {
      try { await del(rows[0].blob_path, { access: 'private' }); } catch (error) { console.error('certificate_blob_delete_failed', { code: String(error?.code || error?.name || 'unknown') }); }
      return sendJson(res, 200, { success: true });
    }
    const blob = await get(rows[0].blob_path, { access: 'private' });
    if (!blob || blob.statusCode !== 200) return sendJson(res, 404, { error: 'File PDF tidak ditemukan.' });
    res.status(200).setHeader('Content-Type', 'application/pdf').setHeader('Content-Disposition', `inline; filename="${String(rows[0].file_name).replace(/["\r\n]/g, '_')}"`).setHeader('X-Content-Type-Options', 'nosniff');
    return Readable.fromWeb(blob.stream).pipe(res);
  } catch (error) {
    console.error('certificate_pdf_access_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'File belum dapat diproses.' });
  }
}
