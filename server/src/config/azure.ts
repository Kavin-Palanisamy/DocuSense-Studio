import dotenv from 'dotenv';

dotenv.config();

export interface AzureConfig {
  endpoint: string;
  apiKey: string;
  apiVersion: string;
  configured: boolean;
}

export function getAzureConfig(): AzureConfig {
  const endpoint = (process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY || '').trim();
  const apiVersion = (process.env.AZURE_DOCUMENT_INTELLIGENCE_API_VERSION || '2024-11-30').trim();

  const configured = Boolean(endpoint && apiKey && endpoint.startsWith('https://'));

  return {
    endpoint,
    apiKey,
    apiVersion,
    configured,
  };
}
