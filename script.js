// --- Elemen DOM ---
const imageInput = document.getElementById('imageInput');
const processAreaBtn = document.getElementById('processAreaBtn');
const multiColumnBtn = document.getElementById('multiColumnBtn');
const downloadBtn = document.getElementById('downloadBtn');
const undoBtn = document.getElementById('undoBtn');
const clearBtn = document.getElementById('clearBtn');
const canvasContainer = document.getElementById('canvas-container');
const displayCanvas = document.getElementById('displayCanvas');
const overlayContainer = document.getElementById('overlay-container');
const ctx = displayCanvas.getContext('2d');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomResetBtn = document.getElementById('zoomResetBtn');
const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
// --- MODIFICATION: Get the new timer element ---
const loaderTimerEl = document.getElementById('loader-timer');
const opacitySlider = document.getElementById('opacitySlider');
const opacityValue = document.getElementById('opacityValue');
const langSelect = document.getElementById('langSelect');
const psmSelect = document.getElementById('psmSelect');
const ocrPanel = document.getElementById('ocr-panel');
const ocrTextarea = document.getElementById('ocr-textarea');
const confirmOcrBtn = document.getElementById('confirmOcrBtn');
const translationPanel = document.getElementById('translation-panel');
const translationTextarea = document.getElementById('translation-textarea');
const confirmTranslationBtn = document.getElementById('confirmTranslationBtn');

// --- Variabel Global ---
let originalImage = new Image();
let selectionRects = [];
let currentSelection = null;
let isSelecting = false;
let isPanning = false;
let zoomLevel = 1.0;
let panStart = { x: 0, y: 0 };
let transform = { x: 0, y: 0 };
let activeOcrRect = null;
let activeTranslationOverlay = null;

// --- MODIFICATION: Variables for the loader timer ---
let loaderTimer = null;
let loaderSeconds = 0;

// --- State untuk Mode Multi-Kolom & History ---
let isMultiColumnMode = false;
let multiColumnSelections = [];
let processedMultiColumnAreas = []; 

// --- Event Listeners & Fungsi Inti ---

imageInput.addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        originalImage.onload = () => {
            clearState();
            const containerWidth = canvasContainer.clientWidth;
            zoomLevel = containerWidth / originalImage.width;
            displayCanvas.width = originalImage.width;
            displayCanvas.height = originalImage.height;
            applyTransform();
            redrawCanvas();
            processAreaBtn.disabled = false;
            multiColumnBtn.disabled = false;
            downloadBtn.disabled = true;
        };
        originalImage.src = e.target.result;
    };
    reader.readAsDataURL(file);
});

// --- BARIS BARU: FUNGSI SLIDER OPACITY ---
opacitySlider.addEventListener('input', () => {
    const percentage = Math.round(opacitySlider.value * 100);
    opacityValue.textContent = `${percentage}%`;
});


// --- FUNGSI ZOOM ---
zoomInBtn.addEventListener('click', () => {
    if (!originalImage.src) return;
    updateZoom(0.1);
});

zoomOutBtn.addEventListener('click', () => {
    if (!originalImage.src) return;
    updateZoom(-0.1);
});

zoomResetBtn.addEventListener('click', () => {
    if (!originalImage.src) return;
    
    const containerWidth = canvasContainer.clientWidth;
    zoomLevel = containerWidth / originalImage.width;
    transform = { x: 0, y: 0 };
    
    applyTransform();
    redrawCanvas();
});

displayCanvas.addEventListener('mousedown', (e) => {
    if (e.button === 2) return;
    if (e.altKey) {
        isPanning = true;
        panStart = { x: e.clientX, y: e.clientY };
        displayCanvas.style.cursor = 'grabbing';
    } else {
        isSelecting = true;
        const coords = getCanvasCoordinates(e);
        currentSelection = { startX: coords.x, startY: coords.y, endX: coords.x, endY: coords.y };
        ocrPanel.style.display = 'none';
        translationPanel.style.display = 'none';
    }
});

