import { ensureSchema, getSql, requireAdmin, sendJson } from '../../server/core.js';

const LIMITS = { name: 120, orgName: 200, orgBranch: 160, orgAddress: 500, orgEmail: 200 };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' }); }
  if (!await requireAdmin(req, res)) return;
  try {
    const sql = await ensureSchema(getSql());
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, name, org_name AS "orgName", org_branch AS "orgBranch", org_address AS "orgAddress", org_email AS "orgEmail", (logo_left_path IS NOT NULL) AS "hasLogoLeft", (logo_right_path IS NOT NULL) AS "hasLogoRight" FROM certificate_letterheads ORDER BY name`;
      return sendJson(res, 200, { letterheads: rows });
    }
    const body = req.body || {};
    const values = {};
    for (const [key, max] of Object.entries(LIMITS)) {
      if (typeof body[key] !== 'string') return sendJson(res, 400, { error: 'Lengkapi data kop lembaga.' });
      values[key] = body[key].trim();
      if ((['name', 'orgName', 'orgBranch'].includes(key) && !values[key]) || values[key].length > max) return sendJson(res, 400, { error: 'Periksa kembali isi dan panjang data kop.' });
    }
    const rows = await sql`INSERT INTO certificate_letterheads (name, org_name, org_branch, org_address, org_email)
      VALUES (${values.name}, ${values.orgName}, ${values.orgBranch}, ${values.orgAddress}, ${values.orgEmail})
      ON CONFLICT (name) DO UPDATE SET org_name = EXCLUDED.org_name, org_branch = EXCLUDED.org_branch, org_address = EXCLUDED.org_address, org_email = EXCLUDED.org_email, updated_at = NOW()
      RETURNING id, name, org_name AS "orgName", org_branch AS "orgBranch", org_address AS "orgAddress", org_email AS "orgEmail", (logo_left_path IS NOT NULL) AS "hasLogoLeft", (logo_right_path IS NOT NULL) AS "hasLogoRight"`;
    return sendJson(res, 200, { success: true, letterhead: rows[0] });
  } catch (error) {
    console.error('certificate_data_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'Data sertifikat belum dapat disimpan.' });
  }
}
