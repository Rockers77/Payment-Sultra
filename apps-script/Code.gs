/**
 * Payment Report Dashboard — Sulawesi Tenggara (Google Apps Script Backend)
 * Source: Google Sheets "Payment Sultra" (Tab: Data)
 * Excludes: VOUCHER & RJ
 * Pages: Dashboard, Summary Financing, City, Channel, By Store (all with Daily Trend)
 *
 * Cara pakai:
 * 1. Buka Google Sheet "Payment Sultra" -> Extensions -> Apps Script
 * 2. Ganti isi Code.gs dengan file ini
 * 3. Ganti isi Index.html dengan file Index.html terbaru
 * 4. Klik Deploy -> Manage deployments -> Edit -> Version: New version -> Deploy
 */

const CONFIG = {
  // Kosongkan jika script dibuat langsung dari Extensions > Apps Script di file Payment Sultra.
  // Atau biarkan ID ini sebagai fallback jika dijalankan sebagai standalone Apps Script.
  SPREADSHEET_ID: '1j52Spq9fBlGhf8H6LJuWjnK_bOBpIEev9v9NtdRxa_o',
  DATA_SHEET_NAME: 'Data',
  EXCLUDED_PAYMENTS: { 'VOUCHER': true, 'RJ': true, '#N/A': true },
  CACHE_PREFIX: 'PAY_SULTRA_V6_',
  CACHE_TTL_SECONDS: 600, // 10 menit
  CACHE_CHUNK_SIZE: 85000 // < 100KB batas CacheService per key
};

