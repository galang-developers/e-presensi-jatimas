import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { printVisitorCertificate } from '../lib/certificate.js';
import { compressSelfie } from '../lib/image.js';
import CertificateManager from './CertificateManager.jsx';
import QrCodeGenerator from './QrCodeGenerator.jsx';

function getAdminView() {
  const path = window.location.pathname.replace(/\/$/, '');
  if (path === '/admin/sertifikat') return 'certificates';
  if (path === '/admin/qrcode') return 'qrcode';
  return 'visitors';
}

const VIEW_META = {
  visitors: {
    title: 'Data Buku Tamu',
    description: 'Kelola daftar kunjungan, sunting data atau foto pengunjung, serta ekspor rekap Excel.',
  },
  certificates: {
    title: 'Sertifikat & Arsip',
    description: 'Simpan template kop per lembaga, pilih penerima, dan arsipkan dokumen PDF per bulan.',
  },
  qrcode: {
    title: 'Generator QR Code',
    description: 'Buat poster QR code berlogo lembaga dengan email atau unduh gambar QR code saja.',
  },
};

function SidebarIcon({ name }) {
  const props = { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'visitors') return <svg {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
  if (name === 'certificates') return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>;
  if (name === 'qrcode') return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" /></svg>;
  if (name === 'external') return <svg {...props}><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>;
  if (name === 'logout') return <svg {...props}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>;
  if (name === 'menu') return <svg {...props}><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>;
  return null;
}

function ErrorNotice({ children }) {
  return children ? <p className="form-notice error-notice" role="alert">{children}</p> : null;
}

function LoginPanel({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Login gagal. Periksa kembali username dan password.');
      onLogin();
    } catch (reason) { setError(reason.message || 'Login belum dapat dilakukan.'); }
    finally { setBusy(false); }
  }
  return <section className="login-card">
    <div className="eyebrow">AREA PENGELOLA</div><h1>Login Admin</h1>
    <p>Masuk untuk melihat data kunjungan dan mengunduh rekap buku tamu.</p>
    <form onSubmit={submit}>
      <div className="field"><label htmlFor="admin-username">Username</label><input id="admin-username" autoComplete="username" maxLength={120} value={username} onChange={(event) => setUsername(event.target.value)} required /></div>
      <div className="field"><label htmlFor="admin-password">Password</label><input id="admin-password" type="password" autoComplete="current-password" maxLength={300} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
      <ErrorNotice>{error}</ErrorNotice>
      <button className="button button-primary submit-button" disabled={busy}>{busy ? 'Memeriksa…' : 'MASUK'}</button>
    </form>
    <a className="text-link back-link" href="/">Kembali ke Form Buku Tamu</a>
  </section>;
}

