import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, makeStyles, MessageBar, MessageBarBody, MessageBarTitle, Text, tokens } from '@fluentui/react-components';
import { usePwa } from '../context/PwaContext';
import { useSpend } from '../context/SpendContext';
import {
  mapLocalResultToAnalysisResult,
  pollDocumentAnalysis,
  submitDocumentAnalysis,
} from '../services/analyzeApi';
import { computeFileSha256 } from '../services/duplicateDetection';
import {
  createRotatedImageFile,
  getNextRotation,
  type RotationDegrees,
} from '../services/imageCapture';
import type { AnalysisResult, UploadedDocument } from '../types/document';
import type { ExpenseRecord } from '../types/expense';
import { CameraCapturePreview } from '../components/Spend/CameraCapturePreview';
import { ExpenseReview } from '../components/Spend/ExpenseReview';
import { ReceiptUpload, type ReceiptUploadHandle } from '../components/Spend/ReceiptUpload';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  savedActions: {
    display: 'flex',
    gap: '8px',
    marginTop: '8px',
    flexWrap: 'wrap',
  },
  errorActions: {
    display: 'flex',
    gap: '8px',
    marginTop: '8px',
    flexWrap: 'wrap',
  },
});

function formatOcrErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Failed to process uploaded document.';
  const lower = raw.toLowerCase();
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('authentication')) {
    return 'Your session has expired. Please sign in again to analyze this receipt.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  ) {
    return 'Network connection was interrupted while uploading or checking OCR status. Your receipt is still selected — check your connection and try again.';
  }
  return raw;
}

