import React, { useState, useEffect, useRef } from 'react';
import { JOB_DATA_HK, JOB_DATA_CME } from './constants';
import { Job, ImageRecord, SessionData } from './types';
import { compressImage, generateImageHash, calculateHashSimilarity, blobToBase64 } from './utils/imageUtils';
import { initGoogleDrive, uploadFileToDrive } from './utils/driveUtils';
import { SOPModal } from './components/SOPModal';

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
  const [sopOpen, setSopOpen] = useState(false);
  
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
        parsed.images.forEach(img => {
          // Find location name based on job data (simplified for restoration)
          const jobs = parsed.appType === 'HK' ? JOB_DATA_HK : JOB_DATA_CME;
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
    
    // Remove hash from map (simplified: assume strict 1:1, in reality multiple identical images might exist but rare)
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
      client_id: 'YOUR_GOOGLE_CLIENT_ID_PLACEHOLDER', // In real app, make this configurable
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response: any) => {
        if (response.access_token) {
          setDriveToken(response.access_token);
          handleUploadToDrive(response.access_token);
        }
      },
    });
    client.requestAccessToken();
  };

  const handleUploadToDrive = async (token: string) => {
    setLoading(true);
    try {
      const session: SessionData = {
        version: '2.0',
        appType: activeTab,
        period,
        images
      };
      const content = JSON.stringify(session);
      const fileName = `EVIDENT_${activeTab}_${period.bulan}_${period.tahun}_${Date.now()}.json`;
      
      await uploadFileToDrive(token, content, fileName);
      alert("Berhasil upload ke Google Drive!");
    } catch (error) {
      console.error(error);
      alert("Gagal upload ke Drive. Pastikan koneksi internet stabil.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen pb-12">
      <SOPModal isOpen={sopOpen} onClose={() => setSopOpen(false)} />

      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10 no-print shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
               <h1 className="text-xl font-bold text-slate-800">EVIDENT PRO MANAGER</h1>
               <p className="text-xs text-slate-500">Auto-Save Enabled</p>
            </div>
            
            <div className="flex gap-2">
                <button onClick={() => setActiveTab('HK')} className={`px-4 py-2 rounded font-medium transition ${activeTab === 'HK' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>Housekeeping</button>
                <button onClick={() => setActiveTab('CME')} className={`px-4 py-2 rounded font-medium transition ${activeTab === 'CME' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>CME</button>
            </div>

            <div className="flex gap-2 items-center bg-gray-50 p-2 rounded border">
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
      </header>

      {/* Print Header */}
      <div className="print-only text-center py-6 border-b mb-6">
        <h1 className="text-2xl font-bold">EVIDENT PENGELOLAAN {activeTab === 'HK' ? 'HOUSEKEEPING' : 'CME'}</h1>
        <p className="text-lg mt-2 uppercase">PERIODE {period.bulan} {period.tahun} - GEDUNG GMP SORONG</p>
      </div>

      <main className="max-w-7xl mx-auto px-4 mt-6">
        
        {/* Controls Toolbar */}
        <div className="no-print bg-white p-4 rounded-lg shadow-sm border border-gray-200 mb-6 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-4">
                <div className="flex gap-2">
                    <button onClick={() => setSopOpen(true)} className="px-3 py-2 bg-indigo-100 text-indigo-700 rounded hover:bg-indigo-200 font-medium text-sm flex items-center gap-2">
                        <span>📘</span> SOP / Panduan
                    </button>
                    <button onClick={handleDownloadJSON} className="px-3 py-2 bg-green-100 text-green-700 rounded hover:bg-green-200 font-medium text-sm flex items-center gap-2">
                        <span>💾</span> Download JSON
                    </button>
                    <label className="px-3 py-2 bg-yellow-100 text-yellow-700 rounded hover:bg-yellow-200 font-medium text-sm flex items-center gap-2 cursor-pointer">
                        <span>📂</span> Load Session
                        <input type="file" className="hidden" accept=".json" onChange={handleLoadJSON} />
                    </label>
                    <button onClick={handleReset} className="px-3 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200 font-medium text-sm">
                        Reset / Hapus Semua
                    </button>
                </div>

                <div className="flex gap-2">
                    <button 
                        onClick={() => {
                            const clientId = prompt("Masukkan Google Client ID Anda (Opsional untuk fitur Drive):");
                            if(clientId) {
                                // In a real app, save this to context/storage
                                alert("Client ID diset sementara. Silakan coba fitur drive.");
                                // Hacky logic just for demo flow
                                (window as any).tempClientId = clientId;
                                handleConnectDrive();
                            } else {
                                alert("Fitur ini membutuhkan Google Cloud Project Client ID. Silakan gunakan 'Download JSON' dan upload manual ke Drive jika tidak memiliki ID.");
                            }
                        }}
                        className="px-3 py-2 bg-blue-50 text-blue-600 border border-blue-200 rounded hover:bg-blue-100 font-medium text-sm flex items-center gap-2"
                    >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12.01 1.993C6.486 2.007 2.007 6.486 1.993 12.01c.007 2.27.76 4.385 2.04 6.098l4.02-6.983L5.02 5.968a9.96 9.96 0 0 1 6.99-3.975zM12 22.007c5.524-.014 10.003-4.493 10.017-10.017a9.96 9.96 0 0 1-2.04-6.098l-4.02 6.983 3.033 5.157a9.96 9.96 0 0 1-6.99 3.975zM12.007 12l-3.033-5.157-3.957 6.852a8.03 8.03 0 0 0 6.99 3.975 8.03 8.03 0 0 0 6.99-3.975l-3.957-6.852z"/></svg>
                        Connect Drive
                    </button>
                    <button onClick={() => window.print()} className="px-4 py-2 bg-gray-800 text-white rounded hover:bg-gray-700 font-medium text-sm flex items-center gap-2">
                        🖨️ Print
                    </button>
                </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-gray-200 rounded-full h-4 relative overflow-hidden">
                <div 
                    className="bg-blue-500 h-4 rounded-full transition-all duration-500 ease-out flex items-center justify-center text-[10px] text-white font-bold"
                    style={{ width: `${getProgress()}%` }}
                >
                    {getProgress() > 5 && `${getProgress()}%`}
                </div>
            </div>
        </div>

        {/* Content */}
        <div className="space-y-12">
            {activeJobs.map((job) => (
                <section key={job.no} className="job-section">
                    <h2 className="text-xl font-bold text-slate-700 border-b-2 border-blue-500 pb-2 mb-6">
                        {job.no}. {job.pekerjaan}
                    </h2>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {job.sub_pekerjaan.map((sub, idx) => {
                            const subJobImages = images.filter(img => img.jobNo === job.no && img.subJobIndex === idx);
                            
                            return (
                                <div key={idx} className="card bg-white p-4 rounded-lg shadow-md border border-gray-100 flex flex-col h-full">
                                    <div className="mb-4">
                                        <h3 className="font-semibold text-slate-800 text-sm leading-tight mb-1">{sub.nama}</h3>
                                        <p className="text-xs text-gray-500">Target Foto: {sub.jumlah_foto}</p>
                                    </div>
                                    
                                    <div className="grid grid-cols-2 gap-2 mb-4 flex-grow content-start">
                                        {subJobImages.map((img) => (
                                            <div key={img.id} className="relative group aspect-[4/3] bg-gray-100 rounded overflow-hidden border">
                                                <img src={img.data} alt="Evidence" className="w-full h-full object-cover" />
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
                                        <label className="block w-full text-center py-2 px-4 bg-blue-50 text-blue-600 rounded border border-blue-200 hover:bg-blue-100 cursor-pointer transition font-medium text-sm">
                                            Upload Foto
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

        {loading && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                <div className="bg-white p-6 rounded shadow-lg text-center">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mx-auto mb-4"></div>
                    <p>Memproses data...</p>
                </div>
            </div>
        )}

      </main>

      <footer className="mt-12 text-center text-gray-400 text-sm pb-8 no-print">
         Evident Pro Manager &copy; 2025
      </footer>
    </div>
  );
};

export default App;