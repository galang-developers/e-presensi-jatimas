import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { printVisitorCertificate } from '../lib/certificate.js';

const emptyHead = { name: '', orgName: '', orgBranch: '', orgAddress: '', orgEmail: '', id: '', hasLogoLeft: false, hasLogoRight: false };
const monthName = (key) => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`));

function parseRecipients(text, institution = '') {
  const headings = new Set([institution, institution.replace(/^PKBM\s+/i, ''), 'PKBM JATI MAS'].map((item) => item.trim().toLocaleLowerCase('id-ID')).filter(Boolean));
  return text.split(/[\n,;]/).map((row) => row.trim().replace(/^\s*\d+[.)\-]\s*/, '')).filter((row) => row && !headings.has(row.toLocaleLowerCase('id-ID'))).map((row) => {
    const [name, section = ''] = row.split('|', 2).map((value) => value.trim());
    return { name, section };
  }).filter((item) => item.name);
}

async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('File PDF tidak dapat dibaca.'));
    reader.readAsDataURL(file);
  });
}

export default function CertificateManager({ onBack }) {
  const [letterheads, setLetterheads] = useState([]);
  const [files, setFiles] = useState([]);
  const [head, setHead] = useState(emptyHead);
  const [selectedHeadId, setSelectedHeadId] = useState('');
  const [recipientList, setRecipientList] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState(null);
  const [monthKey, setMonthKey] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; });
  const [pdfFile, setPdfFile] = useState(null);
  const [logoLeftFile, setLogoLeftFile] = useState(null);
  const [logoRightFile, setLogoRightFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const usedRecipients = useRef(new Set());
  const recipients = useMemo(() => parseRecipients(recipientList, head.name), [recipientList, head.name]);

  const loadData = useCallback(async () => {
    try {
      const [headResponse, fileResponse] = await Promise.all([
        fetch('/api/admin/certificate-data', { credentials: 'same-origin', cache: 'no-store' }),
        fetch('/api/admin/certificate-pdfs', { credentials: 'same-origin', cache: 'no-store' }),
      ]);
      const [headResult, fileResult] = await Promise.all([headResponse.json(), fileResponse.json()]);
      if (headResponse.status === 401 || fileResponse.status === 401) return onBack();
      if (!headResponse.ok || !fileResponse.ok) throw new Error(headResult.error || fileResult.error || 'Data sertifikat belum dapat dimuat.');
      setLetterheads(headResult.letterheads || []);
      setFiles(fileResult.files || []);
    } catch (reason) { setError(reason.message || 'Data sertifikat belum dapat dimuat.'); }
  }, [onBack]);

  useEffect(() => { loadData(); }, [loadData]);

  function chooseHead(id) {
    setSelectedHeadId(id);
    const found = letterheads.find((item) => String(item.id) === id);
    setHead(found ? { ...found, orgAddress: found.orgAddress || '', orgEmail: found.orgEmail || '' } : emptyHead);
  }

  async function saveHead(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/certificate-data', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(head) });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onBack();
      if (!response.ok) throw new Error(result.error || 'Kop lembaga belum dapat disimpan.');
      for (const [side, file] of [['left', logoLeftFile], ['right', logoRightFile]]) {
        if (!file) continue;
        if (!file.type.startsWith('image/') || file.size > 1_000_000) throw new Error('Logo harus berupa gambar dengan ukuran maksimal 1 MB. Kop teks sudah disimpan; pilih ulang logo lalu simpan lagi.');
        const imageDataUrl = await fileToDataUrl(file);
        const logoResponse = await fetch(`/api/admin/certificate-letterhead-logo?id=${encodeURIComponent(result.letterhead.id)}&side=${side}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUrl }) });
        const logoResult = await logoResponse.json().catch(() => ({}));
        if (!logoResponse.ok) throw new Error(logoResult.error || 'Kop tersimpan, tetapi logo belum dapat disimpan.');
      }
      setLogoLeftFile(null); setLogoRightFile(null);
      const nextHead = { ...result.letterhead, hasLogoLeft: Boolean(result.letterhead.hasLogoLeft || logoLeftFile), hasLogoRight: Boolean(result.letterhead.hasLogoRight || logoRightFile) };
      await loadData(); setSelectedHeadId(String(nextHead.id)); setHead(nextHead); setNotice('Template kop lembaga berhasil disimpan.');
    } catch (reason) { setError(reason.message || 'Kop lembaga belum dapat disimpan.'); }
    finally { setBusy(false); }
  }

  function pickRecipient() {
    if (!recipients.length) { setError('Masukkan daftar penerima terlebih dahulu.'); return; }
    const available = recipients.filter((item) => !usedRecipients.current.has(item.name.toLocaleLowerCase('id-ID')));
    const pool = available.length ? available : recipients;
    if (!available.length) usedRecipients.current.clear();
    const picked = pool[Math.floor(Math.random() * pool.length)];
    usedRecipients.current.add(picked.name.toLocaleLowerCase('id-ID'));
    setSelectedRecipient({ ...picked }); setError(''); setNotice(`Penerima terpilih: ${picked.name}`);
  }

  function printSelected() {
    if (!head.name || !selectedRecipient?.name) { setError('Pilih template kop dan penerima terlebih dahulu.'); return; }
    if (window.matchMedia('(max-width: 767px)').matches || /iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile/i.test(navigator.userAgent)) { setNotice('Cetak sertifikat hanya tersedia melalui laptop atau komputer.'); return; }
    try {
      printVisitorCertificate({ namaLengkap: selectedRecipient.name, tempatTanggalLahir: '', asalInstansi: head.name, jabatan: selectedRecipient.section, nomor: '', id: '' }, { ...head, id: selectedHeadId });
      setError('');
    } catch (reason) { setError(reason.message || 'Sertifikat belum dapat dibuka.'); }
  }

  async function uploadPdf(event) {
    event.preventDefault();
    if (!head.name) { setError('Pilih template kop lembaga untuk arsip PDF.'); return; }
    if (!pdfFile) { setError('Pilih file PDF yang akan diarsipkan.'); return; }
    if (pdfFile.type !== 'application/pdf' || pdfFile.size > 3_000_000) { setError('Pilih PDF maksimal 3 MB.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const pdfDataUrl = await fileToDataUrl(pdfFile);
      const response = await fetch('/api/admin/certificate-pdfs', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ institution: head.name, monthKey, fileName: pdfFile.name, pdfDataUrl }) });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onBack();
      if (!response.ok) throw new Error(result.error || 'PDF belum dapat disimpan.');
      setPdfFile(null); event.target.reset(); await loadData(); setNotice('PDF berhasil disimpan di arsip lembaga dan bulan terpilih.');
    } catch (reason) { setError(reason.message || 'PDF belum dapat disimpan.'); }
    finally { setBusy(false); }
  }

  async function deletePdf(file) {
    if (!window.confirm(`Hapus file ${file.fileName} dari arsip?`)) return;
    try {
      const response = await fetch(`/api/admin/certificate-pdf/${encodeURIComponent(file.id)}`, { method: 'DELETE', credentials: 'same-origin' });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onBack();
      if (!response.ok) throw new Error(result.error || 'File belum dapat dihapus.');
      setFiles((current) => current.filter((item) => String(item.id) !== String(file.id)));
    } catch (reason) { setError(reason.message || 'File belum dapat dihapus.'); }
  }

  const groups = useMemo(() => {
    const map = new Map();
    for (const file of files) {
      const key = `${file.institution}::${file.monthKey}`;
      if (!map.has(key)) map.set(key, { institution: file.institution, monthKey: file.monthKey, files: [] });
      map.get(key).files.push(file);
    }
    return [...map.values()];
  }, [files]);

  return <section className="certificate-manager">
    <div className="dashboard-topline"><div><div className="eyebrow">PENGELOLAAN DOKUMEN</div><h1>Sertifikat & Arsip</h1><p>Simpan kop per lembaga, pilih penerima, lalu arsipkan PDF per bulan.</p></div><button className="button button-secondary" type="button" onClick={onBack}>Kembali</button></div>
    {error && <p className="form-notice error-notice" role="alert">{error}</p>}{notice && <p className="certificate-notice" role="status">{notice}</p>}
    <div className="certificate-work-grid">
      <section className="certificate-panel"><div className="eyebrow">01 · TEMPLATE KOP</div><h2>Kop Lembaga</h2><p className="panel-description">Buat satu template untuk setiap lembaga. Nama template dipakai untuk mengelompokkan arsip.</p>
        <div className="field"><label htmlFor="savedHead">Pilih template tersimpan</label><select id="savedHead" value={selectedHeadId} onChange={(event) => chooseHead(event.target.value)}><option value="">Template baru</option>{letterheads.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
        <form onSubmit={saveHead}>
          {[["name","Nama lembaga / label"],["orgName","Nama organisasi"],["orgBranch","Nama lembaga pada kop"],["orgAddress","Alamat"],["orgEmail","Email"]].map(([key,label])=><div className="field" key={key}><label htmlFor={`head-${key}`}>{label}</label>{key==='orgAddress'?<textarea id={`head-${key}`} rows="2" maxLength="500" value={head[key]} onChange={(event)=>setHead({...head,[key]:event.target.value})}/>:<input id={`head-${key}`} maxLength={key==='name'?120:key==='orgName'?200:key==='orgBranch'?160:200} value={head[key]} onChange={(event)=>setHead({...head,[key]:event.target.value})} required={key!=='orgAddress'&&key!=='orgEmail'}/>}</div>)}
          <div className="logo-upload-grid"><div className="field"><label htmlFor="head-logo-left">Logo kiri {head.hasLogoLeft?'(tersimpan)':''}</label><input id="head-logo-left" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event)=>setLogoLeftFile(event.target.files?.[0]||null)}/></div><div className="field"><label htmlFor="head-logo-right">Logo kanan {head.hasLogoRight?'(tersimpan)':''}</label><input id="head-logo-right" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event)=>setLogoRightFile(event.target.files?.[0]||null)}/></div></div>
          <button className="button button-primary certificate-full-button" disabled={busy}>{busy?'Menyimpan…':'Simpan Template Kop'}</button>
        </form>
      </section>
      <section className="certificate-panel"><div className="eyebrow">02 · DATA PENERIMA</div><h2>Pilih Penerima</h2><p className="panel-description">Tempel nama per baris atau pisahkan dengan koma. Opsional, tambah bagian setelah tanda <code>|</code>, contoh: Fadilah | Tutor.</p>
        <div className="field"><label htmlFor="recipient-list">Daftar nama</label><textarea id="recipient-list" rows="7" placeholder={'1. Fadilah\n2. Sri Komaria\n3. Murniatin E.A'} value={recipientList} onChange={(event)=>setRecipientList(event.target.value)}/><div className="field-meta"><span>{recipients.length} nama ditemukan</span><span /></div></div>
        <button type="button" className="button button-secondary" onClick={pickRecipient}>Pilih Nama Acak</button>
        {selectedRecipient && <div className="selected-recipient"><div className="eyebrow">PENERIMA TERPILIH</div><div className="field"><label htmlFor="picked-name">Nama</label><input id="picked-name" value={selectedRecipient.name} onChange={(event)=>setSelectedRecipient({...selectedRecipient,name:event.target.value})}/></div><div className="field"><label htmlFor="picked-section">Bagian / jabatan</label><input id="picked-section" placeholder="Contoh: Tutor, Peserta, Panitia" value={selectedRecipient.section} onChange={(event)=>setSelectedRecipient({...selectedRecipient,section:event.target.value})}/></div><div className="selected-head-note">Kop: {head.name || 'Pilih dan simpan kop lembaga dahulu'}</div><button type="button" className="button button-primary certificate-full-button" onClick={printSelected}>Pratinjau & Cetak</button></div>}
      </section>
    </div>
    <section className="certificate-panel certificate-archive-panel"><div className="eyebrow">03 · ARSIP DOKUMEN</div><h2>Arsip PDF per Lembaga & Bulan</h2><p className="panel-description">Setelah mencetak, simpan sebagai PDF dari dialog cetak. Kembali ke sini untuk mengunggah file ke folder arsip.</p>
      <form className="pdf-upload-form" onSubmit={uploadPdf}><div className="field"><label htmlFor="archive-month">Bulan dokumen</label><input id="archive-month" type="month" value={monthKey} onChange={(event)=>setMonthKey(event.target.value)} required/></div><div className="field"><label htmlFor="archive-pdf">File PDF (maks. 3 MB)</label><input id="archive-pdf" type="file" accept="application/pdf,.pdf" onChange={(event)=>setPdfFile(event.target.files?.[0]||null)} required/></div><button className="button button-primary" disabled={busy}>{busy?'Mengunggah…':'Upload ke Arsip'}</button></form>
      <div className="archive-groups">{groups.length?groups.map((group)=><details className="archive-group" key={`${group.institution}-${group.monthKey}`}><summary><span>{group.institution}</span><span>{monthName(group.monthKey)} · {group.files.length} file</span></summary><ul>{group.files.map((file)=><li key={file.id}><a href={`/api/admin/certificate-pdf/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">{file.fileName}</a><button type="button" className="button-danger" onClick={()=>deletePdf(file)}>Hapus</button></li>)}</ul></details>):<div className="dashboard-state">Belum ada PDF di arsip.</div>}</div>
    </section>
  </section>;
}
