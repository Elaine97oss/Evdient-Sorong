import React, { useState, useEffect, useRef } from 'react';
import { JOB_DATA_HK, JOB_DATA_CME } from './constants';
import { Job, ImageRecord, SessionData } from './types';
import { compressImage, generateImageHash, calculateHashSimilarity, blobToBase64 } from './utils/imageUtils';
import { initGoogleDrive, uploadFileToDrive } from './utils/driveUtils';
import { SOPModal } from './components/SOPModal';

// Declare html2pdf for TypeScript
declare const html2pdf: any;

// Icons
const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
);

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'HK' | 'CME'>('HK');
  const [period, setPeriod] = useState({ bulan: 'MEI', tahun: '2025' });
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [uploadedHashes, setUploadedHashes] = useState<Map<string, string>>(new Map()); // hash -> location name
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("Memproses data...");
  const [sopOpen, setSopOpen] = useState(false);
  
  // Ref for the content we want to print/pdf
  const contentRef = useRef<HTMLDivElement>(null);
  
  // Google Drive State
  const [driveToken, setDriveToken] = useState<string | null>(null);
  
  // Initialize Auto-Save Load
  useEffect(() => {
    const savedData = localStorage.getItem('evident_autosave');
    if (savedData) {
      try {
        const parsed: SessionData = JSON.parse(savedData);
        setActiveTab(parsed.appType);
        setPeriod(parsed.period);
        setImages(parsed.images);
        
        // Rebuild hash map
        const newMap = new Map<string, string>();
        const jobs = parsed.appType === 'HK' ? JOB_DATA_HK : JOB_DATA_CME;
        parsed.images.forEach(img => {
          // Find location name based on job data (simplified for restoration)
          const job = jobs.find(j => j.no === img.jobNo);
          const sub = job?.sub_pekerjaan[img.subJobIndex];
          if (sub) newMap.set(img.hash, sub.nama);
        });
        setUploadedHashes(newMap);
      } catch (e) {
        console.error("Failed to load autosave", e);
      }
    }
  }, []);

  // Auto-Save Effect
  useEffect(() => {
    const session: SessionData = {
      version: '2.0',
      appType: activeTab,
      period,
      images
    };
    localStorage.setItem('evident_autosave', JSON.stringify(session));
  }, [activeTab, period, images]);

  const activeJobs = activeTab === 'HK' ? JOB_DATA_HK : JOB_DATA_CME;

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>, jobNo: number, subJobIndex: number, subJobName: string) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setLoading(true);
    setLoadingMsg("Mengompresi Foto...");
    const newImages: ImageRecord[] = [];
    // Explicitly type the Map to ensure keys/values are strings, avoiding 'unknown' inference
    const newHashes = new Map<string, string>(uploadedHashes);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        // 1. Generate Hash
        const hash = await generateImageHash(file);

        // 2. Duplicate Check
        let duplicateFound = false;
        let duplicateLoc = '';
        
        for (const [existingHash, loc] of newHashes.entries()) {
           const similarity = calculateHashSimilarity(hash, existingHash);
           if (similarity > 85) {
             duplicateFound = true;
             duplicateLoc = loc;
             break;
           }
        }

        if (duplicateFound) {
          const confirmUpload = window.confirm(`Foto mirip terdeteksi di "${duplicateLoc}". Tetap upload?`);
          if (!confirmUpload) continue;
        }

        // 3. Compress
        const compressedBlob = await compressImage(file);
        const base64 = await blobToBase64(compressedBlob);

        newHashes.set(hash, subJobName);
        newImages.push({
          id: `${jobNo}-${subJobIndex}-${Date.now()}-${i}`,
          jobNo,
          subJobIndex,
          data: base64,
          hash,
          timestamp: Date.now()
        });

      } catch (err) {
        console.error("Error processing image", err);
        alert("Gagal memproses salah satu gambar.");
      }
    }

    setImages(prev => [...prev, ...newImages]);
    setUploadedHashes(newHashes);
    setLoading(false);
    
    // Reset input
    event.target.value = '';
  };

  const deleteImage = (id: string, hash: string) => {
    if (!window.confirm("Hapus foto ini?")) return;
    setImages(prev => prev.filter(img => img.id !== id));
    
    // Remove hash from map (simplified)
    const newHashes = new Map<string, string>(uploadedHashes);
    newHashes.delete(hash);
    setUploadedHashes(newHashes);
  };

  const getProgress = () => {
    let totalSubJobs = 0;
    let filledSubJobs = 0;
    
    activeJobs.forEach(job => {
      job.sub_pekerjaan.forEach((_, idx) => {
        totalSubJobs++;
        const hasImage = images.some(img => img.jobNo === job.no && img.subJobIndex === idx);
        if (hasImage) filledSubJobs++;
      });
    });
    
    return totalSubJobs === 0 ? 0 : Math.round((filledSubJobs / totalSubJobs) * 100);
  };

  const handleDownloadJSON = () => {
    const session: SessionData = {
      version: '2.0',
      appType: activeTab,
      period,
      images
    };
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EVIDENT_${activeTab}_${period.bulan}_${period.tahun}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (evt) => {
        try {
            const parsed: SessionData = JSON.parse(evt.target?.result as string);
            if (!parsed.images || !parsed.period) throw new Error("Invalid format");
            
            setActiveTab(parsed.appType || 'HK');
            setPeriod(parsed.period);
            setImages(parsed.images);
            
            // Rebuild Hashes
            const newMap = new Map<string, string>();
            const jobs = parsed.appType === 'HK' || !parsed.appType ? JOB_DATA_HK : JOB_DATA_CME; // Fallback
            parsed.images.forEach(img => {
                const job = jobs.find(j => j.no === img.jobNo);
                const sub = job?.sub_pekerjaan[img.subJobIndex];
                if (sub) newMap.set(img.hash, sub.nama);
            });
            setUploadedHashes(newMap);
            alert("Session berhasil dimuat!");
        } catch (err) {
            alert("File session rusak atau tidak valid.");
        }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    if (confirm("Hapus semua data dan mulai baru?")) {
      setImages([]);
      setUploadedHashes(new Map());
      localStorage.removeItem('evident_autosave');
    }
  };

  const handleConnectDrive = () => {
    // We use the Token Model for a simpler client-side flow
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: (window as any).tempClientId || 'YOUR_CLIENT_ID', 
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response: any) => {
        if (response.access_token) {
          setDriveToken(response.access_token);
          handleGenerateAndUploadPDF(response.access_token);
        }
      },
    });
    client.requestAccessToken();
  };

  const handleGenerateAndUploadPDF = async (token: string) => {
    if (!contentRef.current) return;
    setLoading(true);
    setLoadingMsg("Membuat PDF (Mohon tunggu)...");

    try {
        // 1. Generate PDF Blob from DOM
        const element = contentRef.current;
        const opt = {
            margin: 0.2,
            filename: `EVIDENT_${activeTab}_${period.bulan}_${period.tahun}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' }
        };

        // Add a temporary class to hide delete buttons/inputs during PDF generation
        element.classList.add('generating-pdf');
        
        const pdfBlob = await html2pdf().set(opt).from(element).output('blob');
        
        element.classList.remove('generating-pdf');

        // 2. Upload to Drive
        setLoadingMsg("Mengupload ke Google Drive...");
        const fileName = opt.filename;
        
        await uploadFileToDrive(token, pdfBlob, fileName, 'application/pdf');
        
        alert(`Berhasil! File ${fileName} telah tersimpan di Google Drive Anda.`);
    } catch (error) {
        console.error(error);
        alert("Terjadi kesalahan saat membuat PDF atau upload. Coba lagi.");
    } finally {
        setLoading(false);
    }
  };

  return (
    <div className="min-h-screen pb-12">
      <style>{`
          .generating-pdf .no-print { display: none !important; }
          .generating-pdf .card { break-inside: avoid; border: 1px solid #ccc !important; box-shadow: none !important; }
      `}</style>
      
      <SOPModal isOpen={sopOpen} onClose={() => setSopOpen(false)} />

      {/* Controls Toolbar (Not in PDF) */}
      <div className="no-print bg-white border-b sticky top-0 z-20 shadow-sm p-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
               <h1 className="text-xl font-bold text-slate-800">EVIDENT PRO MANAGER</h1>
               <p className="text-xs text-slate-500">Auto-Save Enabled</p>
            </div>
            
            <div className="flex gap-2">
                 <button onClick={() => setSopOpen(true)} className="px-3 py-2 bg-indigo-100 text-indigo-700 rounded hover:bg-indigo-200 font-medium text-sm">
                    📘 SOP
                </button>
                <button onClick={handleReset} className="px-3 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 font-medium text-sm">
                    Reset
                </button>
            </div>
            
             <div className="flex gap-2">
                <button 
                    onClick={() => {
                        const clientId = prompt("Masukkan Google Client ID Project Anda (Hanya sekali):");
                        if(clientId) {
                            (window as any).tempClientId = clientId;
                            handleConnectDrive();
                        }
                    }}
                    className="px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 font-medium text-sm flex items-center gap-2 shadow-sm"
                >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12.01 1.993C6.486 2.007 2.007 6.486 1.993 12.01c.007 2.27.76 4.385 2.04 6.098l4.02-6.983L5.02 5.968a9.96 9.96 0 0 1 6.99-3.975zM12 22.007c5.524-.014 10.003-4.493 10.017-10.017a9.96 9.96 0 0 1-2.04-6.098l-4.02 6.983 3.033 5.157a9.96 9.96 0 0 1-6.99 3.975zM12.007 12l-3.033-5.157-3.957 6.852a8.03 8.03 0 0 0 6.99 3.975 8.03 8.03 0 0 0 6.99-3.975l-3.957-6.852z"/></svg>
                    Simpan PDF ke Drive
                </button>
            </div>
        </div>
        
        {/* Tab & Period Controls */}
        <div className="max-w-7xl mx-auto mt-4 flex justify-between items-center bg-gray-50 p-2 rounded border">
             <div className="flex gap-2">
                <button onClick={() => setActiveTab('HK')} className={`px-4 py-2 rounded font-medium transition ${activeTab === 'HK' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-600'}`}>Housekeeping</button>
                <button onClick={() => setActiveTab('CME')} className={`px-4 py-2 rounded font-medium transition ${activeTab === 'CME' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-600'}`}>CME</button>
            </div>
             <div className="flex gap-2 items-center">
                <span className="text-sm font-semibold text-gray-600">PERIODE:</span>
                <input 
                  type="text" 
                  value={period.bulan} 
                  onChange={e => setPeriod({...period, bulan: e.target.value.toUpperCase()})}
                  className="w-20 bg-transparent border-b-2 border-gray-300 focus:border-blue-500 outline-none text-center font-bold"
                />
                <input 
                  type="number" 
                  value={period.tahun} 
                  onChange={e => setPeriod({...period, tahun: e.target.value})}
                  className="w-16 bg-transparent border-b-2 border-gray-300 focus:border-blue-500 outline-none text-center font-bold"
                />
            </div>
        </div>

        {/* Progress Bar */}
        <div className="max-w-7xl mx-auto mt-2 w-full bg-gray-200 rounded-full h-2 relative overflow-hidden">
            <div 
                className="bg-blue-500 h-2 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${getProgress()}%` }}
            />
        </div>
      </div>

      {/* Main Content Area (To be converted to PDF) */}
      <main ref={contentRef} className="max-w-7xl mx-auto px-4 mt-6 bg-white min-h-screen">
        
        {/* PDF Header */}
        <div className="text-center py-6 border-b mb-6">
            <h1 className="text-2xl font-bold uppercase">EVIDENT PENGELOLAAN {activeTab === 'HK' ? 'HOUSEKEEPING' : 'CME'}</h1>
            <p className="text-lg mt-2 uppercase">PERIODE {period.bulan} {period.tahun} - GEDUNG GMP SORONG</p>
        </div>

        <div className="space-y-8">
            {activeJobs.map((job) => (
                <section key={job.no} className="job-section break-inside-avoid">
                    <h2 className="text-lg font-bold text-slate-700 border-b-2 border-blue-500 pb-1 mb-4">
                        {job.no}. {job.pekerjaan}
                    </h2>
                    
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        {job.sub_pekerjaan.map((sub, idx) => {
                            const subJobImages = images.filter(img => img.jobNo === job.no && img.subJobIndex === idx);
                            
                            return (
                                <div key={idx} className="card bg-white p-3 rounded shadow-sm border border-gray-200 flex flex-col h-full break-inside-avoid">
                                    <div className="mb-2">
                                        <h3 className="font-semibold text-slate-800 text-xs leading-tight mb-1">{sub.nama}</h3>
                                        <p className="text-[10px] text-gray-500">Target: {sub.jumlah_foto}</p>
                                    </div>
                                    
                                    <div className="grid grid-cols-2 gap-2 mb-2 flex-grow content-start">
                                        {subJobImages.map((img) => (
                                            <div key={img.id} className="relative group aspect-[4/3] bg-gray-100 rounded overflow-hidden border">
                                                <img src={img.data} alt="Evident" className="w-full h-full object-cover" />
                                                <button 
                                                    onClick={() => deleteImage(img.id, img.hash)}
                                                    className="absolute top-1 right-1 bg-red-500 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition no-print"
                                                    title="Hapus"
                                                >
                                                    <TrashIcon />
                                                </button>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="mt-auto no-print">
                                        <label className="block w-full text-center py-1 px-2 bg-blue-50 text-blue-600 rounded border border-blue-200 hover:bg-blue-100 cursor-pointer transition font-bold text-xs">
                                            + Upload
                                            <input 
                                                type="file" 
                                                multiple 
                                                accept="image/*" 
                                                className="hidden" 
                                                onChange={(e) => handleFileUpload(e, job.no, idx, sub.nama)}
                                            />
                                        </label>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>

        <footer className="mt-12 text-center text-gray-400 text-xs pb-8 no-print">
            Evident Pro Manager
        </footer>
      </main>

      {/* Loading Overlay */}
      {loading && (
            <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50">
                <div className="bg-white p-8 rounded-lg shadow-xl text-center max-w-sm">
                    <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent mx-auto mb-4"></div>
                    <p className="text-lg font-semibold text-gray-800">{loadingMsg}</p>
                    <p className="text-sm text-gray-500 mt-2">Jangan tutup halaman ini.</p>
                </div>
            </div>
        )}
    </div>
  );
};

export default App;