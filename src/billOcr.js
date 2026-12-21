// Reads a bill picture (or PDF) into text, entirely in the browser — the bill never leaves the
// device. Uses tesseract.js (and pdf.js for PDFs), loaded from a CDN only when a bill is read,
// so the site itself carries no extra weight and needs no new npm package.
const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const PDFJS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
const PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

const loading = new Map();
function loadScript(url) {
  if (!loading.has(url)) {
    loading.set(
      url,
      new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = url;
        el.async = true;
        el.onload = () => resolve();
        el.onerror = () => {
          loading.delete(url);
          reject(new Error("Could not load the reader. Check the internet connection."));
        };
        document.head.appendChild(el);
      })
    );
  }
  return loading.get(url);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This picture could not be opened."));
    img.src = url;
  });
}

// Grey, larger and a little more contrast reads much better than a raw phone photo.
function prepare(source, w, h) {
  const scale = w < 1800 ? Math.min(2.5, 1800 / w) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(0, Math.min(255, (g - 128) * 1.35 + 128));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

async function pdfPages(url) {
  await loadScript(PDFJS_URL);
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const pdf = await lib.getDocument(url).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 5); n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 2.2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    pages.push(canvas);
  }
  return pages;
}

// file: a File from the picker. onProgress(0..1). → { text } — throws if nothing could be read.
export async function readBill(file, onProgress = () => {}) {
  const url = URL.createObjectURL(file);
  try {
    let canvases;
    if (file.type === "application/pdf") {
      canvases = await pdfPages(url);
    } else {
      const img = await loadImage(url);
      canvases = [prepare(img, img.naturalWidth, img.naturalHeight)];
    }
    if (!window.Tesseract) await loadScript(TESSERACT_URL);
    let page = 0;
    const worker = await window.Tesseract.createWorker("eng", 1, {
      logger: (m) => {
        if (m && m.status === "recognizing text") onProgress((page + (m.progress || 0)) / canvases.length);
      },
    });
    try {
      await worker.setParameters({ preserve_interword_spaces: "1", tessedit_pageseg_mode: "6" });
      let text = "";
      for (; page < canvases.length; page++) {
        const { data } = await worker.recognize(canvases[page]);
        text += (data && data.text ? data.text : "") + "\n";
      }
      onProgress(1);
      return { text };
    } finally {
      await worker.terminate();
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