/**
 * Entry point Web App & JSON API
 * - Tanpa parameter: menampilkan Web App (Index.html)
 * - Dengan ?api=1: mengembalikan data JSON untuk live fetch dari GitHub Pages / website eksternal
 * - Dengan ?api=1&refresh=1: melewati cache dan membaca ulang langsung dari tab Data
 */
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.api === '1' || params.format === 'json') {
    try {
      const forceRefresh = params.refresh === '1' || params.refresh === 'true';
      const jsonStr = getPaymentData(forceRefresh);
      return ContentService.createTextOutput(jsonStr)
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(JSON.stringify({
        error: true,
        message: err && err.message ? err.message : String(err)
      })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Payment Report Dashboard — Sulawesi Tenggara')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Mengambil & mengagregasi data dari tab "Data" (exclude VOUCHER & RJ),
 * termasuk dimensi Store (Site) dan rollup harian (dailyStore & dailyFin) untuk tren harian di 5 halaman.
 *
 * @param {boolean} forceRefresh - true untuk melewati cache dan membaca ulang sheet
 * @return {string} JSON string payload untuk dashboard
 */
function getPaymentData(forceRefresh) {
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    const cached = readChunkedCache_(cache, CONFIG.CACHE_PREFIX);
    if (cached) return cached;
  }

  const ss = getTargetSpreadsheet_();
  const sheet = ss.getSheetByName(CONFIG.DATA_SHEET_NAME);
  if (!sheet) {
    throw new Error('Sheet "' + CONFIG.DATA_SHEET_NAME + '" tidak ditemukan pada spreadsheet.');
  }

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) {
    throw new Error('Sheet "' + CONFIG.DATA_SHEET_NAME + '" tidak memiliki data transaksi.');
  }

  // 1. Cari indeks kolom secara dinamis dari baris header
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  const colSite     = headers.indexOf('Site') + 1;
  const colSiteDesc = headers.indexOf('Site Desc.') + 1;
  const colDate     = headers.indexOf('Transaction Date') + 1;
  const colAmt      = headers.indexOf('Amount main Issuer') + 1;
  const colPay      = headers.indexOf('PAYMENT') + 1;
  const colT2       = headers.indexOf('TYPE 2') + 1;
  const colCity     = headers.indexOf('CITY') + 1;
  const colCh       = headers.indexOf('CHANNEL') + 1;

  if (!colDate || !colAmt || !colPay || !colCity || !colCh) {
    throw new Error('Kolom wajib (Transaction Date, Amount main Issuer, PAYMENT, CITY, CHANNEL) tidak lengkap di header.');
  }

  // 2. Baca hanya kolom yang dibutuhkan (cepat & hemat memori untuk >150.000 baris)
  const numRows   = lastRow - 1;
  const sites     = colSite ? sheet.getRange(2, colSite, numRows, 1).getValues() : null;
  const siteDescs = colSiteDesc ? sheet.getRange(2, colSiteDesc, numRows, 1).getValues() : null;
  const dates     = sheet.getRange(2, colDate, numRows, 1).getValues();
  const amts      = sheet.getRange(2, colAmt,  numRows, 1).getValues();
  const pays      = sheet.getRange(2, colPay,  numRows, 1).getValues();
  const t2s       = colT2 ? sheet.getRange(2, colT2, numRows, 1).getValues() : null;
  const citys     = sheet.getRange(2, colCity, numRows, 1).getValues();
  const chs       = sheet.getRange(2, colCh,   numRows, 1).getValues();

  // 3. Dictionary dimensi & agregasi bulanan + harian
  const payments = [], type2s = [], cities = [], channels = [], stores = [];
  const pMap = {}, t2Map = {}, cMap = {}, chMap = {}, sMap = {};
  const storeDescCounts = {};
  const storeMetaMap = {};

  function getIdx(arr, map, val) {
    if (map[val] === undefined) {
      map[val] = arr.length;
      arr.push(val);
    }
    return map[val];
  }

  const monthly = {};     // "y|m|pi|t2i|ci|chi|si" -> [y, m, pi, t2i, ci, chi, si, amt, tx]
  const dailyStore = {};  // "y|m|d|si" -> [y, m, d, si, amt, tx] (untuk Dashboard, City, Channel, Store)
  const dailyFin = {};    // "y|m|d|t2i" -> [y, m, d, t2i, amt, tx] (khusus PAYMENT === 'FINANCING')
  const maxDays = {};     // "YYYY-MM" -> max day
  const yearsSet = {};
  let latestY = 0, latestM = 0, latestD = 0;

  // Pass 1: agregasi bulanan + harian dalam satu loop
  const parsedCache = [];
  for (let i = 0; i < numRows; i++) {
    const p = String(pays[i][0] || '').trim();
    const t2 = t2s ? String(t2s[i][0] || '').trim() : p;
    if (!p) continue;

    // Exclude VOUCHER & RJ
    const pUp = p.toUpperCase();
    const t2Up = t2.toUpperCase();
    if (CONFIG.EXCLUDED_PAYMENTS[pUp] || CONFIG.EXCLUDED_PAYMENTS[t2Up]) {
      continue;
    }

    const dt = parseSheetDate_(dates[i][0]);
    if (!dt) continue;
    const y = dt.y, m = dt.m, d = dt.d;

    const amt = parseNumber_(amts[i][0]);
    const city = String(citys[i][0] || '').trim() || 'LAINNYA';
    const ch = String(chs[i][0] || '').trim() || 'LAINNYA';
    const siteCode = sites ? String(sites[i][0] || '').trim() : '';
    const siteDesc = siteDescs ? String(siteDescs[i][0] || '').trim() : '';
    const storeKey = siteCode || siteDesc || (ch + ' - ' + city);

    if (!storeDescCounts[storeKey]) storeDescCounts[storeKey] = {};
    const labelDesc = siteDesc || storeKey;
    storeDescCounts[storeKey][labelDesc] = (storeDescCounts[storeKey][labelDesc] || 0) + 1;
    storeMetaMap[storeKey] = { code: siteCode || storeKey, city: city, channel: ch };

    yearsSet[y] = true;
    const ymKey = y + '-' + (m < 10 ? '0' + m : '' + m);
    if (!maxDays[ymKey] || d > maxDays[ymKey]) maxDays[ymKey] = d;
    if (y > latestY || (y === latestY && m > latestM) || (y === latestY && m === latestM && d > latestD)) {
      latestY = y; latestM = m; latestD = d;
    }

    const pi  = getIdx(payments, pMap, p);
    const t2i = getIdx(type2s, t2Map, t2 || p);
    const ci  = getIdx(cities, cMap, city);
    const chi = getIdx(channels, chMap, ch);
    const si  = getIdx(stores, sMap, storeKey);

    // Monthly rollup
    const k = y + '|' + m + '|' + pi + '|' + t2i + '|' + ci + '|' + chi + '|' + si;
    if (!monthly[k]) {
      monthly[k] = [y, m, pi, t2i, ci, chi, si, 0, 0];
    }
    monthly[k][7] += amt;
    monthly[k][8] += 1;

    // Daily Store rollup (mencakup Dashboard, City, Channel, By Store)
    const dsk = y + '|' + m + '|' + d + '|' + si;
    if (!dailyStore[dsk]) {
      dailyStore[dsk] = [y, m, d, si, 0, 0];
    }
    dailyStore[dsk][4] += amt;
    dailyStore[dsk][5] += 1;

    // Daily Financing rollup per Store & Partner (untuk Summary Financing & Store By Financing)
    if (pUp === 'FINANCING') {
      const dfk = y + '|' + m + '|' + d + '|' + si + '|' + t2i;
      if (!dailyFin[dfk]) {
        dailyFin[dfk] = [y, m, d, si, t2i, 0, 0];
      }
      dailyFin[dfk][5] += amt;
      dailyFin[dfk][6] += 1;
    }

    parsedCache.push([y, m, d, pi, t2i, ci, chi, si, amt]);
  }

  // Normalisasi nama store per Site code
  const storeNames = [];
  const storeMeta = {};
  for (let i = 0; i < stores.length; i++) {
    const code = stores[i];
    const counts = storeDescCounts[code] || {};
    let bestDesc = code, bestCnt = -1;
    for (const desc in counts) {
      if (counts[desc] > bestCnt) {
        bestCnt = counts[desc];
        bestDesc = desc;
      }
    }
    storeNames.push(bestDesc);
    const meta = storeMetaMap[code] || { code: code, city: '', channel: '' };
    storeMeta[bestDesc] = { code: meta.code, name: bestDesc, city: meta.city, channel: meta.channel };
  }

  // Pass 2: hitung equivalent-day slice (MoM & YoY pada periode hari setara) untuk bulan parsial
  const partialSlices = {};
  const partialTargets = {};

  Object.keys(maxDays).forEach(function (ymKey) {
    const parts = ymKey.split('-');
    const y = Number(parts[0]), m = Number(parts[1]);
    const md = maxDays[ymKey];
    const dim = new Date(y, m, 0).getDate();
    if (md > 0 && md < dim) {
      const prevY = m === 1 ? y - 1 : y;
      const prevM = m === 1 ? 12 : m - 1;
      const kPrev = prevY + '|' + prevM;
      const kYoy  = (y - 1) + '|' + m;
      if (!partialTargets[kPrev]) partialTargets[kPrev] = {};
      partialTargets[kPrev][md] = true;
      if (!partialTargets[kYoy]) partialTargets[kYoy] = {};
      partialTargets[kYoy][md] = true;
    }
  });

  if (Object.keys(partialTargets).length > 0) {
    const sliceMaps = {};
    for (let i = 0; i < parsedCache.length; i++) {
      const rec = parsedCache[i];
      const ymId = rec[0] + '|' + rec[1];
      const neededDays = partialTargets[ymId];
      if (!neededDays) continue;

      const d = rec[2];
      const ymStr = rec[0] + '-' + (rec[1] < 10 ? '0' + rec[1] : '' + rec[1]);
      for (const mdStr in neededDays) {
        const md = Number(mdStr);
        if (d <= md) {
          const sk = ymStr + '|' + md;
          if (!sliceMaps[sk]) sliceMaps[sk] = {};
          const tk = rec[3] + '|' + rec[4] + '|' + rec[5] + '|' + rec[6] + '|' + rec[7];
          if (!sliceMaps[sk][tk]) {
            sliceMaps[sk][tk] = [rec[0], rec[1], rec[3], rec[4], rec[5], rec[6], rec[7], 0, 0];
          }
          sliceMaps[sk][tk][7] += rec[8];
          sliceMaps[sk][tk][8] += 1;
        }
      }
    }
    for (const sk in sliceMaps) {
      partialSlices[sk] = Object.keys(sliceMaps[sk]).map(function (tk) {
        const v = sliceMaps[sk][tk];
        v[7] = Math.round(v[7]);
        return v;
      });
    }
  }

  const rows = Object.keys(monthly).map(function (k) {
    const v = monthly[k];
    v[7] = Math.round(v[7]);
    return v;
  });
  const dailyStoreArr = Object.keys(dailyStore).map(function (k) {
    const v = dailyStore[k];
    v[4] = Math.round(v[4]);
    return v;
  });
  const dailyFinArr = Object.keys(dailyFin).map(function (k) {
    const v = dailyFin[k];
    v[5] = Math.round(v[5]);
    return v;
  });

  const years = Object.keys(yearsSet).map(Number).sort(function (a, b) { return a - b; });
  const pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };

  const payload = {
    meta: {
      source: 'Google Sheets — ' + ss.getName() + ' (Excl. Voucher & RJ)',
      spreadsheetId: ss.getId(),
      lastDataDate: latestY ? (latestY + '-' + pad2(latestM) + '-' + pad2(latestD)) : '',
      defaultYear: latestY || new Date().getFullYear(),
      defaultMonth: latestM || (new Date().getMonth() + 1),
      years: years,
      maxDays: maxDays,
      updatedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd MMM yyyy HH:mm')
    },
    dims: {
      payments: payments,
      type2s: type2s,
      cities: cities,
      channels: channels,
      stores: storeNames,
      storeMeta: storeMeta
    },
    rows: rows,
    partialSlices: partialSlices,
    dailyStore: dailyStoreArr,
    dailyFin: dailyFinArr
  };

  const jsonStr = JSON.stringify(payload);
  writeChunkedCache_(cache, CONFIG.CACHE_PREFIX, jsonStr, CONFIG.CACHE_TTL_SECONDS);
  return jsonStr;
}