displayCanvas.addEventListener('mousemove', (e) => {
    if (isPanning) {
        const dx = e.clientX - panStart.x;
        const dy = e.clientY - panStart.y;
        transform.x += dx;
        transform.y += dy;
        panStart = { x: e.clientX, y: e.clientY };
        applyTransform();
    } else if (isSelecting) {
        const coords = getCanvasCoordinates(e);
        currentSelection.endX = coords.x;
        currentSelection.endY = coords.y;
        redrawCanvas();
    }
});

displayCanvas.addEventListener('mouseup', (e) => {
    isPanning = false;
    displayCanvas.style.cursor = 'crosshair';
    if (!isSelecting) return;

    isSelecting = false;
    const width = Math.abs(currentSelection.endX - currentSelection.startX);
    const height = Math.abs(currentSelection.endY - currentSelection.startY);

    if (width > 5 && height > 5) {
        if (isMultiColumnMode) {
            multiColumnSelections.push(currentSelection);
        } else {
            selectionRects = [currentSelection];
        }
    }
    currentSelection = null;
    redrawCanvas();
});


// --- Alur Proses ---

processAreaBtn.addEventListener('click', async () => {
    if (selectionRects.length === 0) {
        alert("Mode Normal: Silakan pilih satu area pada gambar terlebih dahulu.");
        return;
    }
    activeOcrRect = selectionRects[0];
    showLoader(true, "Mengenali teks...");
    const ocrText = await runOCR(activeOcrRect);
    showLoader(false);
    if (ocrText !== null) {
        ocrTextarea.value = ocrText;
        ocrPanel.style.display = 'flex';
    }
});

multiColumnBtn.addEventListener('click', () => {
    isMultiColumnMode = true;
    multiColumnSelections = [];
    selectionRects = [];
    redrawCanvas();

    alert("--- Mode Multi-Kolom Aktif ---\n1. Seleksi kolom dari PALING KANAN ke KIRI.\n2. Setelah selesai, tekan tombol 'Esc' pada keyboard Anda untuk memproses.");

    const handleKeyDown = async (e) => {
        if (e.key === 'Escape') {
            document.removeEventListener('keydown', handleKeyDown);
            if (multiColumnSelections.length === 0) {
                alert("Mode Multi-Kolom dibatalkan. Tidak ada area yang dipilih.");
                isMultiColumnMode = false;
                redrawCanvas();
                return;
            }

            let combinedText = "";
            showLoader(true, `Memproses ${multiColumnSelections.length} kolom...`);

            for (let i = 0; i < multiColumnSelections.length; i++) {
                loaderText.textContent = `Memproses kolom ${i + 1} dari ${multiColumnSelections.length}...`;
                const rect = multiColumnSelections[i];
                const ocrResult = await runOCR(rect);
                if (ocrResult !== null) {
                    combinedText += ocrResult;
                }
            }

            showLoader(false);
            isMultiColumnMode = false;
            ocrTextarea.value = combinedText;
            ocrPanel.style.display = 'flex';
            
            processedMultiColumnAreas.push([...multiColumnSelections]);
            
            activeOcrRect = multiColumnSelections[0]; 
            selectionRects = [];
            redrawCanvas();
        }
    };
    document.addEventListener('keydown', handleKeyDown);
});

async function runOCR(rect) {
    try {
        const x = Math.min(rect.startX, rect.endX);
        const y = Math.min(rect.startY, rect.endY);
        const width = Math.abs(rect.endX - rect.startX);
        const height = Math.abs(rect.endY - rect.startY);

        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = width;
        tempCanvas.height = height;
        tempCanvas.getContext('2d').drawImage(originalImage, x, y, width, height, 0, 0, width, height);

        const result = await Tesseract.recognize(tempCanvas, langSelect.value, { psm: psmSelect.value });
        const ocrText = result.data.text;
        
        if (langSelect.value === 'jpn') {
            return ocrText.replace(/\s/g, '');
        }
        return ocrText;

    } catch (error) {
        console.error('Kesalahan OCR:', error);
        alert(`Terjadi kesalahan saat OCR: ${error.message}`);
        return null;
    }
}

