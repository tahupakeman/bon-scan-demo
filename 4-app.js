(function () {
    'use strict';

    var base = new URL('.', window.location.href).href;
    var KINDS = ['Keluar', 'Masuk'];
    var CATEGORIES = ['Bahan baku', 'Operasional', 'Gaji', 'Lainnya'];
    var state = { canvas: null, kind: 'Keluar', category: 'Lainnya', raw: '', engine: null, saving: [] };

    var el = function (id) { return document.getElementById(id); };
    var photo = el('photo'), progress = el('progress'), errorBox = el('error'), result = el('result');
    var savedSection = el('savedSection'), savedList = el('saved'), savedNote = el('savedNote');

    // ---- fake receipts drawn on a canvas, so the demo needs no photo ----
    function drawSample(which) {
        var canvas = document.createElement('canvas');
        canvas.width = 760;
        canvas.height = 1000;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#111';
        ctx.textBaseline = 'top';
        var lines = which === 2 ? [
            ['WARUNG SEMBAKO BU SITI', 28, true],
            ['Kp. Cibeureum RT 03 RW 05', 26, false],
            ['====================', 26, false],
            ['Nota  : 1187', 26, false],
            ['Tgl   : 8 Des 2026', 26, false],
            ['====================', 26, false],
            ['Gula pasir 5 kg   85.000', 26, false],
            ['Minyak goreng 2 l 38.000', 26, false],
            ['Garam 3 bks        6.000', 26, false],
            ['====================', 26, false],
            ['Jumlah           129.000', 28, true],
            ['Tunai            150.000', 26, false],
            ['====================', 26, false],
            ['Makasih ya', 26, false],
            ['CONTOH - BON PALSU', 24, false]
        ] : [
            ['TOKO SUMBER REJEKI', 30, true],
            ['Jl. Raya Cibinong No. 12, Bogor', 26, false],
            ['Telp 0812-3456-7890', 26, false],
            ['--------------------------------', 26, false],
            ['Tanggal : 09/12/2026', 26, false],
            ['No Bon  : 0042', 26, false],
            ['--------------------------------', 26, false],
            ['Kedelai 25 kg x 12.000 = 300.000', 26, false],
            ['Ragi 2 pcs x 5.000     =  10.000', 26, false],
            ['Kayu bakar 1 ikat      =  25.000', 26, false],
            ['--------------------------------', 26, false],
            ['TOTAL                  = 335.000', 28, true],
            ['Bayar (tunai)          = 350.000', 26, false],
            ['Kembali                =  15.000', 26, false],
            ['--------------------------------', 26, false],
            ['Terima kasih', 26, false],
            ['CONTOH - BON PALSU', 24, false]
        ];
        var y = 60;
        lines.forEach(function (line) {
            ctx.font = (line[2] ? 'bold ' : '') + line[1] + 'px "Courier New", monospace';
            ctx.fillText(line[0], 48, y);
            y += line[1] + 28;
        });
        return canvas;
    }

    function showCanvas(canvas) {
        state.canvas = canvas;
        photo.innerHTML = '';
        photo.appendChild(canvas);
        el('scan').disabled = false;
        el('caption').textContent = 'Bon siap discan. Tekan "Scan bon ini".';
    }

    // ---- reading the receipt ----
    function toNumber(raw) {
        var cleaned = String(raw).replace(/[^\d.,]/g, '');
        if (!cleaned) return null;
        var lastDot = cleaned.lastIndexOf('.'), lastComma = cleaned.lastIndexOf(','), normalized = cleaned;
        if (lastDot > -1 && lastComma > -1) {
            normalized = lastDot > lastComma ? cleaned.replace(/,/g, '') : cleaned.replace(/\./g, '').replace(',', '.');
        } else if (lastComma > -1) {
            normalized = cleaned.length - lastComma - 1 === 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
        } else if (lastDot > -1) {
            normalized = cleaned.replace(/\./g, '');
        }
        var value = Number(normalized);
        return isFinite(value) ? value : null;
    }

    function numbersOn(line) {
        var found = String(line).match(/\d[\d.,]*/g) || [];
        return found.map(toNumber).filter(function (value) { return value && value >= 100; });
    }

    function findAmount(lines) {
        var tiers = [/(grand\s*total|total|jumlah)/i, /(bayar|tagihan)/i];
        for (var t = 0; t < tiers.length; t += 1) {
            var values = [];
            lines.forEach(function (line) {
                if (!tiers[t].test(line)) return;
                if (/kembali|kembalian/i.test(line)) return;
                values = values.concat(numbersOn(line));
            });
            if (values.length) return Math.max.apply(null, values);
        }
        var all = (lines.join(' ').match(/\d[\d.,]{3,}/g) || []).map(toNumber).filter(function (value) { return value && value >= 1000; });
        return all.length ? Math.max.apply(null, all) : null;
    }

    var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, agt: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };

    function findDate(text) {
        var numeric = text.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/);
        if (numeric) {
            var day = Number(numeric[1]), month = Number(numeric[2]), year = Number(numeric[3]);
            if (numeric[3].length === 2) year += 2000;
            if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
                return pad(day) + '/' + pad(month) + '/' + year;
            }
        }
        var named = text.toLowerCase().match(/(\d{1,2})\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|agt|sep|okt|oct|nov|des|dec)[a-z]*\.?\s*(\d{2,4})?/);
        if (named) {
            var d = Number(named[1]), m = MONTHS[named[2]];
            var y = named[3] ? Number(named[3]) : new Date().getFullYear();
            if (named[3] && named[3].length === 2) y += 2000;
            if (m && d >= 1 && d <= 31) return pad(d) + '/' + pad(m) + '/' + y;
        }
        return '';
    }

    function pad(value) { return String(value).length === 1 ? '0' + value : String(value); }

    function findVendor(lines) {
        for (var i = 0; i < lines.length; i += 1) {
            var clean = lines[i].replace(/[^A-Za-z0-9 .,'&-]/g, ' ').replace(/\s+/g, ' ').trim();
            var letters = clean.replace(/[^A-Za-z]/g, '');
            if (letters.length < 3) continue;
            if (/^(jl|jalan|telp|tel|npwp|nota|bon|invoice|no)\b/i.test(clean)) continue;
            if (/^\d/.test(clean)) continue;
            return clean.slice(0, 40);
        }
        return '';
    }

    function guessCategory(text) {
        var lower = text.toLowerCase();
        if (/(kedelai|kacang|ragi|cuka|garam|kayu|gas|lpg|minyak|beras|gula|tepung|bahan)/.test(lower)) return 'Bahan baku';
        if (/(bensin|solar|listrik|air|plastik|kemasan|servis|perbaikan|transport)/.test(lower)) return 'Operasional';
        if (/(gaji|upah|lembur|honor)/.test(lower)) return 'Gaji';
        return 'Lainnya';
    }

    function formatRupiah(value) {
        return value === null ? '' : value.toLocaleString('id-ID');
    }

    // ---- OCR ----
    function prepareEngine() {
        if (state.engine) return Promise.resolve(state.engine);
        if (window.Tesseract && Tesseract.createWorker) {
            progress.hidden = false;
            progress.textContent = 'Menyiapkan mesin OCR (sekali saja, jangan tutup halaman)...';
            return Tesseract.createWorker('ind', 1, {
                workerPath: base + 'worker.min.js',
                corePath: base + 'tesseract-core-simd-lstm.wasm.js',
                langPath: base,
                workerBlobURL: false,
                cacheMethod: 'none',
                logger: function (message) {
                    if (message.status === 'recognizing text') return;
                    if (message.status) progress.textContent = 'Menyiapkan mesin OCR: ' + message.status + ' ' + Math.round((message.progress || 0) * 100) + '%';
                }
            }).then(function (worker) {
                state.engine = worker;
                return worker;
            });
        }
        return Promise.reject(new Error('pustaka OCR nggak kebuka'));
    }

    function scan() {
        if (!state.canvas) return;
        errorBox.hidden = true;
        result.hidden = true;
        savedSection.hidden = true;
        el('scan').disabled = true;
        progress.hidden = false;
        progress.textContent = 'Menyiapkan mesin OCR...';
        setTimeout(function () {
            prepareEngine().then(function (worker) {
                progress.textContent = 'Membaca bon...';
                return new Promise(function (resolve) { setTimeout(resolve, 150); }).then(function () {
                    return worker.recognize(state.canvas);
                });
            }).then(function (out) {
                progress.hidden = true;
                el('scan').disabled = false;
                applyResult(out.data.text || '');
            }).catch(function (problem) {
                progress.hidden = true;
                el('scan').disabled = false;
                showError(problem);
            });
        }, 120);
    }

    function showError(problem) {
        errorBox.hidden = false;
        errorBox.className = 'callout danger';
        errorBox.innerHTML = '<strong>Ada yang gagal</strong>' + escapeHtml(String(problem).slice(0, 200));
    }

    function escapeHtml(text) {
        return text.replace(/[&<>"]/g, function (character) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
        });
    }

    function applyResult(text) {
        var lines = text.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
        var date = findDate(text);
        var vendor = findVendor(lines);
        var amount = findAmount(lines);
        state.raw = text;
        state.kind = 'Keluar';
        state.category = guessCategory(text);

        el('date').value = date;
        el('vendor').value = vendor;
        el('amount').value = formatRupiah(amount);
        el('raw').textContent = text;
        el('raw').hidden = true;
        el('toggleRaw').textContent = 'Lihat teks mentah hasil scan';

        var missing = [];
        if (!date) missing.push('tanggal');
        if (amount === null) missing.push('jumlah');
        if (!vendor) missing.push('keterangan');

        var note = el('note');
        if (missing.length) {
            note.className = 'callout';
            note.innerHTML = '<strong>Ada yang nggak kebaca</strong>Yang belum kebaca: ' + escapeHtml(missing.join(', ')) + '. Isi manual di kolom itu ya.';
        } else {
            note.className = 'callout';
            note.innerHTML = '<strong>Semua kolom kebaca</strong>Tetap cek angkanya sebelum disimpan.';
        }
        renderChoices();
        result.hidden = false;
        savedSection.hidden = false;
        renderSaved();
    }

    function renderChoices() {
        var kinds = el('kinds');
        kinds.innerHTML = '';
        KINDS.forEach(function (kind) {
            var button = document.createElement('button');
            button.type = 'button';
            button.textContent = kind;
            if (kind === state.kind) button.className = 'selected';
            button.onclick = function () { state.kind = kind; renderChoices(); };
            kinds.appendChild(button);
        });
        var categories = el('categories');
        categories.innerHTML = '';
        CATEGORIES.forEach(function (category) {
            var button = document.createElement('button');
            button.type = 'button';
            button.textContent = category;
            if (category === state.category) button.className = 'selected';
            button.onclick = function () { state.category = category; renderChoices(); };
            categories.appendChild(button);
        });
    }

    function renderSaved() {
        if (!state.saving.length) {
            savedNote.hidden = false;
            savedList.innerHTML = '';
            return;
        }
        savedNote.hidden = true;
        savedList.innerHTML = '';
        state.saving.forEach(function (entry) {
            var row = document.createElement('div');
            row.className = 'row';
            row.innerHTML = '<div><div class="name">' + escapeHtml(entry.vendor) + '</div><div class="detail">'
                + escapeHtml(entry.date + ' - ' + entry.category + ' - ' + entry.kind) + '</div></div>'
                + '<div class="value">' + (entry.amount ? 'Rp ' + escapeHtml(entry.amount) : '-') + '</div>';
            savedList.appendChild(row);
        });
    }

    // ---- photo input ----
    function loadBitmap(file) {
        if (typeof createImageBitmap === 'function') {
            return createImageBitmap(file).then(function (bitmap) {
                return { width: bitmap.width, height: bitmap.height, draw: bitmap };
            });
        }
        var url = URL.createObjectURL(file);
        return new Promise(function (resolve, reject) {
            var image = new Image();
            image.onload = function () { resolve({ width: image.naturalWidth, height: image.naturalHeight, draw: image }); };
            image.onerror = function () { reject(new Error('gambar gagal dibuka')); };
            image.src = url;
        });
    }

    function onFile(file) {
        if (!file) return;
        result.hidden = true;
        savedSection.hidden = true;
        errorBox.hidden = true;
        loadBitmap(file).then(function (image) {
            var scale = Math.min(1, 1600 / image.width);
            var canvas = document.createElement('canvas');
            canvas.width = Math.round(image.width * scale);
            canvas.height = Math.round(image.height * scale);
            canvas.getContext('2d').drawImage(image.draw, 0, 0, canvas.width, canvas.height);
            showCanvas(canvas);
        }).catch(function () {
            showError('Fotonya nggak kebuka. Coba foto ulang atau pilih gambar lain.');
        });
    }

    el('pick').onclick = function () { el('file').click(); };
    el('file').onchange = function (event) { onFile(event.target.files[0]); event.target.value = ''; };
    el('sample1').onclick = function () { result.hidden = true; savedSection.hidden = true; errorBox.hidden = true; showCanvas(drawSample(1)); };
    el('sample2').onclick = function () { result.hidden = true; savedSection.hidden = true; errorBox.hidden = true; showCanvas(drawSample(2)); };
    el('scan').onclick = scan;
    el('toggleRaw').onclick = function () {
        var raw = el('raw');
        raw.hidden = !raw.hidden;
        el('toggleRaw').textContent = raw.hidden ? 'Lihat teks mentah hasil scan' : 'Sembunyikan teks mentah';
    };
    el('save').onclick = function () {
        state.saving.push({
            vendor: el('vendor').value || '(tanpa keterangan)',
            date: el('date').value || '-',
            amount: el('amount').value || '',
            kind: state.kind,
            category: state.category
        });
        renderSaved();
    };
})();
