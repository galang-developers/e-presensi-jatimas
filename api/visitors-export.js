import { ensureSchema, escapeXml, formatVisit, getSql, requireAdmin, sendJson } from '../server/core.js';

const COLUMNS = [
  { label: 'No.', width: 46, align: 'Center' },
  { label: 'Hari / Tanggal', width: 170, align: 'Left' },
  { label: 'Jam Masuk', width: 76, align: 'Center' },
  { label: 'Nama Lengkap', width: 175, align: 'Left' },
  { label: 'Tempat, Tanggal Lahir', width: 165, align: 'Left' },
  { label: 'Jabatan', width: 130, align: 'Left' },
  { label: 'Asal Instansi', width: 175, align: 'Left' },
  { label: 'Tujuan Kunjungan', width: 255, align: 'Left' },
];

function buildStyles() {
  const border = '<Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#d7e1db"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#d7e1db"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#d7e1db"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#d7e1db"/></Borders>';
  const headerBorder = '<Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0f4735"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1c6e53"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1c6e53"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#0f4735"/></Borders>';
  return `<Styles>
    <Style ss:ID="Title"><Alignment ss:Vertical="Center" ss:Horizontal="Left"/><Font ss:FontName="Arial" ss:Size="14" ss:Bold="1" ss:Color="#145c45"/></Style>
    <Style ss:ID="Subtitle"><Alignment ss:Vertical="Center" ss:Horizontal="Left"/><Font ss:FontName="Arial" ss:Size="10" ss:Color="#4e6057"/></Style>
    <Style ss:ID="Header"><Alignment ss:Vertical="Center" ss:Horizontal="Center" ss:WrapText="1"/>${headerBorder}<Font ss:FontName="Arial" ss:Size="10" ss:Bold="1" ss:Color="#ffffff"/><Interior ss:Color="#145c45" ss:Pattern="Solid"/></Style>
    <Style ss:ID="CellLeft"><Alignment ss:Vertical="Center" ss:Horizontal="Left" ss:WrapText="1"/>${border}<Font ss:FontName="Arial" ss:Size="10" ss:Color="#1d2e28"/></Style>
    <Style ss:ID="CellCenter"><Alignment ss:Vertical="Center" ss:Horizontal="Center" ss:WrapText="1"/>${border}<Font ss:FontName="Arial" ss:Size="10" ss:Color="#1d2e28"/></Style>
    <Style ss:ID="CellLeftAlt"><Alignment ss:Vertical="Center" ss:Horizontal="Left" ss:WrapText="1"/>${border}<Font ss:FontName="Arial" ss:Size="10" ss:Color="#1d2e28"/><Interior ss:Color="#f6faf7" ss:Pattern="Solid"/></Style>
    <Style ss:ID="CellCenterAlt"><Alignment ss:Vertical="Center" ss:Horizontal="Center" ss:WrapText="1"/>${border}<Font ss:FontName="Arial" ss:Size="10" ss:Color="#1d2e28"/><Interior ss:Color="#f6faf7" ss:Pattern="Solid"/></Style>
  </Styles>`;
}

function estimateRowHeight(visit) {
  const longestPurposeLines = Math.ceil(Math.max(1, (visit.tujuanKunjungan || '').length) / 38);
  const longestNameLines = Math.ceil(Math.max(1, (visit.namaLengkap || '').length) / 24);
  const lines = Math.max(1, longestPurposeLines, longestNameLines);
  return Math.max(24, Math.min(120, lines * 16 + 8));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Metode permintaan tidak didukung.' });
  }
  if (!await requireAdmin(req, res)) return;
  try {
    const sql = await ensureSchema(getSql());
    const rows = await sql`SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS nomor, created_at, nama_lengkap, tempat_tanggal_lahir, jabatan, asal_instansi, tujuan_kunjungan FROM visitor_records ORDER BY created_at ASC, id ASC`;
    const visits = rows.map(formatVisit);
    const now = new Date();
    const printedAt = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(now);

    const columnsXml = COLUMNS.map((col) => `<Column ss:AutoFitWidth="0" ss:Width="${col.width}"/>`).join('');
    const titleRow = `<Row ss:Height="28"><Cell ss:MergeAcross="${COLUMNS.length - 1}" ss:StyleID="Title"><Data ss:Type="String">${escapeXml('REKAP DATA BUKU TAMU DIGITAL — PKBM JATI MAS')}</Data></Cell></Row>`;
    const subtitleRow = `<Row ss:Height="20"><Cell ss:MergeAcross="${COLUMNS.length - 1}" ss:StyleID="Subtitle"><Data ss:Type="String">${escapeXml(`Diekspor pada: ${printedAt} WIB   •   Total Kunjungan: ${visits.length} orang`)}</Data></Cell></Row>`;
    const spacerRow = '<Row ss:Height="10"></Row>';
    const headerRow = `<Row ss:Height="28">${COLUMNS.map((col) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(col.label)}</Data></Cell>`).join('')}</Row>`;

    const dataRows = visits.map((visit, index) => {
      const alt = index % 2 === 1 ? 'Alt' : '';
      const values = [
        visit.nomor,
        visit.hariTanggal,
        visit.jamMasuk,
        visit.namaLengkap,
        visit.tempatTanggalLahir,
        visit.jabatan,
        visit.asalInstansi,
        visit.tujuanKunjungan || '-',
      ];
      const cells = values.map((value, colIndex) => {
        const styleId = `${COLUMNS[colIndex].align === 'Center' ? 'CellCenter' : 'CellLeft'}${alt}`;
        return `<Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`;
      }).join('');
      return `<Row ss:Height="${estimateRowHeight(visit)}">${cells}</Row>`;
    }).join('');

    const worksheetOptions = '<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><PageSetup><Layout x:Orientation="Landscape"/><PageMargins x:Bottom="0.5" x:Left="0.4" x:Right="0.4" x:Top="0.5"/></PageSetup><Print><ValidPrinterInfo/><FitWidth>1</FitWidth><FitHeight>0</FitHeight></Print><FreezePanes/><FrozenNoSplit/><SplitHorizontal>4</SplitHorizontal><TopRowBottomPane>4</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions>';
    const document = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${buildStyles()}<Worksheet ss:Name="Buku Tamu PKBM Jati Mas"><Table>${columnsXml}${titleRow}${subtitleRow}${spacerRow}${headerRow}${dataRows}</Table>${worksheetOptions}</Worksheet></Workbook>`;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    res.status(200).setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="buku-tamu-${date}.xls"`).setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(`\uFEFF${document}`);
  } catch (error) {
    console.error('visitor_export_failed', { code: String(error?.code || error?.name || 'unknown') });
    return sendJson(res, 502, { error: 'Data belum dapat diekspor. Silakan coba kembali.' });
  }
}