confirmOcrBtn.addEventListener('click', async () => {
    if (!activeOcrRect) return;
    const textToTranslate = ocrTextarea.value;
    if (!textToTranslate.trim()) {
        alert("Tidak ada teks untuk diterjemahkan.");
        return;
    }

    try {
        showLoader(true, 'Menerjemahkan teks...');
        const translatedText = await translateText(textToTranslate, langSelect.value);
        
        if (multiColumnSelections.length > 0) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            multiColumnSelections.forEach(r => {
                minX = Math.min(minX, r.startX, r.endX);
                minY = Math.min(minY, r.startY, r.endY);
                maxX = Math.max(maxX, r.startX, r.endX);
                maxY = Math.max(maxY, r.startY, r.endY);
            });
            const combinedRect = { startX: minX, startY: minY, endX: maxX, endY: maxY };
            createTranslationOverlay(translatedText, combinedRect);
            multiColumnSelections = [];
        } else {
             createTranslationOverlay(translatedText, activeOcrRect);
        }

        ocrPanel.style.display = 'none';
        ocrTextarea.value = '';
        activeOcrRect = null;
        selectionRects = []; 
        
        redrawCanvas();
        downloadBtn.disabled = false;

    } catch (error) {
        console.error('Kesalahan Terjemahan:', error);
        alert(`Terjadi kesalahan saat menerjemahkan: ${error.message}`);
    } finally {
        showLoader(false);
    }
});


// --- Fungsi Pembantu & Lainnya ---

function redrawCanvas() {
    ctx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
    if (originalImage.src) ctx.drawImage(originalImage, 0, 0);
    
    ctx.strokeStyle = 'red';
    ctx.lineWidth = 2 / zoomLevel;
    
    selectionRects.forEach(rect => {
        ctx.strokeRect(rect.startX, rect.startY, rect.endX - rect.startX, rect.endY - rect.startY);
    });

    processedMultiColumnAreas.forEach(area => {
        area.forEach((rect, index) => {
            const x = Math.min(rect.startX, rect.endX);
            const y = Math.min(rect.startY, rect.endY);
            const w = rect.endX - rect.startX;
            const h = rect.endY - rect.startY;
            ctx.strokeStyle = '#4A90E2';
            ctx.strokeRect(x, y, w, h);
            ctx.font = `bold ${18 / zoomLevel}px Arial`;
            ctx.fillStyle = '#4A90E2';
            ctx.fillText(index + 1, x, y - (5 / zoomLevel));
        });
    });

    if (isMultiColumnMode) {
        multiColumnSelections.forEach((rect, index) => {
            const x = Math.min(rect.startX, rect.endX);
            const y = Math.min(rect.startY, rect.endY);
            const w = rect.endX - rect.startX;
            const h = rect.endY - rect.startY;
            ctx.strokeStyle = 'blue';
            ctx.strokeRect(x, y, w, h);
            ctx.font = `bold ${18 / zoomLevel}px Arial`;
            ctx.fillStyle = 'blue';
            ctx.fillText(index + 1, x, y - (5 / zoomLevel));
        });
    }

    if (currentSelection) {
        ctx.strokeRect(currentSelection.startX, currentSelection.startY, currentSelection.endX - currentSelection.startX, currentSelection.endY - currentSelection.startY);
    }
}

function clearState() {
    overlayContainer.innerHTML = '';
    selectionRects = [];
    multiColumnSelections = [];
    processedMultiColumnAreas = [];
    currentSelection = null;
    activeOcrRect = null;
    activeTranslationOverlay = null;
    isMultiColumnMode = false;
    ocrPanel.style.display = 'none';
    translationPanel.style.display = 'none';
    transform = { x: 0, y: 0 };
}


