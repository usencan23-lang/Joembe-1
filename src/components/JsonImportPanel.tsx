import { Download, FileJson, Image as ImageIcon, LogIn, Upload, X } from 'lucide-react';
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import { ImportProgress } from '../lib/storeService';
import {
  generateSampleProductsJson,
  ImportableProduct,
  JsonImportResult,
  MAX_IMPORT_ITEMS,
  parseProductsFromFile,
  parseProductsJsonWithImages,
  resolveProductMatches,
} from '../utils/jsonImport';
import { formatRupiah, Product } from '../utils/validation';

interface JsonImportPanelProps {
  isAdmin: boolean;
  existingProducts?: Product[];
  storeScope?: { storeId: string; isDefaultStore?: boolean };
  importing: boolean;
  importProgress?: ImportProgress | null;
  onClose: () => void;
  onConfirmImport: (items: ImportableProduct[]) => Promise<void>;
  onSignIn: () => Promise<void>;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function JsonImportPanel({
  isAdmin,
  existingProducts = [],
  storeScope,
  importing,
  importProgress,
  onClose,
  onConfirmImport,
  onSignIn,
}: JsonImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parsePercent, setParsePercent] = useState(0);
  const [result, setResult] = useState<JsonImportResult | null>(null);

  const matchPreview = useMemo(() => {
    if (!result || result.validItems.length === 0 || existingProducts.length === 0) return null;
    return resolveProductMatches(result.validItems, existingProducts, storeScope);
  }, [result, existingProducts, storeScope]);

  const handleAnalyzeText = async (text: string, label?: string) => {
    setRawText(text);
    setFileMeta(label ? { name: label, size: text.length } : null);
    setParsing(true);
    setParsePercent(0);
    try {
      const parsed = await parseProductsJsonWithImages(text, (pct) => {
        setParsePercent(pct);
      });
      setResult(parsed);
    } finally {
      setParsing(false);
      setParsePercent(100);
    }
  };

  const readFile = async (file: File) => {
    setFileMeta({ name: file.name, size: file.size });
    // Never load huge files (e.g. 10MB-100MB+) into React textarea state to prevent mobile OOM crashes
    setRawText('');
    setResult(null);
    setParsing(true);
    setParsePercent(0);

    try {
      const parsed = await parseProductsFromFile(file, (pct) => {
        setParsePercent(pct);
      });
      setResult(parsed);
    } catch {
      setResult({
        totalFound: 0,
        validItems: [],
        errors: [],
        formatError: 'Gagal membaca file JSON. Pastikan ukuran dan format file dapat diakses oleh perangkat Anda.',
      });
    } finally {
      setParsing(false);
      setParsePercent(100);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void readFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void readFile(file);
    }
  };

