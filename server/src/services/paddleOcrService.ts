import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { persistScanToDatabase, STORAGE_DOCUMENTS_DIR } from './historyService.js';

const PADDLE_MODEL_DIR = path.resolve(
  process.env.PADDLE_MODEL_DIR || 'C:\\Users\\kavin\\.gemini\\antigravity\\scratch\\paddleocr-model'
);
const PYTHON_EXE = path.resolve(
  process.env.PADDLE_PYTHON_EXE || path.join(PADDLE_MODEL_DIR, '.venv', 'Scripts', 'python.exe')
);
const ENGINE_SCRIPT = path.join(PADDLE_MODEL_DIR, 'run_document_intelligence_optimized.py');
const TEMP_UPLOAD_DIR = path.join(PADDLE_MODEL_DIR, 'outputs', 'api_temp_uploads');
const API_ARTIFACTS_DIR = path.join(PADDLE_MODEL_DIR, 'outputs', 'api_runs');
const PROCESS_TIMEOUT_MS = Number(process.env.PROCESS_TIMEOUT_MS || 240_000);

export interface LocalAnalysisJob {
  jobId: string;
  userId?: string;
  modelId: string;
  status: 'running' | 'succeeded' | 'failed';
  createdAt: number;
  persisted?: boolean;
  result?: Record<string, unknown>;
  error?: string;
}

const jobs = new Map<string, LocalAnalysisJob>();
let isProcessing = false;

export function isPaddleOcrAvailable(): boolean {
  return fs.existsSync(PYTHON_EXE) && fs.existsSync(ENGINE_SCRIPT);
}

/** Validate image or PDF magic bytes to prevent spoofed extensions. */
export function detectFileTypeFromSignature(buf: Buffer): string | null {
  if (buf.length < 5) return null;
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return '.pdf';
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  // BMP: 42 4D
  if (buf[0] === 0x42 && buf[1] === 0x4d) return '.bmp';
  // TIFF: II*\0 or MM\0*
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return '.tiff';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

function readJsonSafe(filePath: string): unknown {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

export function assembleLocalResultPayload(runDir: string, modelId: string): Record<string, unknown> {
  const ocrResults = readJsonSafe(path.join(runDir, 'ocr_results.json'));
  const extractedBill = readJsonSafe(path.join(runDir, 'extracted_bill.json'));
  const categoryExtraction = readJsonSafe(path.join(runDir, 'category_extraction.json'));
  const fieldEvidence = readJsonSafe(path.join(runDir, 'field_evidence.json'));
  const financialValidation = readJsonSafe(path.join(runDir, 'financial_validation.json'));
  const processingMetrics = readJsonSafe(path.join(runDir, 'processing_metrics.json'));
  const tableResults = readJsonSafe(path.join(runDir, 'table_results.json'));

  return {
    engine: 'paddleocr-local-optimized',
    modelId,
    ocrResults,
    extractedBill,
    categoryExtraction,
    fieldEvidence,
    financialValidation,
    processingMetrics,
    tableResults,
  };
}

export function startLocalAnalysisJob(params: {
  userId?: string;
  fileBuffer: Buffer;
  verifiedExt: string;
  modelId: string;
  originalFilename: string;
  mimeType: string;
}): LocalAnalysisJob {
  if (!isPaddleOcrAvailable()) {
    throw new Error('Local PaddleOCR Python environment is not available.');
  }
  if (isProcessing) {
    throw new Error('Engine is busy processing another document. Please wait and retry.');
  }

  const jobId = crypto.randomUUID();
  const fileHash = crypto.createHash('sha256').update(params.fileBuffer).digest('hex');
  const job: LocalAnalysisJob = {
    jobId,
    userId: params.userId,
    modelId: params.modelId,
    status: 'running',
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);

  fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(API_ARTIFACTS_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_DOCUMENTS_DIR, { recursive: true });

  const storedFilename = `${fileHash.slice(0, 16)}_${jobId}${params.verifiedExt}`;
  const storedFilePath = path.join(STORAGE_DOCUMENTS_DIR, storedFilename);
  fs.writeFileSync(storedFilePath, params.fileBuffer);

  const tempFilePath = path.join(TEMP_UPLOAD_DIR, `${jobId}${params.verifiedExt}`);
  fs.writeFileSync(tempFilePath, params.fileBuffer);

  isProcessing = true;

  const child = spawn(
    PYTHON_EXE,
    [ENGINE_SCRIPT, '--input', tempFilePath, '--output-root', API_ARTIFACTS_DIR],
    {
      cwd: PADDLE_MODEL_DIR,
      windowsHide: true,
    }
  );

  let stdout = '';
  let stderr = '';
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
  }, PROCESS_TIMEOUT_MS);

  child.stdout.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf-8');
  });
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf-8');
  });

  child.on('close', async (code) => {
    clearTimeout(timer);
    isProcessing = false;
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    } catch {
      // Ignore cleanup errors
    }

    if (timedOut) {
      job.status = 'failed';
      job.error = 'Local PaddleOCR processing timed out.';
      return;
    }

    if (code !== 0) {
      job.status = 'failed';
      job.error = `PaddleOCR process exited with code ${code}: ${stderr.trim() || 'Unknown error'}`;
      return;
    }

    const match = stdout.match(/SUCCESS:\s*Output saved to\s+(.+)/);
    if (!match) {
      job.status = 'failed';
      job.error = 'Could not locate output artifacts directory from PaddleOCR engine.';
      return;
    }

    const relOrAbs = match[1].trim();
    const runDir = path.isAbsolute(relOrAbs) ? relOrAbs : path.join(PADDLE_MODEL_DIR, relOrAbs);

    const resultPayload = assembleLocalResultPayload(runDir, params.modelId);

    try {
      job.persisted = await persistScanToDatabase({
        jobId,
        modelId: params.modelId,
        originalFilename: params.originalFilename,
        mimeType: params.mimeType,
        fileSizeBytes: params.fileBuffer.length,
        fileHash,
        storedFilename,
        result: resultPayload,
        userId: params.userId,
      });
    } catch {
      job.persisted = false;
    }

    job.status = 'succeeded';
    job.result = resultPayload;
  });

  child.on('error', (err) => {
    clearTimeout(timer);
    isProcessing = false;
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
    } catch {
      // Ignore cleanup errors
    }
    job.status = 'failed';
    job.error = `Failed to launch PaddleOCR process: ${err.message}`;
  });

  return job;
}

export function getLocalAnalysisJob(jobId: string): LocalAnalysisJob | null {
  return jobs.get(jobId) ?? null;
}