function VisitorDashboard({ onLogout }) {
  const [visitors, setVisitors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const [photoId, setPhotoId] = useState('');
  const [photoVersions, setPhotoVersions] = useState({});
  const [mobilePrintNotice, setMobilePrintNotice] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editValues, setEditValues] = useState(null);
  const [editPhotoBusy, setEditPhotoBusy] = useState(false);
  const [editPhotoError, setEditPhotoError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editFileRef = useRef(null);

  const photoUrl = useCallback((id) => {
    const version = photoVersions[id] || 0;
    return `/api/visitor-photo?id=${encodeURIComponent(id)}${version ? `&v=${version}` : ''}`;
  }, [photoVersions]);

  const loadVisitors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/visitors', { credentials: 'same-origin', cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onLogout();
      if (!response.ok) throw new Error(result.error || 'Data buku tamu belum dapat dimuat.');
      setVisitors(result.visitors || []);
    } catch (reason) { setError(reason.message || 'Data buku tamu belum dapat dimuat.'); }
    finally { setLoading(false); }
  }, [onLogout]);

  useEffect(() => { loadVisitors(); }, [loadVisitors]);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('id-ID');
    if (!term) return visitors;
    return visitors.filter((visitor) => [visitor.namaLengkap, visitor.tempatTanggalLahir, visitor.jabatan, visitor.asalInstansi, visitor.tujuanKunjungan, visitor.hariTanggal].join(' ').toLocaleLowerCase('id-ID').includes(term));
  }, [query, visitors]);

  async function exportExcel() {
    setExporting(true);
    setError('');
    try {
      const response = await fetch('/api/visitors-export', { credentials: 'same-origin', cache: 'no-store' });
      if (response.status === 401) return onLogout();
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'File Excel belum dapat dibuat.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `buku-tamu-${new Date().toISOString().slice(0, 10)}.xls`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (reason) { setError(reason.message || 'File Excel belum dapat dibuat.'); }
    finally { setExporting(false); }
  }

  function startEdit(visitor) {
    setEditing(visitor);
    setEditValues({
      namaLengkap: visitor.namaLengkap,
      tempatTanggalLahir: visitor.tempatTanggalLahir || '',
      jabatan: visitor.jabatan,
      asalInstansi: visitor.asalInstansi,
      tujuanKunjungan: visitor.tujuanKunjungan || '',
      selfieDataUrl: '',
    });
    setEditPhotoError('');
    setError('');
  }

  async function handleEditPhotoSelect(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setEditPhotoBusy(true);
    setEditPhotoError('');
    try {
      const dataUrl = await compressSelfie(file);
      setEditValues((current) => ({ ...current, selfieDataUrl: dataUrl }));
    } catch (reason) {
      setEditPhotoError(reason.message || 'Foto baru tidak dapat diproses.');
    } finally {
      setEditPhotoBusy(false);
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (editPhotoBusy) return;
    setSavingEdit(true);
    setError('');
    try {
      const response = await fetch(`/api/visitors/${encodeURIComponent(editing.id)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editValues),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onLogout();
      if (!response.ok) throw new Error(result.error || 'Perubahan belum dapat disimpan.');
      const editedId = editing.id;
      const photoReplaced = Boolean(editValues.selfieDataUrl);
      setEditing(null);
      setEditValues(null);
      if (photoReplaced) {
        setPhotoVersions((current) => ({ ...current, [editedId]: (current[editedId] || 0) + 1 }));
      }
      await loadVisitors();
    } catch (reason) { setError(reason.message || 'Perubahan belum dapat disimpan.'); }
    finally { setSavingEdit(false); }
  }

  async function deleteVisitor(visitor) {
    if (!window.confirm(`Hapus data kunjungan ${visitor.namaLengkap}? Foto selfienya juga akan dihapus.`)) return;
    setError('');
    try {
      const response = await fetch(`/api/visitors/${encodeURIComponent(visitor.id)}`, { method: 'DELETE', credentials: 'same-origin' });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) return onLogout();
      if (!response.ok) throw new Error(result.error || 'Data belum dapat dihapus.');
      await loadVisitors();
    } catch (reason) { setError(reason.message || 'Data belum dapat dihapus.'); }
  }

  function requestCertificatePrint(visitor) {
    const phoneViewport = window.matchMedia('(max-width: 767px)').matches;
    const phoneDevice = /iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile/i.test(navigator.userAgent);
    if (phoneViewport || phoneDevice) {
      setMobilePrintNotice(true);
      return;
    }
    try { printVisitorCertificate(visitor); }
    catch (reason) { setError(reason.message || 'Jendela cetak belum dapat dibuka.'); }
  }

  return (
    <section className="admin-dashboard">
      <ErrorNotice>{error}</ErrorNotice>

      <div className="data-card">
        <div className="data-card-toolbar">
          <label className="search-box">
            <span className="visually-hidden">Cari pengunjung</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, instansi, jabatan, atau tujuan…" />
          </label>
          <div className="toolbar-actions">
            <span className="record-count">
              {query.trim() ? `${filtered.length} dari ${visitors.length} kunjungan` : `${visitors.length} kunjungan`}
            </span>
            <button className="button button-primary export-button" type="button" onClick={exportExcel} disabled={exporting}>
              {exporting ? 'Menyiapkan…' : 'Unduh Excel'}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="dashboard-state">Memuat data buku tamu…</div>
        ) : filtered.length === 0 ? (
          <div className="dashboard-state">
            <strong>{visitors.length ? 'Data tidak ditemukan' : 'Belum ada kunjungan'}</strong>
            <span>{visitors.length ? 'Coba kata kunci pencarian yang berbeda.' : 'Data yang dikirim melalui formulir buku tamu akan tampil di sini.'}</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="visitor-table">
              <thead>
                <tr>
                  <th className="col-num">No</th>
                  <th>Pengunjung</th>
                  <th>Waktu Kunjungan</th>
                  <th>Jabatan &amp; Instansi</th>
                  <th>Tujuan Kunjungan</th>
                  <th className="col-actions">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((visitor) => (
                  <tr key={visitor.id}>
                    <td className="col-num">{visitor.nomor}</td>
                    <td>
                      <div className="visitor-identity">
                        <button
                          className="photo-thumb-button"
                          type="button"
                          onClick={() => setPhotoId(visitor.id)}
                          aria-label={`Lihat selfie ${visitor.namaLengkap}`}
                          title="Klik untuk memperbesar foto"
                        >
                          <img src={photoUrl(visitor.id)} alt={visitor.namaLengkap} loading="lazy" />
                        </button>
                        <div className="cell-stack">
                          <span className="cell-primary">{visitor.namaLengkap}</span>
                          <span className="cell-secondary">{visitor.tempatTanggalLahir || '—'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="cell-stack">
                        <span className="cell-primary">{visitor.hariTanggal}</span>
                        <span className="cell-secondary">{visitor.jamMasuk} WIB</span>
                      </div>
                    </td>
                    <td>
                      <div className="cell-stack">
                        <span className="cell-primary">{visitor.asalInstansi}</span>
                        <span className="cell-secondary">{visitor.jabatan}</span>
                      </div>
                    </td>
                    <td className="purpose-cell">{visitor.tujuanKunjungan || '—'}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        <button type="button" className="table-action-btn" onClick={() => startEdit(visitor)}>Edit</button>
                        <button type="button" className="table-action-btn table-action-cert" onClick={() => requestCertificatePrint(visitor)}>Sertifikat</button>
                        <button type="button" className="table-action-btn table-action-danger" onClick={() => deleteVisitor(visitor)}>Hapus</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="data-card-footer">
          <span>File Excel berisi rekap kehadiran terformat rapi (tanpa foto selfie).</span>
          <span>Klik foto pengunjung untuk memperbesar.</span>
        </div>
      </div>

      {photoId && (
        <div className="photo-modal" role="presentation" onClick={() => setPhotoId('')}>
          <div className="photo-modal-content" role="dialog" aria-modal="true" aria-label="Foto selfie pengunjung" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setPhotoId('')} aria-label="Tutup">×</button>
            <img src={photoUrl(photoId)} alt="Selfie pengunjung" />
            <button type="button" className="button button-secondary" onClick={() => setPhotoId('')}>Tutup</button>
          </div>
        </div>
      )}

      {mobilePrintNotice && (
        <div className="photo-modal" role="presentation" onClick={() => setMobilePrintNotice(false)}>
          <section className="mobile-print-notice" role="dialog" aria-modal="true" aria-labelledby="mobile-print-title" onClick={(event) => event.stopPropagation()}>
            <div className="mobile-print-icon" aria-hidden="true">▣</div>
            <h2 id="mobile-print-title">Cetak lewat laptop</h2>
            <p>Sertifikat hanya dapat dibuka dan dicetak melalui laptop atau komputer. Silakan akses dashboard admin dari laptop untuk melanjutkan.</p>
            <button type="button" className="button button-primary" onClick={() => setMobilePrintNotice(false)}>Mengerti</button>
          </section>
        </div>
      )}

      {editing && (
        <div className="photo-modal" role="presentation" onClick={() => !savingEdit && setEditing(null)}>
          <section className="edit-modal" role="dialog" aria-modal="true" aria-label="Edit data pengunjung" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label="Tutup" disabled={savingEdit}>×</button>
            <div className="eyebrow">PERBARUI CATATAN</div>
            <h2>Edit Data Pengunjung</h2>
            <form onSubmit={saveEdit}>
              <div className="edit-photo-field">
                <img
                  src={editValues.selfieDataUrl || photoUrl(editing.id)}
                  alt={`Foto ${editing.namaLengkap}`}
                  className="edit-photo-preview"
                />
                <div className="edit-photo-controls">
                  <strong>{editValues.selfieDataUrl ? 'Foto pengganti siap disimpan' : 'Foto Pengunjung'}</strong>
                  <span>Mengganti foto akan menimpa file foto lama tanpa membuat file baru.</span>
                  <div className="edit-photo-buttons">
                    <input
                      ref={editFileRef}
                      id="edit-selfie-file"
                      type="file"
                      accept="image/*"
                      className="visually-hidden"
                      onChange={handleEditPhotoSelect}
                    />
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={editPhotoBusy || savingEdit}
                      onClick={() => editFileRef.current?.click()}
                    >
                      {editPhotoBusy ? 'Memproses…' : 'Ganti Foto'}
                    </button>
                    {editValues.selfieDataUrl && (
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={savingEdit}
                        onClick={() => setEditValues((current) => ({ ...current, selfieDataUrl: '' }))}
                      >
                        Batal Ganti
                      </button>
                    )}
                  </div>
                  {editPhotoError && <span className="field-error">{editPhotoError}</span>}
                </div>
              </div>

              {[['namaLengkap', 'Nama Lengkap'], ['tempatTanggalLahir', 'Tempat, Tanggal Lahir'], ['jabatan', 'Jabatan'], ['asalInstansi', 'Asal Instansi']].map(([name, label]) => (
                <div className="field" key={name}>
                  <label htmlFor={`edit-${name}`}>{label}</label>
                  <input
                    id={`edit-${name}`}
                    maxLength={name === 'namaLengkap' ? 120 : name === 'tempatTanggalLahir' || name === 'asalInstansi' ? 150 : 100}
                    required
                    value={editValues[name]}
                    onChange={(event) => setEditValues((current) => ({ ...current, [name]: event.target.value }))}
                  />
                </div>
              ))}
              <div className="field">
                <label htmlFor="edit-tujuanKunjungan">Tujuan Kunjungan (opsional)</label>
                <textarea
                  id="edit-tujuanKunjungan"
                  rows="3"
                  maxLength="1000"
                  value={editValues.tujuanKunjungan}
                  onChange={(event) => setEditValues((current) => ({ ...current, tujuanKunjungan: event.target.value }))}
                />
              </div>
              <div className="edit-actions">
                <button type="button" className="button button-secondary" onClick={() => setEditing(null)} disabled={savingEdit}>Batal</button>
                <button type="submit" className="button button-primary" disabled={savingEdit || editPhotoBusy}>
                  {savingEdit ? 'Menyimpan…' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default function AdminPage() {
  const [authState, setAuthState] = useState('checking');
  const [adminView, setAdminView] = useState(getAdminView);
  const [authError, setAuthError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const checkSession = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/session', { credentials: 'same-origin', cache: 'no-store' });
      const result = await response.json();
      setAuthState(result.authenticated ? 'authenticated' : 'anonymous');
    } catch {
      setAuthError('Koneksi ke server belum tersedia. Periksa konfigurasi layanan penyimpanan.');
      setAuthState('anonymous');
    }
  }, []);

  useEffect(() => { checkSession(); }, [checkSession]);
  useEffect(() => {
    const syncView = () => setAdminView(getAdminView());
    window.addEventListener('popstate', syncView);
    return () => window.removeEventListener('popstate', syncView);
  }, []);

  const logout = useCallback(async () => {
    try { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }); }
    finally { setAuthState('anonymous'); }
  }, []);

  const navigateView = useCallback((view, path) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setAdminView(view);
    setSidebarOpen(false);
  }, []);

  if (authState !== 'authenticated') {
    return (
      <div className="admin-shell">
        <header className="admin-header">
          <a className="brand" href="/" aria-label="E-Presensi Jati Mas">
            <span className="brand-mark" aria-hidden="true">JM</span>
            <span className="brand-text"><strong>E-PRESENSI</strong><span>JATI MAS</span></span>
          </a>
          <a className="text-link" href="/">Form Buku Tamu</a>
        </header>
        <main className="admin-main login-main">
          {authError && <ErrorNotice>{authError}</ErrorNotice>}
          {authState === 'checking' ? <div className="dashboard-state">Memeriksa sesi admin…</div> : <LoginPanel onLogin={checkSession} />}
        </main>
        <footer><span>© {new Date().getFullYear()} PKBM Jati Mas</span><span>Area Admin</span></footer>
      </div>
    );
  }

  const meta = VIEW_META[adminView] || VIEW_META.visitors;

  return (
    <div className="admin-workspace">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

      <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Menu navigasi admin">
        <div className="sidebar-brand">
          <div className="sidebar-brand-badge" aria-hidden="true">JM</div>
          <div className="sidebar-brand-text">
            <strong>E-Presensi</strong>
            <span>PKBM Jati Mas · Admin</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label">PENGELOLAAN DATA</div>
          <button
            type="button"
            className={`sidebar-item${adminView === 'visitors' ? ' is-active' : ''}`}
            onClick={() => navigateView('visitors', '/admin')}
          >
            <SidebarIcon name="visitors" />
            <span>Data Buku Tamu</span>
          </button>
          <button
            type="button"
            className={`sidebar-item${adminView === 'certificates' ? ' is-active' : ''}`}
            onClick={() => navigateView('certificates', '/admin/sertifikat')}
          >
            <SidebarIcon name="certificates" />
            <span>Sertifikat &amp; Arsip</span>
          </button>
          <button
            type="button"
            className={`sidebar-item${adminView === 'qrcode' ? ' is-active' : ''}`}
            onClick={() => navigateView('qrcode', '/admin/qrcode')}
          >
            <SidebarIcon name="qrcode" />
            <span>Generator QR Code</span>
          </button>

          <div className="sidebar-section-label sidebar-section-spaced">TAUTAN PUBLIK</div>
          <a className="sidebar-item" href="/">
            <SidebarIcon name="external" />
            <span>Form Buku Tamu</span>
          </a>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-user-avatar" aria-hidden="true">AD</div>
            <div className="sidebar-user-info">
              <strong>Admin</strong>
              <span>Pengelola PKBM</span>
            </div>
          </div>
          <button type="button" className="sidebar-logout" onClick={logout}>
            <SidebarIcon name="logout" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <div className="admin-content-shell">
        <header className="admin-topbar">
          <button
            type="button"
            className="sidebar-toggle"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label="Buka menu navigasi"
          >
            <SidebarIcon name="menu" />
          </button>
          <div className="admin-topbar-copy">
            <h1>{meta.title}</h1>
            <p>{meta.description}</p>
          </div>
        </header>

        <main className="admin-workspace-main">
          {authError && <ErrorNotice>{authError}</ErrorNotice>}
          {adminView === 'certificates' ? (
            <CertificateManager onBack={() => navigateView('visitors', '/admin')} />
          ) : adminView === 'qrcode' ? (
            <QrCodeGenerator onBack={() => navigateView('visitors', '/admin')} />
          ) : (
            <VisitorDashboard onLogout={logout} />
          )}
        </main>
      </div>
    </div>
  );
}