/**
 * Helper: buka Spreadsheet aktif atau fallback ke SPREADSHEET_ID
 */
function getTargetSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  if (CONFIG.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  }
  throw new Error('Tidak dapat menemukan spreadsheet. Jalankan dari Extensions > Apps Script atau isi CONFIG.SPREADSHEET_ID.');
}

/**
 * Helper: parse Date object atau string MM/DD/YYYY, DD/MM/YY (mis. 25/12/26), DD/MM/YYYY, YYYY-MM-DD
 */
function parseSheetDate_(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return { y: val.getFullYear(), m: val.getMonth() + 1, d: val.getDate() };
  }
  const s = String(val).trim();
  if (s.indexOf('/') !== -1) {
    const p = s.split('/');
    if (p.length === 3) {
      let a = Number(p[0]), b = Number(p[1]), y = Number(p[2]);
      if (y > 0 && y < 100) y += 2000;
      let m, d;
      if (a > 12) { d = a; m = b; }
      else if (b > 12) { m = a; d = b; }
      else if (p[2].length === 2) { d = a; m = b; }
      else { m = a; d = b; }
      if (y > 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) return { y: y, m: m, d: d };
    }
  } else if (s.indexOf('-') !== -1) {
    const p = s.split('-');
    if (p.length === 3) {
      const y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
      if (y > 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) return { y: y, m: m, d: d };
    }
  }
  return null;
}

