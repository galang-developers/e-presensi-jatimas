import { del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { ensureSchema, getSql, requireAdmin, sendJson } from '../../server/core.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' }); }
  if (!await requireAdmin(req, res)) return;
  const id = String(req.query?.id || '');
  const side = req.query?.side === 'right' ? 'right' : req.query?.side === 'left' ? 'left' : '';
  if (!/^\d{1,18}$/.test(id) || !side) return sendJson(res, 400, { error: 'Lembaga atau sisi logo tidak valid.' });
  try {
    const sql = await ensureSchema(getSql());
    const rows = req.method === 'GET'
      ? (side === 'left' ? await sql`SELECT logo_left_path AS path FROM certificate_letterheads WHERE id = ${id} LIMIT 1` : await sql`SELECT logo_right_path AS path FROM certificate_letterheads WHERE id = ${id} LIMIT 1`)
      : [];
    if (req.method === 'GET') {
      if (!rows.length || !rows[0].path) return sendJson(res, 404, { error: 'Logo belum tersedia.' });
      const blob = await get(rows[0].path, { access: 'private' });
      if (!blob || blob.statusCode !== 200) return sendJson(res, 404, { error: 'Logo tidak ditemukan.' });
      res.status(200).setHeader('Content-Type', blob.blob.contentType || 'image/png').setHeader('X-Content-Type-Options', 'nosniff');
      return Readable.fromWeb(blob.stream).pipe(res);
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN) return sendJson(res, 503, { error: 'Penyimpanan logo belum dikonfigurasi.' });
    const { imageDataUrl } = req.body || {};
    if (typeof imageDataUrl !== 'string' || imageDataUrl.length > 1_400_000) return sendJson(res, 400, { error: 'Logo terlalu besar. Batas ukuran 1 MB.' });
    const match = imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) return sendJson(res, 400, { error: 'Format logo harus PNG, JPG, atau WebP.' });
    const image = Buffer.from(match[2], 'base64');
    if (!image.length || image.length > 1_000_000) return sendJson(res, 400, { error: 'Ukuran logo maksimal 1 MB.' });
    const oldRows = side === 'left'
      ? await sql`SELECT logo_left_path AS path FROM certificate_letterheads WHERE id = ${id} LIMIT 1`
      : await sql`SELECT logo_right_path AS path FROM certificate_letterheads WHERE id = ${id} LIMIT 1`;
    if (!oldRows.length) return sendJson(res, 404, { error: 'Template kop tidak ditemukan. Simpan kop dahulu.' });
    const extension = match[1] === 'image/jpeg' ? 'jpg' : match[1].split('/')[1];
    const blob = await put(`letterhead-logos/${randomUUID()}.${extension}`, image, { access: 'private', contentType: match[1], addRandomSuffix: false });
    try {
      if (side === 'left') await sql`UPDATE certificate_letterheads SET logo_left_path = ${blob.pathname}, updated_at = NOW() WHERE id = ${id}`;
      else await sql`UPDATE certificate_letterheads SET logo_right_path = ${blob.pathname}, updated_at = NOW() WHERE id = ${id}`;
    } catch (error) {
      try { await del(blob.pathname, { access: 'private' }); } catch { /* preserve database error */ }
      throw error;
    }
    if (oldRows[0].path) { try { await del(oldRows[0].path, { access: 'private' }); } catch { /* old image can be cleaned up later */ } }
    return sendJson(res, 200, { success: true });
  } catch (error) {
    console.error('certificate_logo_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'Logo belum dapat disimpan atau dibuka.' });
  }
}
