import type { SgrRecording } from '../types';

export interface RecordingStats {
  totalSeconds: number;
  validSeconds: number;
  validHours: number;
  validFraction: number;
  meanSpo2: number | null;
  nadirSpo2: number | null;
  t90Min: number;
  meanHr: number | null;
  hrMin: number | null;
  hrMax: number | null;
  odi3: number | null;
  desatEvents: { start: number; end: number; nadirSpo2: number; dropPct: number }[];
}

export interface ParsedCsvResult {
  recording: SgrRecording;
  sensorUsed: 'finger' | 'wrist' | 'generic';
  warnings: string[];
}

const SPO2_MIN = 50;
const SPO2_MAX = 100;
const HR_MIN = 25;
const HR_MAX = 250;
const MAX_ROWS = 86400; // 24 h safety cap for 1 Hz arrays

function parseNumber(raw: string | undefined, min: number, max: number): number | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '--' || trimmed.toLowerCase() === 'nan' || trimmed.toLowerCase() === 'null') {
    return null;
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function parseQuality(raw: string | undefined): number {
  if (raw == null || !raw.trim()) return 1;
  const n = Number(raw.trim());
  if (!Number.isFinite(n)) return 0;
  return n >= 1 ? 1 : 0;
}

function findHeader(headers: string[], candidates: string[]): number {
  for (const c of candidates) {
    const idx = headers.indexOf(c);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

/**
 * Parse a SleepGuard device CSV (ml/sleepguard_ml/converters/device.py) OR a generic
 * oximetry CSV (columns such as spo2, hr/pulse, quality/q, second/time) entirely client-side.
 */
export function parseRecordingCsv(text: string, filename: string): ParsedCsvResult {
  const rawLines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  let startTime = '2026-12-25T22:00:00+00:00';
  let headerIdx = 0;

  if (rawLines[0].toLowerCase().startsWith('start_time')) {
    const parts = parseCsvRow(rawLines[0]);
    const rawStart = (parts[1] || '').trim();
    if (rawStart) startTime = rawStart;
    headerIdx = 1;
  }

  if (rawLines.length <= headerIdx + 1) {
    throw new Error('CSV file contains no data rows after the header.');
  }

  const headers = parseCsvRow(rawLines[headerIdx]).map((h) => h.trim().toLowerCase());
  const dataLines = rawLines.slice(headerIdx + 1);

  const secCol = findHeader(headers, ['second', 'sec', 'seconds', 't', 'elapsed', 'elapsed_s']);
  const fingerSpo2Col = findHeader(headers, ['spo2_finger', 'finger_spo2']);
  const fingerHrCol = findHeader(headers, ['hr_finger', 'finger_hr']);
  const fingerQCol = findHeader(headers, ['q_finger', 'finger_q', 'quality_finger']);
  const wristSpo2Col = findHeader(headers, ['spo2_wrist', 'wrist_spo2']);
  const wristHrCol = findHeader(headers, ['hr_wrist', 'wrist_hr']);
  const wristQCol = findHeader(headers, ['q_wrist', 'wrist_q', 'quality_wrist']);
  const genericSpo2Col = findHeader(headers, ['spo2', 'sp_o2', 'spo2_pct', 'spo2%', 'o2', 'oxygen']);
  const genericHrCol = findHeader(headers, ['hr', 'pulse', 'heart_rate', 'heartrate', 'bpm', 'pr']);
  const genericQCol = findHeader(headers, ['quality', 'q', 'valid', 'signal_quality']);

  const hasFinger = fingerSpo2Col !== -1;
  const hasWrist = wristSpo2Col !== -1;
  const hasGeneric = genericSpo2Col !== -1;

  if (!hasFinger && !hasWrist && !hasGeneric) {
    throw new Error(
      `Could not find an SpO2 column in CSV headers (${headers.join(', ')}). Expected "spo2_finger" or "spo2".`,
    );
  }

  const warnings: string[] = [];

  const extractSeries = (spo2Col: number, hrCol: number, qCol: number, applyQ: boolean) => {
    const entries: { sec: number; spo2: number | null; hr: number | null; q: number }[] = [];
    for (let i = 0; i < dataLines.length; i++) {
      const cells = parseCsvRow(dataLines[i]);
      let sec = i;
      if (secCol !== -1) {
        const parsedSec = Number((cells[secCol] || '').trim());
        if (Number.isFinite(parsedSec) && parsedSec >= 0) {
          sec = Math.round(parsedSec);
        }
      }
      const q = qCol !== -1 ? parseQuality(cells[qCol]) : 1;
      let spo2 = parseNumber(cells[spo2Col], SPO2_MIN, SPO2_MAX);
      const hr = hrCol !== -1 ? parseNumber(cells[hrCol], HR_MIN, HR_MAX) : null;
      if (applyQ && q < 1) {
        spo2 = null;
      }
      entries.push({ sec, spo2, hr, q: spo2 != null ? 1 : 0 });
    }

    // Deduplicate by second (keep last) and sort ascending like device.py
    const bySec = new Map<number, { spo2: number | null; hr: number | null; q: number }>();
    let maxSec = 0;
    for (const e of entries) {
      if (e.sec > MAX_ROWS) continue;
      bySec.set(e.sec, { spo2: e.spo2, hr: e.hr, q: e.q });
      if (e.sec > maxSec) maxSec = e.sec;
    }

    const len = Math.min(MAX_ROWS, maxSec + 1);
    const spo2Arr: (number | null)[] = new Array(len).fill(null);
    const hrArr: (number | null)[] = new Array(len).fill(null);
    const qArr: (number | null)[] = new Array(len).fill(0);
    let validCount = 0;

    for (const [s, v] of bySec.entries()) {
      if (s >= 0 && s < len) {
        spo2Arr[s] = v.spo2;
        hrArr[s] = v.hr;
        qArr[s] = v.q;
        if (v.spo2 != null) validCount++;
      }
    }

    return { spo2Arr, hrArr, qArr, validCount };
  };

  let sensorUsed: ParsedCsvResult['sensorUsed'];
  let chosen: ReturnType<typeof extractSeries>;

  if (hasFinger) {
    chosen = extractSeries(fingerSpo2Col, fingerHrCol, fingerQCol, fingerQCol !== -1);
    sensorUsed = 'finger';
    if (chosen.validCount === 0 && hasWrist) {
      const wristSeries = extractSeries(wristSpo2Col, wristHrCol, wristQCol, wristQCol !== -1);
      if (wristSeries.validCount > 0) {
        chosen = wristSeries;
        sensorUsed = 'wrist';
        warnings.push('No valid finger SpO2 samples found; displaying wrist sensor instead.');
      }
    }
  } else if (hasWrist) {
    chosen = extractSeries(wristSpo2Col, wristHrCol, wristQCol, wristQCol !== -1);
    sensorUsed = 'wrist';
    warnings.push('Finger sensor column not found; displaying wrist sensor.');
  } else {
    chosen = extractSeries(genericSpo2Col, genericHrCol, genericQCol, genericQCol !== -1);
    sensorUsed = 'generic';
  }

  if (chosen.validCount === 0) {
    warnings.push('No valid SpO2 readings (50-100%) were found in this CSV.');
  }
  if (sensorUsed !== 'generic') {
    // Bench tests: the sensor's own (Maxim) SpO2 read 2.2% high and hid real drops (Dec 2026).
    warnings.push(
      "SpO2 shown is the sensor's own algorithm, not calibrated, so drops and ODI may be too low. " +
        "Use 'Analyze device night (AI)' for calibrated SpO2 and the AI result.",
    );
  }

  const stem = filename.replace(/\.[^.]+$/, '') || 'uploaded_csv';
  const recording: SgrRecording = {
    format: 'SGR',
    version: 1,
    recording_id: sensorUsed === 'generic' ? stem : `${stem}_${sensorUsed}`,
    source: {
      type: sensorUsed === 'generic' ? 'import_oximeter' : 'sleepguard_clip',
      device_id: null,
      fw: null,
      original_id: filename,
    },
    start_time: startTime,
    fs: 1,
    spo2: chosen.spo2Arr,
    hr: chosen.hrArr,
    quality: chosen.qArr,
  };

  return { recording, sensorUsed, warnings };
}

/**
 * Compute real descriptive statistics and 3% oxygen desaturation events directly
 * from any SGR v1 recording (CSV or JSON). These are trace-derived metrics, NOT AI AHI predictions.
 */
export function computeRecordingStats(recording: SgrRecording): RecordingStats {
  const spo2 = recording.spo2;
  const hr = recording.hr;
  const fs = recording.fs > 0 ? recording.fs : 1;
  const totalSeconds = spo2.length / fs;

  let validSpo2Count = 0;
  let sumSpo2 = 0;
  let nadirSpo2: number | null = null;
  let below90Count = 0;

  for (let i = 0; i < spo2.length; i++) {
    const v = spo2[i];
    if (typeof v === 'number' && Number.isFinite(v)) {
      validSpo2Count++;
      sumSpo2 += v;
      if (nadirSpo2 == null || v < nadirSpo2) nadirSpo2 = v;
      if (v < 90) below90Count++;
    }
  }

  let validHrCount = 0;
  let sumHr = 0;
  let hrMin: number | null = null;
  let hrMax: number | null = null;

  for (let i = 0; i < hr.length; i++) {
    const v = hr[i];
    if (typeof v === 'number' && Number.isFinite(v)) {
      validHrCount++;
      sumHr += v;
      if (hrMin == null || v < hrMin) hrMin = v;
      if (hrMax == null || v > hrMax) hrMax = v;
    }
  }

  const validSeconds = validSpo2Count / fs;
  const validHours = validSeconds / 3600;
  const validFraction = totalSeconds > 0 ? validSeconds / totalSeconds : 0;
  const meanSpo2 = validSpo2Count > 0 ? sumSpo2 / validSpo2Count : null;
  const t90Min = below90Count / fs / 60;
  const meanHr = validHrCount > 0 ? sumHr / validHrCount : null;

  // Detect >= 3% SpO2 drops relative to a rolling baseline over previous ~120 s (lasting >= 10 s).
  const desatEvents: RecordingStats['desatEvents'] = [];
  const win = Math.max(1, Math.round(120 * fs));
  const minDur = Math.max(1, Math.round(10 * fs));

  let inDrop = false;
  let dropStart = 0;
  let dropBaseline = 0;
  let dropNadir = 100;

  // Maintain quick baseline via sampled sliding max/90th percentile approx every 10 samples
  let baseline = meanSpo2 ?? 96;
  const stepBase = Math.max(1, Math.round(5 * fs));
  for (let i = 0; i < spo2.length; i++) {
    const v = spo2[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      if (inDrop) {
        const dur = i - dropStart;
        if (dur >= minDur) {
          desatEvents.push({
            start: Math.round(dropStart / fs),
            end: Math.round(i / fs),
            nadirSpo2: Math.round(dropNadir),
            dropPct: Number((dropBaseline - dropNadir).toFixed(1)),
          });
        }
        inDrop = false;
      }
      continue;
    }

    if (!inDrop && i % stepBase === 0) {
      const lo = Math.max(0, i - win);
      const sample: number[] = [];
      for (let j = lo; j < i; j += stepBase) {
        const sv = spo2[j];
        if (typeof sv === 'number' && Number.isFinite(sv)) sample.push(sv);
      }
      if (sample.length >= 3) {
        sample.sort((a, b) => a - b);
        baseline = sample[Math.floor(sample.length * 0.8)];
      } else {
        baseline = Math.max(baseline, v);
      }
    }

    if (!inDrop) {
      if (baseline - v >= 3) {
        inDrop = true;
        dropStart = i;
        dropBaseline = baseline;
        dropNadir = v;
      }
    } else {
      if (v < dropNadir) dropNadir = v;
      if (dropBaseline - v <= 1.5 || i === spo2.length - 1) {
        const dur = i - dropStart;
        if (dur >= minDur) {
          desatEvents.push({
            start: Math.round(dropStart / fs),
            end: Math.round(i / fs),
            nadirSpo2: Math.round(dropNadir),
            dropPct: Number((dropBaseline - dropNadir).toFixed(1)),
          });
        }
        inDrop = false;
      }
    }
  }

  const odi3 = validHours >= 0.05 ? desatEvents.length / validHours : null;

  return {
    totalSeconds,
    validSeconds,
    validHours,
    validFraction,
    meanSpo2,
    nadirSpo2: nadirSpo2 != null ? Math.round(nadirSpo2) : null,
    t90Min,
    meanHr,
    hrMin: hrMin != null ? Math.round(hrMin) : null,
    hrMax: hrMax != null ? Math.round(hrMax) : null,
    odi3,
    desatEvents,
  };
}
