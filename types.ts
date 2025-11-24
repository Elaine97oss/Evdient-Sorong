export interface SubJob {
  nama: string;
  jumlah_foto: string;
}

export interface Job {
  no: number;
  pekerjaan: string;
  sub_pekerjaan: SubJob[];
}

export interface ImageRecord {
  id: string; // unique ID
  jobNo: number;
  subJobIndex: number;
  data: string; // base64
  hash: string;
  timestamp: number;
}

export interface SessionData {
  version: string;
  appType: 'HK' | 'CME';
  period: {
    bulan: string;
    tahun: string;
  };
  images: ImageRecord[];
}

export interface DriveConfig {
  clientId: string;
  apiKey: string;
}