function getCanvasCoordinates(e) {
    const rect = displayCanvas.getBoundingClientRect();
    const scaleX = displayCanvas.width / rect.width;
    const scaleY = displayCanvas.height / rect.height;
    const canvasX = (e.clientX - rect.left) * scaleX;
    const canvasY = (e.clientY - rect.top) * scaleY;
    return { x: canvasX, y: canvasY };
}

function updateZoom(amount) {
    const newZoomLevel = zoomLevel + amount;
    if (newZoomLevel < 0.1 || newZoomLevel > 5) return;
    zoomLevel = newZoomLevel;
    applyTransform();
    redrawCanvas();
}

function applyTransform() {
    const transformString = `scale(${zoomLevel}) translate(${transform.x}px, ${transform.y}px)`;
    const container = canvasContainer;

    // Apply translation to container for panning effect
    container.style.transform = `translate(${transform.x}px, ${transform.y}px)`;
    
    // Apply scale to the canvas and its overlay
    const scaleTransform = `scale(${zoomLevel})`;
    displayCanvas.style.transform = scaleTransform;
    overlayContainer.style.transform = scaleTransform;
}

function createTranslationOverlay(text, selectionRect) {
    const overlay = document.createElement('div');
    overlay.className = 'translation-overlay';
    const finalX = Math.min(selectionRect.startX, selectionRect.endX);
    const finalY = Math.min(selectionRect.startY, selectionRect.endY);
    const boxWidth = Math.abs(selectionRect.endX - selectionRect.startX);
    const boxHeight = Math.abs(selectionRect.endY - selectionRect.startY);
    
    overlay.style.left = `${finalX}px`;
    overlay.style.top = `${finalY}px`;
    overlay.style.width = `${boxWidth}px`;
    overlay.style.height = `${boxHeight}px`;
    
    const opacity = opacitySlider.value;
    const bgColorRgb = getBackgroundColor(finalX, finalY, boxWidth, boxHeight);
    overlay.style.backgroundColor = `rgba(${bgColorRgb.r}, ${bgColorRgb.g}, ${bgColorRgb.b}, ${opacity})`;
    
    const brightness = Math.round(((bgColorRgb.r * 299) + (bgColorRgb.g * 587) + (bgColorRgb.b * 114)) / 1000);
    overlay.style.color = (brightness > 125) ? 'black' : 'white';
    
    overlay.style.fontSize = '12px';
    overlay.textContent = text;
    
    overlay.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        activeTranslationOverlay = overlay;
        translationTextarea.value = overlay.textContent;
        translationPanel.style.display = 'flex';
        ocrPanel.style.display = 'none';
    });
    
    overlayContainer.appendChild(overlay);
}

function getBackgroundColor(x, y, width, height) {
    const margin = 5;
    const samplePoints = [
        { x: x - margin, y: y - margin }, { x: x + width + margin, y: y - margin },
        { x: x - margin, y: y + height + margin }, { x: x + width + margin, y: y + height + margin },
    ];
    let r = 0, g = 0, b = 0, count = 0;
    const tempCtx = document.createElement('canvas').getContext('2d');
    tempCtx.canvas.width = originalImage.width;
    tempCtx.canvas.height = originalImage.height;
    tempCtx.drawImage(originalImage, 0, 0);
    samplePoints.forEach(point => {
        const sx = Math.max(0, Math.min(point.x, originalImage.width - 1));
        const sy = Math.max(0, Math.min(point.y, originalImage.height - 1));
        const pixelData = tempCtx.getImageData(sx, sy, 1, 1).data;
        r += pixelData[0]; g += pixelData[1]; b += pixelData[2]; count++;
    });
    return { r: Math.round(r/count), g: Math.round(g/count), b: Math.round(b/count) };
}

