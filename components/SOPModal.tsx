import React from 'react';

interface SOPModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SOPModal: React.FC<SOPModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-4 border-b pb-2">
            <h2 className="text-2xl font-bold text-gray-800">SOP Penggunaan Aplikasi</h2>
            <button onClick={onClose} className="text-gray-500 hover:text-red-500 text-2xl">&times;</button>
          </div>
          
          <div className="space-y-4 text-gray-700">
            <section>
              <h3 className="font-bold text-blue-600 text-lg">1. Memilih Mode Aplikasi</h3>
              <ul className="list-disc pl-5 mt-1">
                <li>Gunakan Tab <strong>Housekeeping</strong> untuk pekerjaan kebersihan.</li>
                <li>Gunakan Tab <strong>CME</strong> untuk pemeliharaan Sipil, Mekanikal, dan Elektrikal.</li>
                <li>Setel Bulan dan Tahun laporan di bagian atas halaman.</li>
              </ul>
            </section>

            <section>
              <h3 className="font-bold text-blue-600 text-lg">2. Upload Foto & Kompresi</h3>
              <ul className="list-disc pl-5 mt-1">
                <li>Klik tombol <strong>"Upload Foto"</strong> pada setiap item pekerjaan.</li>
                <li>Pilih satu atau banyak foto sekaligus.</li>
                <li>Sistem akan otomatis <strong>mengompres</strong> ukuran foto agar ringan.</li>
                <li><strong>Deteksi Duplikat:</strong> Jika foto yang sama pernah diupload (walau beda nama file), sistem akan memberi peringatan.</li>
              </ul>
            </section>

             <section>
              <h3 className="font-bold text-blue-600 text-lg">3. Penyimpanan (Auto-Save)</h3>
              <ul className="list-disc pl-5 mt-1">
                <li><strong>Auto-Save:</strong> Aplikasi menyimpan pekerjaan Anda secara otomatis di browser. Jika Anda refresh atau tutup tab, data tidak hilang (selama di browser/perangkat yang sama).</li>
                <li><strong>Reset:</strong> Gunakan tombol "Reset / Hapus Semua" jika ingin memulai bulan baru yang bersih.</li>
              </ul>
            </section>

            <section>
              <h3 className="font-bold text-blue-600 text-lg">4. Simpan ke File & Google Drive</h3>
              <ul className="list-disc pl-5 mt-1">
                <li><strong>Download JSON:</strong> Untuk backup lokal ke komputer.</li>
                <li><strong>Upload ke Drive:</strong> Klik tombol "Connect Drive". Anda perlu login akun Google. File laporan (JSON) akan langsung terupload ke Drive Anda.</li>
                <li><em>Catatan:</em> Pastikan pop-up browser diizinkan untuk login Google.</li>
              </ul>
            </section>
            
            <section>
              <h3 className="font-bold text-blue-600 text-lg">5. Mencetak Laporan</h3>
              <ul className="list-disc pl-5 mt-1">
                <li>Klik tombol <strong>"Print Laporan"</strong> di bagian bawah.</li>
                <li>Tampilan akan otomatis menyesuaikan format kertas (A4) dan menyembunyikan tombol-tombol yang tidak perlu.</li>
              </ul>
            </section>
          </div>

          <div className="mt-6 text-right">
            <button 
              onClick={onClose}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
            >
              Saya Mengerti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};