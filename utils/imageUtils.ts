export function compressImage(file: File, maxWidth = 640, maxHeight = 480, quality = 0.5): Promise<Blob> {
    return new Promise((resolve, reject) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const img = new Image();

        img.onload = () => {
            let { width, height } = img;

            if (width > maxWidth) {
                height = (height * maxWidth) / width;
                width = maxWidth;
            }

            if (height > maxHeight) {
                width = (width * maxHeight) / height;
                height = maxHeight;
            }

            canvas.width = width;
            canvas.height = height;

            if (ctx) {
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('Canvas to Blob failed'));
                }, file.type, quality);
            } else {
                reject(new Error('Canvas context not available'));
            }
        };

        img.onerror = (err) => reject(err);
        img.src = URL.createObjectURL(file);
    });
}

export function generateImageHash(file: File): Promise<string> {
    return new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const img = new Image();

        img.onload = () => {
            canvas.width = 16;
            canvas.height = 16;
            if (!ctx) return resolve('');
            
            ctx.drawImage(img, 0, 0, 16, 16);
            const imageData = ctx.getImageData(0, 0, 16, 16);
            const pixels = imageData.data;
            let hash = '';

            for (let i = 0; i < pixels.length; i += 4) {
                const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
                hash += gray.toString(36);
            }

            hash += '_' + file.size.toString(36);
            resolve(hash);
        };
        img.src = URL.createObjectURL(file);
    });
}

export function calculateHashSimilarity(hash1: string, hash2: string): number {
    if (hash1 === hash2) return 100;

    const [pixels1, size1] = hash1.split('_');
    const [pixels2, size2] = hash2.split('_');

    const s1 = parseInt(size1 || '0', 36);
    const s2 = parseInt(size2 || '0', 36);

    // If size difference is huge, unlikely to be duplicate
    const sizeRatio = Math.min(s1, s2) / Math.max(s1, s2);
    if (sizeRatio < 0.8) return 0;

    let matches = 0;
    const minLength = Math.min(pixels1.length, pixels2.length);

    for (let i = 0; i < minLength; i++) {
        if (pixels1[i] === pixels2[i]) matches++;
    }

    return (matches / minLength) * 100;
}

export function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}