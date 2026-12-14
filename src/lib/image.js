export async function compressSelfie(file) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('Pilih file foto yang valid.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Ukuran foto maksimal 15 MB.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Foto tidak dapat dibaca. Coba pilih ulang gambar.');
  }
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  let quality = 0.84;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 3_400_000 && quality > 0.52) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  if (dataUrl.length > 3_400_000) throw new Error('Foto masih terlalu besar. Gunakan gambar dengan ukuran lebih kecil.');
  return dataUrl;
}