export const AddExpensePage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const uploadRef = useRef<ReceiptUploadHandle>(null);
  const { expenses, categories, settings, addExpense } = useSpend();
  const { setOperationInProgress } = usePwa();

  // originalDoc holds the untouched file from camera/gallery; doc holds the active (possibly rotated) file
  const [originalDoc, setOriginalDoc] = useState<UploadedDocument | null>(null);
  const [doc, setDoc] = useState<UploadedDocument | null>(null);
  const [captureSource, setCaptureSource] = useState<'camera' | 'device'>('device');
  const [rotation, setRotation] = useState<RotationDegrees>(0);
  const [rotating, setRotating] = useState(false);
  const [awaitingCaptureConfirm, setAwaitingCaptureConfirm] = useState(false);

  const [imageHash, setImageHash] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [savedExpense, setSavedExpense] = useState<ExpenseRecord | null>(null);

  const activeUrlsRef = useRef<Set<string>>(new Set());

  const trackUrl = (url: string) => {
    activeUrlsRef.current.add(url);
  };

  const revokeUrl = (url?: string | null) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    activeUrlsRef.current.delete(url);
  };

  useEffect(() => {
    setOperationInProgress(analyzing);
    return () => setOperationInProgress(false);
  }, [analyzing, setOperationInProgress]);

  useEffect(() => {
    const urls = activeUrlsRef.current;
    return () => {
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
      urls.clear();
    };
  }, []);

  const runOcrForUpload = async (uploaded: UploadedDocument) => {
    setAwaitingCaptureConfirm(false);
    setResult(null);
    setOcrError(null);
    setSavedExpense(null);
    setAnalyzing(true);

    try {
      const hashPromise = computeFileSha256(uploaded.file);
      const { jobId } = await submitDocumentAnalysis(uploaded.file, 'prebuilt-invoice');

      let finalResult: Record<string, unknown> | undefined;
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const poll = await pollDocumentAnalysis(jobId);
        if (poll.status === 'succeeded' && poll.result) {
          finalResult = poll.result;
          break;
        }
        if (poll.status === 'failed') {
          throw new Error(poll.error || 'Document analysis failed.');
        }
      }

      if (!finalResult) {
        throw new Error('Document analysis timed out while waiting for PaddleOCR.');
      }

      const [mapped, hash] = await Promise.all([
        Promise.resolve(mapLocalResultToAnalysisResult('prebuilt-invoice', finalResult)),
        hashPromise,
      ]);
      setImageHash(hash);
      setResult(mapped);
    } catch (err) {
      setOcrError(formatOcrErrorMessage(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileSelected = (uploaded: UploadedDocument, source: 'camera' | 'device') => {
    // Revoke previous object URLs before replacing
    if (doc?.previewUrl && doc.previewUrl !== uploaded.previewUrl) {
      revokeUrl(doc.previewUrl);
    }
    if (originalDoc?.previewUrl && originalDoc.previewUrl !== uploaded.previewUrl) {
      revokeUrl(originalDoc.previewUrl);
    }

    trackUrl(uploaded.previewUrl);
    setOriginalDoc(uploaded);
    setDoc(uploaded);
    setCaptureSource(source);
    setRotation(0);
    setResult(null);
    setOcrError(null);
    setImageHash(null);
    setSavedExpense(null);

    if (uploaded.isPdf) {
      // Preserve immediate OCR flow for PDFs
      void runOcrForUpload(uploaded);
    } else {
      // Images from camera or gallery always show inspection preview before OCR submission
      setAwaitingCaptureConfirm(true);
    }
  };

  const handleRotate = async () => {
    if (!originalDoc || rotating) return;
    const nextDegrees = getNextRotation(rotation);
    setRotating(true);
    setOcrError(null);
    try {
      if (nextDegrees === 0) {
        if (doc && doc.previewUrl !== originalDoc.previewUrl) {
          revokeUrl(doc.previewUrl);
        }
        setDoc(originalDoc);
        setRotation(0);
      } else {
        const rotatedFile = await createRotatedImageFile(
          originalDoc.file,
          nextDegrees,
          originalDoc.type
        );
        const nextUrl = URL.createObjectURL(rotatedFile);
        trackUrl(nextUrl);
        if (doc && doc.previewUrl !== originalDoc.previewUrl) {
          revokeUrl(doc.previewUrl);
        }
        setDoc({
          file: rotatedFile,
          name: rotatedFile.name,
          size: rotatedFile.size,
          type: rotatedFile.type,
          previewUrl: nextUrl,
          isPdf: false,
          isImage: true,
        });
        setRotation(nextDegrees);
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Failed to rotate image.');
    } finally {
      setRotating(false);
    }
  };

  const handleRetake = () => {
    if (captureSource === 'camera') {
      uploadRef.current?.openCameraPicker();
    } else {
      uploadRef.current?.openDevicePicker();
    }
  };

  const handleRemove = () => {
    if (doc?.previewUrl) revokeUrl(doc.previewUrl);
    if (originalDoc?.previewUrl) revokeUrl(originalDoc.previewUrl);
    setOriginalDoc(null);
    setDoc(null);
    setRotation(0);
    setAwaitingCaptureConfirm(false);
    setResult(null);
    setOcrError(null);
    setImageHash(null);
    setSavedExpense(null);
  };

  const handleConfirmSave = async (record: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>) => {
    const saved = await addExpense(record);
    setSavedExpense(saved);
  };

  return (
    <div className={styles.page}>
      <div>
        <Text size={600} weight="semibold" block>
          Add Expense
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
          Capture a photo or upload a bill or receipt. PaddleOCR will extract the merchant, date, category, and total for your confirmation.
        </Text>
      </div>

      {savedExpense && (
        <MessageBar intent="success">
          <MessageBarBody>
            <MessageBarTitle>Expense Saved</MessageBarTitle>
            Confirmed expense for <strong>{savedExpense.merchant}</strong> has been added to your spending history.
            <div className={styles.savedActions}>
              <Button size="small" appearance="primary" onClick={() => navigate('/overview')}>
                Back to Overview
              </Button>
              <Button size="small" appearance="outline" onClick={() => navigate('/transactions')}>
                View Transactions
              </Button>
              <Button size="small" appearance="subtle" onClick={handleRemove}>
                Scan Another Bill
              </Button>
            </div>
          </MessageBarBody>
        </MessageBar>
      )}

      {ocrError && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>
            <MessageBarTitle>OCR Processing Error</MessageBarTitle>
            {ocrError}
            {doc && !analyzing && (
              <div className={styles.errorActions}>
                <Button size="small" appearance="primary" onClick={() => void runOcrForUpload(doc)}>
                  Retry Analysis
                </Button>
                {doc.isImage && (
                  <Button
                    size="small"
                    appearance="outline"
                    onClick={() => {
                      setOcrError(null);
                      setAwaitingCaptureConfirm(true);
                    }}
                  >
                    Back to Preview
                  </Button>
                )}
              </div>
            )}
          </MessageBarBody>
        </MessageBar>
      )}

      <ReceiptUpload
        ref={uploadRef}
        doc={doc}
        analyzing={analyzing}
        hideLoadedBar={awaitingCaptureConfirm}
        onFileSelected={handleFileSelected}
        onRemove={handleRemove}
      />

      {doc && doc.isImage && awaitingCaptureConfirm && !analyzing && !result && (
        <CameraCapturePreview
          previewUrl={doc.previewUrl}
          filename={doc.name}
          fileSizeBytes={doc.size}
          rotation={rotation}
          rotating={rotating}
          captureSource={captureSource}
          onRetake={handleRetake}
          onRotate={() => void handleRotate()}
          onRemove={handleRemove}
          onContinue={() => void runOcrForUpload(doc)}
        />
      )}

      {doc && result && !savedExpense && (
        <ExpenseReview
          doc={doc}
          result={result}
          imageHash={imageHash}
          categories={categories}
          existingExpenses={expenses}
          defaultCurrency={settings.preferredCurrency}
          merchantCategoryOverrides={settings.merchantCategoryOverrides}
          onConfirmSave={handleConfirmSave}
        />
      )}
    </div>
  );
};