/**
 * Helper: parse angka nominal (mendukung format 3003000, 3,003,000, maupun 3.003.000)
 */
function parseNumber_(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (!val) return 0;
  let s = String(val).replace(/[^0-9.,-]/g, '').trim();
  if (!s) return 0;
  // Jika memakai titik sebagai pemisah ribuan (mis. "3.003.000" atau "350.000")
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  } else {
    s = s.replace(/,/g, '');
  }
  const num = Number(s);
  return isNaN(num) ? 0 : num;
}

/**
 * Helper: simpan string besar (>100KB) ke CacheService dalam beberapa chunk
 */
function writeChunkedCache_(cache, prefix, str, ttl) {
  try {
    const size = CONFIG.CACHE_CHUNK_SIZE;
    const count = Math.ceil(str.length / size);
    const entries = {};
    entries[prefix + 'COUNT'] = String(count);
    for (let i = 0; i < count; i++) {
      entries[prefix + i] = str.slice(i * size, (i + 1) * size);
    }
    cache.putAll(entries, ttl);
  } catch (e) {
    // Abaikan jika ukuran melebihi batas cache; data tetap dikembalikan langsung
  }
}

/**
 * Helper: baca string ter-chunk dari CacheService
 */
function readChunkedCache_(cache, prefix) {
  try {
    const countStr = cache.get(prefix + 'COUNT');
    if (!countStr) return null;
    const count = Number(countStr);
    if (!count || count < 1) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(prefix + i);
    const map = cache.getAll(keys);
    let out = '';
    for (let i = 0; i < count; i++) {
      if (map[prefix + i] === undefined) return null;
      out += map[prefix + i];
    }
    return out;
  } catch (e) {
    return null;
  }
}
