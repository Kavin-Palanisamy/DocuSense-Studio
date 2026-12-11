import crypto from 'crypto';
import { getAzureConfig } from '../config/azure.js';

export const ALLOWED_PREBUILT_MODELS = [
  'prebuilt-read',
  'prebuilt-layout',
  'prebuilt-invoice',
  'prebuilt-receipt',
  'prebuilt-document',
  'prebuilt-idDocument',
  'prebuilt-tax.us.w2',
  'prebuilt-mortgage.us.1003',
] as const;

export type AllowedModelId = (typeof ALLOWED_PREBUILT_MODELS)[number];

export interface AnalysisJob {
  jobId: string;
  modelId: string;
  status: 'running' | 'succeeded' | 'failed';
  operationLocation: string;
  createdAt: number;
  retryAfterSeconds?: number;
  result?: unknown;
  error?: string;
}

const jobs = new Map<string, AnalysisJob>();
const JOB_TIMEOUT_MS = 120_000;

export function isAllowedModel(modelId: string): modelId is AllowedModelId {
  return (ALLOWED_PREBUILT_MODELS as readonly string[]).includes(modelId);
}

export async function submitAnalysis(
  fileBuffer: Buffer,
  mimeType: string,
  modelId: AllowedModelId
): Promise<AnalysisJob> {
  const config = getAzureConfig();
  if (!config.configured) {
    throw new Error(
      'Azure Document Intelligence is not configured. Set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and AZURE_DOCUMENT_INTELLIGENCE_KEY in server/.env.'
    );
  }

  const url = `${config.endpoint}/documentintelligence/documentModels/${encodeURIComponent(
    modelId
  )}:analyze?api-version=${encodeURIComponent(config.apiVersion)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': config.apiKey,
      'Content-Type': mimeType || 'application/octet-stream',
    },
    body: new Uint8Array(fileBuffer),
  });

  if (response.status !== 202) {
    const errText = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new Error('Azure authentication failed: invalid API key or insufficient permissions.');
    }
    if (response.status === 404) {
      throw new Error(`Azure endpoint or model "${modelId}" not found (404).`);
    }
    if (response.status === 429) {
      throw new Error('Azure rate limit exceeded (429). Please retry shortly.');
    }
    throw new Error(`Azure analyze request failed (${response.status}): ${errText || response.statusText}`);
  }

  const operationLocation = response.headers.get('operation-location');
  if (!operationLocation) {
    throw new Error('Azure did not return an Operation-Location header.');
  }

  const jobId = crypto.randomUUID();
  const job: AnalysisJob = {
    jobId,
    modelId,
    status: 'running',
    operationLocation,
    createdAt: Date.now(),
  };

  jobs.set(jobId, job);
  return job;
}

export async function pollAnalysisJob(jobId: string): Promise<AnalysisJob | null> {
  const job = jobs.get(jobId);
  if (!job) return null;

  if (job.status === 'succeeded' || job.status === 'failed') {
    return job;
  }

  if (Date.now() - job.createdAt > JOB_TIMEOUT_MS) {
    job.status = 'failed';
    job.error = 'Azure polling timed out after 120 seconds.';
    return job;
  }

  const config = getAzureConfig();
  if (!config.configured) {
    job.status = 'failed';
    job.error = 'Azure configuration missing.';
    return job;
  }

  const response = await fetch(job.operationLocation, {
    method: 'GET',
    headers: {
      'Ocp-Apim-Subscription-Key': config.apiKey,
    },
  });

  if (!response.ok) {
    job.status = 'failed';
    job.error = `Azure polling failed (${response.status}): ${response.statusText}`;
    return job;
  }

  const retryAfterHeader = response.headers.get('retry-after');
  if (retryAfterHeader) {
    const parsed = Number(retryAfterHeader);
    if (!Number.isNaN(parsed)) {
      job.retryAfterSeconds = parsed;
    }
  }

  const data = (await response.json()) as {
    status?: string;
    analyzeResult?: unknown;
    error?: { message?: string };
  };

  if (data.status === 'succeeded') {
    job.status = 'succeeded';
    job.result = data;
  } else if (data.status === 'failed') {
    job.status = 'failed';
    job.error = data.error?.message || 'Azure document analysis failed.';
  } else {
    job.status = 'running';
  }

  return job;
}