async function translateText(text, sourceLang) {
    if (!text.trim()) return "";
    const appsScriptURL = "https://script.google.com/macros/s/AKfycbwagU5YiZcig16A2PcZdpSYUZoLAP4s8MAvN_SIbWZ0xLLTJQA-lPPWHi4AUnih2wuncA/exec";
    const url = `${appsScriptURL}?text=${encodeURIComponent(text)}&source=${sourceLang}&target=id`;
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Status server: ${response.status}`);
        const result = await response.json();
        return result.translatedText || "Gagal menerjemahkan";
    } catch (error) {
        console.error("Kesalahan saat menerjemahkan:", error);
        return "Terjemahan Gagal";
    }
}

// --- MODIFICATION: Updated function to handle timer ---
function showLoader(show, text = 'Memproses...') {
    loaderText.textContent = text;
    loader.style.display = show ? 'flex' : 'none';

    if (show) {
        loaderSeconds = 0;
        loaderTimerEl.textContent = '0s';
        loaderTimer = setInterval(() => {
            loaderSeconds++;
            loaderTimerEl.textContent = `${loaderSeconds}s`;
        }, 1000);
    } else {
        if (loaderTimer) {
            clearInterval(loaderTimer);
            loaderTimer = null;
        }
    }
}

undoBtn.addEventListener('click', () => {
    const overlays = overlayContainer.querySelectorAll('.translation-overlay');
    if (overlays.length > 0) {
        overlays[overlays.length - 1].remove();
        if (processedMultiColumnAreas.length > 0) {
            processedMultiColumnAreas.pop();
        }
        redrawCanvas();
    }
});

downloadBtn.addEventListener('click', () => {
    if (!originalImage.src) return;
    alert("Harap tunggu, gambar sedang disiapkan untuk diunduh...");
    
    const currentSelections = [...selectionRects];
    const currentMultiSelections = [...processedMultiColumnAreas];
    selectionRects = [];
    processedMultiColumnAreas = [];
    redrawCanvas();

    const cloneContainer = document.createElement('div');
    cloneContainer.style.position = 'absolute';
    cloneContainer.style.left = '-9999px';
    cloneContainer.style.width = `${originalImage.width}px`;
    cloneContainer.style.height = `${originalImage.height}px`;
    cloneContainer.style.background = 'none';
    const cloneCanvas = document.createElement('canvas');
    cloneCanvas.width = originalImage.width;
    cloneCanvas.height = originalImage.height;
    cloneCanvas.getContext('2d').drawImage(originalImage, 0, 0);
    cloneContainer.appendChild(cloneCanvas);
    const overlays = overlayContainer.querySelectorAll('.translation-overlay');
    overlays.forEach(overlay => {
        const clonedOverlay = overlay.cloneNode(true);
        clonedOverlay.style.transform = 'none';
        cloneContainer.appendChild(clonedOverlay);
    });
    document.body.appendChild(cloneContainer);
    setTimeout(() => {
        html2canvas(cloneContainer, {
            scale: 1,
            backgroundColor: null,
            width: originalImage.width,
            height: originalImage.height
        }).then(canvas => {
            const link = document.createElement('a');
            link.download = `hasil-terjemahan-${Date.now()}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
        }).catch(err => {
            console.error("Gagal membuat gambar:", err);
            alert("Maaf, terjadi kesalahan saat membuat gambar untuk diunduh.");
        }).finally(() => {
            document.body.removeChild(cloneContainer);
            selectionRects = currentSelections;
            processedMultiColumnAreas = currentMultiSelections;
            redrawCanvas();
        });
    }, 100);
});

confirmTranslationBtn.addEventListener('click', () => {
    if (!activeTranslationOverlay) return;
    activeTranslationOverlay.textContent = translationTextarea.value;
    translationPanel.style.display = 'none';
    translationTextarea.value = '';
    activeTranslationOverlay = null;
});