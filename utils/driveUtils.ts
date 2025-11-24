// This utility requires the Google Identity Services script loaded in index.html

declare global {
  interface Window {
    google: any;
    gapi: any;
  }
}

export const initGoogleDrive = (clientId: string, apiKey: string) => {
  return new Promise<void>((resolve, reject) => {
    if (!window.gapi) {
      reject("Google API not loaded");
      return;
    }

    window.gapi.load('client', async () => {
      try {
        await window.gapi.client.init({
          apiKey: apiKey,
          discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'],
        });
        resolve();
      } catch (err) {
        reject(err);
      }
    });
  });
};

export const uploadFileToDrive = async (accessToken: string, fileContent: string | Blob, fileName: string, mimeType = 'application/json') => {
  const metadata = {
    name: fileName,
    mimeType: mimeType,
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  
  // Jika fileContent sudah Blob (PDF), gunakan langsung. Jika string (JSON), bungkus jadi Blob.
  const contentBlob = fileContent instanceof Blob 
    ? fileContent 
    : new Blob([fileContent], { type: mimeType });

  form.append('file', contentBlob);

  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  if (!response.ok) {
    throw new Error(`Upload failed: ${response.statusText}`);
  }

  return await response.json();
};