  const handleDownloadSample = () => {
    const sample = generateSampleProductsJson();
    const blob = new Blob([sample], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'contoh-katalog-joembe.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleLoadSample = () => {
    void handleAnalyzeText(generateSampleProductsJson(), 'contoh-katalog-joembe.json');
  };

  const handleSubmit = async () => {
    if (!result || result.validItems.length === 0) return;
    await onConfirmImport(result.validItems);
  };

  return (
    <div className="bg-white border border-[#E4E4E0] p-6 sm:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#171717]">
            Import Data Produk dari JSON
          </h2>
          <p className="text-xs text-[#525252] mt-1 leading-relaxed max-w-2xl">
            Mendukung file besar (hingga 100 MB+ dengan pembacaan bertahap) serta format backup <span className="font-medium text-[#171717]">KasirToko</span> (<span className="font-medium">sellPrice, barcode, unit, photoPath</span>), format standar bahasa Inggris (<span className="font-medium">name, price, stock</span>), maupun bahasa Indonesia (<span className="font-medium">nama, harga, stok</span>). Maksimal {MAX_IMPORT_ITEMS} produk per import.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel import JSON"
          className="w-8 h-8 flex items-center justify-center text-[#525252] hover:text-[#171717] hover:bg-[#EFEFEC] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* File Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`border border-dashed p-6 sm:p-8 text-center transition-colors ${
          dragging ? 'border-[#1B4332] bg-[#1B4332]/5' : 'border-[#D4D4CE] bg-[#F8F8F6]'
        }`}
      >
        <input
          ref={fileInputRef}
          id="json-file-input"
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="sr-only"
        />
        <FileJson className="w-8 h-8 mx-auto text-[#525252] stroke-[1.4] mb-2.5" aria-hidden="true" />
        <p className="text-sm font-medium text-[#171717]">
          {fileMeta
            ? `${fileMeta.name} (${formatFileSize(fileMeta.size)})`
            : 'Seret file .json ke sini atau pilih dari perangkat'}
        </p>
        <p className="text-xs text-[#525252] mt-1">
          File besar dibaca langsung tanpa memenuhi layar teks agar tetap ringan di ponsel.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={parsing || importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{parsing ? 'Membaca File...' : 'Pilih File JSON'}</span>
          </button>
          <button
            type="button"
            disabled={parsing || importing}
            onClick={handleLoadSample}
            className="px-4 py-2 text-xs font-medium text-[#171717] bg-white border border-[#E4E4E0] hover:border-[#171717] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Coba Contoh Data
          </button>
          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#525252] bg-white border border-[#E4E4E0] hover:text-[#171717] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Template</span>
          </button>
        </div>

        {parsing && (
          <div className="mt-5 max-w-sm mx-auto space-y-1.5">
            <div className="w-full h-1.5 bg-[#E4E4E0] overflow-hidden">
              <div
                className="h-full bg-[#1B4332] transition-all duration-150"
                style={{ width: `${parsePercent}%` }}
              />
            </div>
            <p className="text-xs text-[#525252] tabular-nums">
              Membaca & memproses foto produk... {parsePercent}%
            </p>
          </div>
        )}
      </div>

      {/* Paste JSON fallback textarea (only for small manual snippets) */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="json-paste-area" className="text-xs font-medium text-[#171717]">
            Atau Tempel Teks JSON Kecil Secara Manual
          </label>
          <button
            type="button"
            onClick={() => void handleAnalyzeText(rawText, 'input-manual.json')}
            className="text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Periksa Data JSON
          </button>
        </div>
        <textarea
          id="json-paste-area"
          rows={4}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder='[{"name": "Teko Keramik", "category": "Kopi & Teh", "material": "Stoneware", "price": 250000, "stock": 10, "variants": ["Putih"], "description": "Teko seduh keramik buatan tangan."}]'
          className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-[#E4E4E0] text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#1B4332]"
        />
      </div>

      {/* Validation & Preview Result */}
      {result && (
        <div className="space-y-4 pt-4 border-t border-[#E4E4E0]">
          {result.formatError ? (
            <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]" role="alert">
              {result.formatError}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252]">
                <p className="tabular-nums">
                  {result.detectedSource && (
                    <>
                      Sumber terdeteksi:{' '}
                      <span className="font-semibold text-[#171717]">{result.detectedSource}</span> ·{' '}
                    </>
                  )}
                  Ditemukan <span className="font-semibold text-[#171717]">{result.totalFound}</span> data ·{' '}
                  <span className="font-semibold text-[#1B4332]">{result.validItems.length} valid</span>
                  {result.errors.length > 0 && (
                    <>
                      {' '}· <span className="font-semibold text-[#991B1B]">{result.errors.length} bermasalah</span>
                    </>
                  )}
                </p>
              {result.validItems.length > 0 && (
                <span className="tabular-nums">
                  {matchPreview
                    ? `${matchPreview.createCount} baru · ${matchPreview.updateCount} update (nama/ID sama)`
                    : 'Nama atau ID produk yang sama akan diperbarui otomatis.'}
                </span>
              )}
              </div>

              {Boolean(result.mergedDuplicatesCount && result.mergedDuplicatesCount > 0) && (
                <div className="p-3.5 bg-[#F8F8F6] border border-[#E4E4E0] text-xs text-[#525252] leading-relaxed">
                  <span className="font-medium text-[#171717] tabular-nums">
                    {result.mergedDuplicatesCount} baris dengan nama produk sama di dalam file digabung otomatis
                  </span>{' '}
                  agar tidak membuat data ganda.
                </div>
              )}

              {Boolean(result.extractedImagesCount && result.extractedImagesCount > 0) && (
                <div className="p-3.5 bg-[#1B4332]/5 border border-[#1B4332]/20 text-xs text-[#1B4332] leading-relaxed">
                  <span className="font-semibold tabular-nums">
                    {result.extractedImagesCount} foto produk berhasil diekstrak & dikompresi otomatis
                  </span>{' '}
                  dari file JSON dan siap ditampilkan sebagai foto produk di etalase.
                </div>
              )}

              {Boolean(result.skippedLocalImagesCount && result.skippedLocalImagesCount > 0) && (
                <div className="p-3.5 bg-[#F8F8F6] border border-[#E4E4E0] text-xs text-[#525252] leading-relaxed">
                  <span className="font-medium text-[#171717] tabular-nums">
                    {result.skippedLocalImagesCount} produk hanya berisi path file lokal perangkat
                  </span>{' '}
                  (misalnya <span className="font-mono">/data/...</span>) sehingga tidak dapat dibaca langsung oleh browser. Data produk tetap diimpor lengkap.
                </div>
              )}

              {Boolean(result.strippedImagesCount && result.strippedImagesCount > 0) && (
                <div className="p-3.5 bg-[#F8F8F6] border border-[#E4E4E0] text-xs text-[#525252] leading-relaxed">
                  <span className="font-medium text-[#171717] tabular-nums">
                    {result.strippedImagesCount} gambar tidak valid / terlalu besar dilewati
                  </span>{' '}
                  agar impor tetap aman. Data nama, harga, stok, satuan, dan kategori tetap berhasil dibaca.
                </div>
              )}

              {result.errors.length > 0 && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] p-4 space-y-2" role="alert">
                  <p className="text-xs font-semibold text-[#991B1B]">
                    Beberapa baris dilewati karena belum sesuai format:
                  </p>
                  <ul className="space-y-1 text-xs text-[#7F1D1D]">
                    {result.errors.slice(0, 8).map((err) => (
                      <li key={`${err.row}-${err.name}`}>
                        <span className="font-medium tabular-nums">Baris {err.row} ({err.name}):</span>{' '}
                        {err.messages.join(' ')}
                      </li>
                    ))}
                    {result.errors.length > 8 && (
                      <li className="italic">
                        ...dan {result.errors.length - 8} baris bermasalah lainnya.
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {result.validItems.length > 0 && (
                <div className="overflow-x-auto border border-[#E4E4E0]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F8F6] border-b border-[#E4E4E0] text-[#525252]">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">Produk</th>
                        <th className="py-2.5 px-3 font-medium">Kategori</th>
                        <th className="py-2.5 px-3 font-medium">Satuan / Varian</th>
                        <th className="py-2.5 px-3 font-medium text-right">Harga</th>
                        <th className="py-2.5 px-3 font-medium text-right">Stok</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E4E0] bg-white">
                      {result.validItems.slice(0, 12).map((item, idx) => {
                        const thumbSrc = item.photo?.dataUrl || item.imageUrl;
                        const rowAction = matchPreview?.matches[idx]?.action;
                        return (
                          <tr key={item.id}>
                            <td className="py-2.5 px-3 font-medium text-[#171717]">
                              <div className="flex items-center gap-2.5 min-w-[160px]">
                                {thumbSrc ? (
                                  <img
                                    src={thumbSrc}
                                    alt={item.name}
                                    className="w-10 h-10 object-cover bg-[#EFEFEC] border border-[#E4E4E0] shrink-0"
                                  />
                                ) : (
                                  <div
                                    aria-hidden="true"
                                    className="w-10 h-10 bg-[#F8F8F6] border border-[#E4E4E0] flex items-center justify-center text-[#A3A39E] shrink-0"
                                  >
                                    <ImageIcon className="w-4 h-4 stroke-[1.5]" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <span className="block leading-snug">{item.name}</span>
                                  {rowAction && (
                                    <span
                                      className={`block text-[11px] font-normal ${
                                        rowAction === 'update' ? 'text-[#1B4332]' : 'text-[#525252]'
                                      }`}
                                    >
                                      {rowAction === 'update' ? 'Update produk ada' : 'Produk baru'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-[#525252]">{item.category}</td>
                            <td className="py-2.5 px-3 text-[#525252] truncate max-w-[180px]">
                              {item.variants.join(', ')}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[#171717] whitespace-nowrap">
                              {formatRupiah(item.price)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[#171717]">
                              {item.stock}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {result.validItems.length > 12 && (
                    <p className="px-3 py-2 text-xs text-[#525252] bg-[#F8F8F6] border-t border-[#E4E4E0] tabular-nums">
                      Menampilkan 12 dari {result.validItems.length} produk valid.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={importing || result.validItems.length === 0}
                    onClick={handleSubmit}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] disabled:opacity-50 transition-colors cursor-pointer tabular-nums"
                  >
                    {importing
                      ? importProgress
                        ? importProgress.phase === 'images'
                          ? `Menyimpan foto ${importProgress.saved} / ${importProgress.total}...`
                          : `Menyimpan produk ${importProgress.saved} / ${importProgress.total}...`
                        : 'Menyimpan ke Firestore...'
                      : `Import ${result.validItems.length} Produk${result.extractedImagesCount ? ` & ${result.extractedImagesCount} Foto` : ''}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#143326] transition-colors cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Masuk Akun Toko untuk Menyimpan</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => {
                    setRawText('');
                    setFileMeta(null);
                    setResult(null);
                    setParsePercent(0);
                  }}
                  className="px-4 py-2.5 text-sm text-[#525252] border border-[#E4E4E0] hover:text-[#171717] cursor-pointer"
                >
                  Bersihkan
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
