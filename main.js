// --- IMPORTS ---
import { slidesData } from './slides.js';

// --- STATE MANAGEMENT ---
let currentSlideIndex = 0;
let isPlaying = false; 
let isTtsEnabled = false;
let isEditModeEnabled = false;
let isAutoplaying = false;
let currentAudio = null;
let isTransitioning = false;
let autoplayLock = false; // Kunci untuk mencegah klik ganda autoplay

// --- ELEMEN DOM ---
const body = document.body;
const stage = document.getElementById('slide-stage');
const nextBtn = document.getElementById('next-slide-btn');
const prevBtn = document.getElementById('prev-slide-btn');
const slideCounter = document.getElementById('slide-counter');
const playNarrationBtn = document.getElementById('play-narration-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsPanel = document.getElementById('settings-panel');
const ttsToggle = document.getElementById('tts-toggle');
const editModeToggle = document.getElementById('edit-mode-toggle');
const editModeStatusText = document.getElementById('edit-mode-status-text');
const generateAudioBtn = document.getElementById('generate-audio-btn');
const progressBar = document.getElementById('progress-bar');
const themeButtons = document.querySelectorAll('.theme-btn');
const autoplayBtn = document.getElementById('autoplay-btn');
const autoplayIcon = document.getElementById('autoplay-icon');

// --- FUNGSI PEMBANTU AUDIO ---
function base64ToArrayBuffer(base64) { const binaryString = window.atob(base64); const len = binaryString.length; const bytes = new Uint8Array(len); for (let i = 0; i < len; i++) { bytes[i] = binaryString.charCodeAt(i); } return bytes.buffer; }
function pcmToWav(pcmData, sampleRate) { const numChannels = 1; const bitsPerSample = 16; const byteRate = sampleRate * numChannels * bitsPerSample / 8; const blockAlign = numChannels * bitsPerSample / 8; const dataSize = pcmData.length * 2; const buffer = new ArrayBuffer(44 + dataSize); const view = new DataView(buffer); function writeString(view, offset, string) { for (let i = 0; i < string.length; i++) { view.setUint8(offset + i, string.charCodeAt(i)); } } writeString(view, 0, 'RIFF'); view.setUint32(4, 36 + dataSize, true); writeString(view, 8, 'WAVE'); writeString(view, 12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numChannels, true); view.setUint32(24, sampleRate, true); view.setUint32(28, byteRate, true); view.setUint16(32, blockAlign, true); view.setUint16(34, bitsPerSample, true); writeString(view, 36, 'data'); view.setUint32(40, dataSize, true); let offset = 44; for (let i = 0; i < pcmData.length; i++, offset += 2) { view.setInt16(offset, pcmData[i], true); } return new Blob([view], { type: 'audio/wav' }); }

// --- FUNGSI INTI ---
async function getNarrationAudio(textToSpeak, getBase64 = false) {
    const apiKey = "AIzaSyCwV8Dpq8KJRCpHyMiijy1ERVHqIJ553Xs";
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;
    const payload = { model: "gemini-2.5-flash-preview-tts", contents: [{ parts: [{ text: `Say with a calm and professional tone: ${textToSpeak}` }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } } };
    try {
        const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (!response.ok) { throw new Error(`API call failed with status: ${response.status}`); }
        const result = await response.json();
        const part = result?.candidates?.[0]?.content?.parts?.[0];
        const audioData = part?.inlineData?.data;
        const mimeType = part?.inlineData?.mimeType;
        if (audioData && mimeType && mimeType.startsWith("audio/")) {
            if (getBase64) return audioData;
            const sampleRateMatch = mimeType.match(/rate=(\d+)/);
            const sampleRate = sampleRateMatch ? parseInt(sampleRateMatch[1], 10) : 24000;
            const pcmData = base64ToArrayBuffer(audioData);
            const pcm16 = new Int16Array(pcmData);
            const wavBlob = pcmToWav(pcm16, sampleRate);
            return URL.createObjectURL(wavBlob);
        }
        return null;
    } catch (error) { console.error("Error fetching TTS audio:", error); alert(`Gagal memuat narasi: ${error.message}. Cek console (F12) untuk detail.`); return null; }
}

function renderSlide(index) {
    if (isTransitioning) return;
    isTransitioning = true;
    const slide = slidesData[index];
    if (!slide) { isTransitioning = false; return; }
    const oldSlide = stage.querySelector('.slide-content');
    const createAndShowNewSlide = () => {
        const slideContainer = document.createElement('div');
        slideContainer.className = 'slide-content relative w-full h-full flex flex-col justify-center items-center gap-8 text-center px-4';
        let elementsHtml = '';
        const cardElements = slide.elements.filter(el => el.type === 'card');
        if (cardElements.length > 0) {
            const gridCols = cardElements.length > 1 ? `md:grid-cols-${cardElements.length}` : 'md:grid-cols-1';
            elementsHtml += `<div class="grid grid-cols-1 ${gridCols} gap-8 w-full max-w-4xl">`;
            cardElements.forEach((el, cardIndex) => {
                elementsHtml += `
                    <div id="${el.id}" class="relative p-8 rounded-2xl border transition-all duration-500 opacity-70 hover:opacity-100 flex flex-col items-center" style="background-color: var(--bg-secondary); border-color: var(--border-primary);">
                        <button class="regenerate-btn" data-slide-index="${index}" data-narration-index="${cardIndex}">
                            <i class="ph ph-microphone text-lg text-white"></i>
                        </button>
                        <i class="ph ${el.icon} text-4xl mb-4" style="color: var(--accent-primary);"></i>
                        <h3 class="text-2xl font-bold mb-2" style="color: var(--text-primary);">${el.title}</h3>
                        <p style="color: var(--text-secondary);">${el.content}</p>
                    </div>`;
            });
            elementsHtml += `</div>`;
        } else {
             if (slide.narration && slide.narration.length > 0) {
                elementsHtml += `<button class="regenerate-btn" data-slide-index="${index}" data-narration-index="0"><i class="ph ph-microphone text-lg text-white"></i></button>`;
            }
            slide.elements.forEach(el => {
                switch (el.type) {
                    case 'title': elementsHtml += `<h1 class="text-4xl md:text-5xl font-bold max-w-4xl" style="color: var(--text-primary);">${el.text}</h1>`; break;
                    case 'subtitle': elementsHtml += `<h2 class="text-2xl mt-2" style="color: var(--text-secondary);">${el.text}</h2>`; break;
                    case 'presenter': elementsHtml += `<p class="text-lg mt-4" style="color: var(--text-secondary);">${el.text}</p>`; break;
                    case 'list':
                        elementsHtml += `<ul class="text-left text-xl space-y-3 list-inside list-disc max-w-3xl" style="color: var(--text-secondary);">`;
                        el.items.forEach(item => { elementsHtml += `<li>${item}</li>`; });
                        elementsHtml += `</ul>`;
                        break;
                    case 'image': elementsHtml += `<img src="${el.src}" alt="${el.alt}" class="max-w-3xl w-full h-auto rounded-lg shadow-lg">`; break;
                }
            });
        }
        slideContainer.innerHTML = elementsHtml;
        stage.appendChild(slideContainer);
        setTimeout(() => { isTransitioning = false; }, 600);
    };
    if (oldSlide) {
        oldSlide.classList.add('exiting');
        setTimeout(() => { oldSlide.remove(); setTimeout(createAndShowNewSlide, 50); }, 400);
    } else { createAndShowNewSlide(); }
    updateControls();
}

function updateControls() {
    slideCounter.textContent = `${currentSlideIndex + 1} / ${slidesData.length}`;
    prevBtn.disabled = currentSlideIndex === 0;
    nextBtn.disabled = currentSlideIndex === slidesData.length - 1;
    progressBar.style.width = `${((currentSlideIndex + 1) / slidesData.length) * 100}%`;
}

async function playNarration() {
    if (isPlaying) return;
    isPlaying = true;
    playNarrationBtn.disabled = true;
    playNarrationBtn.innerHTML = `<i class="ph-fill ph-spinner animate-spin text-2xl"></i><span>Memutar...</span>`;
    try {
        const slide = slidesData[currentSlideIndex];
        const cards = stage.querySelectorAll('[id^="kartu-"]');
        if (!slide.narration || slide.narration.length === 0) {
            if (isAutoplaying) {
                await sleep(1500); 
            }
        } else if (cards.length === 0) {
            const narrationItem = slide.narration[0];
            if (narrationItem.audioData) { await playAudioFromData(narrationItem.audioData); } 
            else if (isTtsEnabled) { const audioUrl = await getNarrationAudio(narrationItem.text); if (audioUrl) await playAudio(audioUrl); } 
            else { await sleep(2000); }
        } else {
            for (const narrationItem of slide.narration) {
                const targetCard = document.getElementById(narrationItem.elementId);
                cards.forEach(card => {
                    if (card === targetCard) { card.classList.remove('card-blur'); card.classList.add('card-focus'); } 
                    else { card.classList.remove('card-focus'); card.classList.add('card-blur'); }
                });
                if (narrationItem.audioData) { await playAudioFromData(narrationItem.audioData); } 
                else if (isTtsEnabled) { const audioUrl = await getNarrationAudio(narrationItem.text); if (audioUrl) await playAudio(audioUrl); else break; } 
                else { await sleep(2000); }
                if (!isAutoplaying && currentAudio && currentAudio.paused) break;
            }
        }
    } catch (error) { console.error("Error during narration playback:", error); } 
    finally {
        stage.querySelectorAll('[id^="kartu-"]').forEach(card => card.classList.remove('card-focus', 'card-blur'));
        isPlaying = false;
        playNarrationBtn.disabled = false;
        playNarrationBtn.innerHTML = `<i class="ph-fill ph-play-circle text-2xl"></i><span>Putar Narasi</span>`;
    }
}

function playAudioFromData(base64Data) {
     const pcmData = base64ToArrayBuffer(base64Data);
     const pcm16 = new Int16Array(pcmData);
     const wavBlob = pcmToWav(pcm16, 24000);
     const audioUrl = URL.createObjectURL(wavBlob);
     return playAudio(audioUrl);
}

function playAudio(url) { 
    return new Promise(resolve => { 
        currentAudio = new Audio(url); 
        currentAudio.onended = () => { currentAudio = null; resolve(); };
        currentAudio.onerror = () => { currentAudio = null; resolve(); };
        currentAudio.play(); 
    }); 
}

async function generateAllAudioData() {
    generateAudioBtn.disabled = true;
    generateAudioBtn.innerHTML = `<i class="ph-fill ph-spinner animate-spin text-xl"></i><span>Generating...</span>`;
    console.clear();
    console.log("--- MEMULAI PROSES GENERATE SEMUA AUDIO ---");
    const generatedData = [];
    for (let i = 0; i < slidesData.length; i++) {
        const slide = slidesData[i];
        const firstElement = slide.elements[0];
        const slideTitleForLog = firstElement.text || firstElement.title || `Slide Kartu/Gambar ${i + 1}`;
        console.log(`\n>> Memproses Slide ${i + 1}: "${slideTitleForLog.substring(0, 30)}..."`);
        const newNarration = [];
        for (const item of slide.narration) {
            console.log(`   - Mengambil audio untuk elemen: ${item.elementId || 'utama'}...`);
            await sleep(1100); 
            const base64Data = await getNarrationAudio(item.text, true);
            if (base64Data) { newNarration.push({ elementId: item.elementId, text: item.text, audioData: base64Data }); } else { console.error(`   - GAGAL mengambil audio untuk teks: "${item.text}"`); }
        }
        generatedData.push({ ...slide, narration: newNarration });
    }
    console.log("\n\n--- PROSES SELESAI ---");
    console.log("Silakan copy-paste seluruh blok kode di bawah ini untuk menggantikan variabel 'slidesData' yang lama.");
    console.log("const slidesData = " + JSON.stringify(generatedData, null, 2) + ";");
    alert("Proses generate audio selesai! Cek console (F12) untuk melihat hasilnya.");
    generateAudioBtn.disabled = false;
    generateAudioBtn.innerHTML = `<i class="ph ph-microphone text-xl"></i><span>Generate Semua Audio</span>`;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function applyTheme(themeName) {
    body.className = 'overflow-hidden'; 
    body.classList.add(themeName);
    localStorage.setItem('presentationTheme', themeName);
    themeButtons.forEach(btn => {
        btn.style.borderColor = btn.dataset.theme === themeName ? 'var(--accent-primary)' : 'transparent';
    });
}

async function regenerateSingleAudio(slideIndex, narrationIndex, btnElement) {
    if (!isTtsEnabled) {
        alert("Mode Panggilan AI (TTS) harus aktif untuk regenerate.");
        return;
    }
    btnElement.innerHTML = `<i class="ph-fill ph-spinner animate-spin text-lg text-white"></i>`;
    const narrationItem = slidesData[slideIndex].narration[narrationIndex];
    console.clear();
    console.log(`--- MEREGENERASI AUDIO UNTUK SLIDE ${slideIndex + 1} ---`);
    console.log(`Teks: "${narrationItem.text}"`);
    const base64Data = await getNarrationAudio(narrationItem.text, true);
    btnElement.innerHTML = `<i class="ph ph-microphone text-lg text-white"></i>`;
    if (base64Data) {
        slidesData[slideIndex].narration[narrationIndex].audioData = base64Data;
        const updatedNarrationObject = slidesData[slideIndex].narration[narrationIndex];
        console.log("\n--- REGENERASI BERHASIL ---");
        console.log(`Silakan copy object di bawah ini dan timpa object narasi ke-${narrationIndex + 1} di Slide ${slideIndex + 1} pada file slides.js Anda:`);
        console.log(JSON.stringify(updatedNarrationObject, null, 2));
        alert("Regenerasi audio berhasil! Cek console (F12) untuk hasilnya.");
    } else {
        alert("Regenerasi audio gagal. Cek console untuk detail eror.");
    }
}

// === LOGIKA AUTOPLAY YANG SUDAH DIPERBAIKI ===
function updateAutoplayButton() {
    if (isAutoplaying) {
        autoplayIcon.className = 'ph ph-pause text-2xl';
        autoplayBtn.style.backgroundColor = 'var(--accent-secondary)';
    } else {
        autoplayIcon.className = 'ph ph-play text-2xl';
        autoplayBtn.style.backgroundColor = 'var(--bg-tertiary)';
    }
}

async function toggleAutoplay() {
    if (autoplayLock) return; 
    autoplayLock = true;
    isAutoplaying = !isAutoplaying;
    updateAutoplayButton();

    if (isAutoplaying) {
        if (currentAudio && currentAudio.paused) {
            await currentAudio.play();
        }
        while (isAutoplaying && currentSlideIndex < slidesData.length) {
            await playNarration();
            if (!isAutoplaying) break;
            if (currentSlideIndex === slidesData.length - 1) {
                isAutoplaying = false;
                updateAutoplayButton();
                break;
            }
            await sleep(1500); 
            if (!isAutoplaying) break; 
            handleNav(1, true); 
            await sleep(700);
        }
    } else {
        if (currentAudio) {
            currentAudio.pause();
        }
    }
    autoplayLock = false; 
}


// --- EVENT LISTENERS ---
function handleNav(direction, isAuto = false) {
    if (!isAuto && isAutoplaying) {
        isAutoplaying = false;
        updateAutoplayButton();
        if (currentAudio) { currentAudio.pause(); }
    }
    if (isTransitioning) return;
    const newIndex = currentSlideIndex + direction;
    if (newIndex >= 0 && newIndex < slidesData.length) { currentSlideIndex = newIndex; renderSlide(currentSlideIndex); }
}
nextBtn.addEventListener('click', () => handleNav(1));
prevBtn.addEventListener('click', () => handleNav(-1));
document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') handleNav(1);
    if (e.key === 'ArrowLeft') handleNav(-1);
});

playNarrationBtn.addEventListener('click', playNarration);
settingsBtn.addEventListener('click', () => settingsPanel.classList.toggle('hidden'));

ttsToggle.addEventListener('change', (e) => {
    isTtsEnabled = e.target.checked;
    const statusText = isTtsEnabled ? 'TTS diaktifkan. Panggilan API akan dilakukan.' : 'TTS dinonaktifkan. Animasi akan disimulasikan.';
    const oldTtsStatusText = document.getElementById('tts-status-text');
    if(oldTtsStatusText) oldTtsStatusText.textContent = statusText;
    generateAudioBtn.disabled = !isTtsEnabled;
});

editModeToggle.addEventListener('change', (e) => {
    isEditModeEnabled = e.target.checked;
    body.classList.toggle('edit-mode', isEditModeEnabled);
    editModeStatusText.textContent = isEditModeEnabled ? 'Mode edit aktif. Tombol regenerate muncul.' : 'Mode edit nonaktif.';
});

generateAudioBtn.addEventListener('click', generateAllAudioData);
themeButtons.forEach(btn => btn.addEventListener('click', () => applyTheme(btn.dataset.theme)));

stage.addEventListener('click', (e) => {
    const btn = e.target.closest('.regenerate-btn');
    if (btn) {
        const slideIndex = parseInt(btn.dataset.slideIndex, 10);
        const narrationIndex = parseInt(btn.dataset.narrationIndex, 10);
        regenerateSingleAudio(slideIndex, narrationIndex, btn);
    }
});

autoplayBtn.addEventListener('click', toggleAutoplay);

// --- INISIALISASI ---
const savedTheme = localStorage.getItem('presentationTheme') || 'theme-dark';
applyTheme(savedTheme);
generateAudioBtn.disabled = true;
renderSlide(currentSlideIndex);

