export function printVisitorCertificate(visitor, letterhead = null) {
  const params = new URLSearchParams({
    nama: visitor.namaLengkap || '',
    lahir: visitor.tempatTanggalLahir || '',
    instansi: visitor.asalInstansi || '',
    jabatan: visitor.jabatan || '',
    nomor: visitor.nomor || '',
    photoId: visitor.id || '',
    orgName: letterhead?.orgName || '',
    orgBranch: letterhead?.orgBranch || '',
    orgAddress: letterhead?.orgAddress || '',
    orgEmail: letterhead?.orgEmail || '',
    headId: letterhead?.id || '',
    hasLogoLeft: String(Boolean(letterhead?.hasLogoLeft)),
    hasLogoRight: String(Boolean(letterhead?.hasLogoRight)),
  });
  const popup = window.open('about:blank', '_blank');
  if (!popup) throw new Error('Popup cetak diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
  popup.opener = null;
  popup.location.replace(`/api/admin/certificate?${params.toString()}`);
}
