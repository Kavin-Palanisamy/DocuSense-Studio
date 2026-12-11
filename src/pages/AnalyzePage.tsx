import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Dropdown,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Option,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowUpload24Regular,
  ChevronLeft20Regular,
  ChevronRight20Regular,
  Delete20Regular,
  Play20Regular,
  ZoomIn20Regular,
  ZoomOut20Regular,
} from '@fluentui/react-icons';
import { ACCEPTED_MIME_TYPES, ANALYZERS } from '../data/analyzers';
import type { AnalysisResult, AnalyzerId, UploadedDocument } from '../types/document';
import {
  mapLocalResultToAnalysisResult,
  pollDocumentAnalysis,
  submitDocumentAnalysis,
} from '../services/analyzeApi';
import { ResultsPanel } from '../components/Analysis/ResultsPanel';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    height: 'calc(100vh - 90px)',
    padding: '16px 20px',
    gap: '14px',
    '@media (max-width: 900px)': {
      height: 'auto',
    },
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px',
    backgroundColor: tokens.colorNeutralBackground1,
    padding: '12px 16px',
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  toolbarLeft: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  workspace: {
    display: 'grid',
    gridTemplateColumns: '1.1fr 0.9fr',
    gap: '16px',
    flex: 1,
    minHeight: 0,
    '@media (max-width: 960px)': {
      gridTemplateColumns: '1fr',
    },
  },
  previewPanel: {
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
    minHeight: '420px',
  },
  previewHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 16px',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    gap: '8px',
    flexWrap: 'wrap',
  },
  previewBody: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    backgroundColor: tokens.colorNeutralBackground3,
    overflow: 'auto',
  },
  dropzone: {
    width: '100%',
    maxWidth: '460px',
    border: `2px dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '36px 24px',
    textAlign: 'center',
    backgroundColor: tokens.colorNeutralBackground1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
    cursor: 'pointer',
    transition: 'border-color 0.15s ease',
  },
  dropzoneActive: {
    border: `2px dashed ${tokens.colorBrandStroke1}`,
    backgroundColor: '#F3F8FE',
  },
});

export const AnalyzePage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const location = useLocation();
  const { analyzerId } = useParams<{ analyzerId: string }>();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeAnalyzer =
    ANALYZERS.find((a) => a.id === analyzerId) ?? ANALYZERS[1];

  const [doc, setDoc] = useState<UploadedDocument | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pageNumber, setPageNumber] = useState(1);
  const [result, setResult] = useState<AnalysisResult>({
    status: 'idle',
    modelId: activeAnalyzer.id,
  });

  useEffect(() => {
    setResult((prev) => ({
      ...prev,
      modelId: activeAnalyzer.id,
      status: prev.status === 'unconnected' ? 'idle' : prev.status,
    }));
  }, [activeAnalyzer.id]);

  useEffect(() => {
    const historyScanId = (location.state as { historyScanId?: string } | null)?.historyScanId;
    if (!historyScanId) return;
    fetch(`/api/history/${encodeURIComponent(historyScanId)}`)
      .then((r) => r.json())
      .then((data) => {
        const scan = data.scan;
        if (!scan) return;
        const mime = scan.document?.mimeType || '';
        const isPdf = mime === 'application/pdf';
        setDoc({
          file: new File([], scan.document.originalFilename, { type: mime }),
          name: scan.document.originalFilename,
          size: scan.document.fileSizeBytes,
          type: mime,
          previewUrl: `/api/history/${encodeURIComponent(historyScanId)}/file`,
          isPdf,
          isImage: !isPdf,
        });
        if (scan.rawResultJson) {
          setResult(mapLocalResultToAnalysisResult(activeAnalyzer.id, scan.rawResultJson));
        }
      })
      .catch(() => {});
  }, [location.state, activeAnalyzer.id]);

  useEffect(() => {
    return () => {
      if (doc?.previewUrl && doc.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(doc.previewUrl);
      }
    };
  }, [doc]);

  const handleFile = (file: File) => {
    setUploadError(null);
    if (file.size === 0) {
      setUploadError(`File "${file.name}" is empty (0 bytes).`);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setUploadError(`File "${file.name}" exceeds the 20 MB upload limit.`);
      return;
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');

    if (!ACCEPTED_MIME_TYPES.includes(file.type) && !isPdf && !isImage) {
      setUploadError(
        `Unsupported file format "${file.name}". Supported: PDF, PNG, JPEG, WEBP, TIFF, BMP.`
      );
      return;
    }

    if (doc?.previewUrl && doc.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(doc.previewUrl);
    }

    const previewUrl = URL.createObjectURL(file);
    setDoc({
      file,
      name: file.name,
      size: file.size,
      type: file.type,
      previewUrl,
      isPdf,
      isImage,
    });
    setZoom(1);
    setPageNumber(1);
    setResult({ status: 'idle', modelId: activeAnalyzer.id });
  };

  const handleRunAnalysis = async () => {
    if (!doc) return;
    setResult({ status: 'analyzing', modelId: activeAnalyzer.id });

    try {
      const { jobId } = await submitDocumentAnalysis(doc.file, activeAnalyzer.id);

      const maxAttempts = 120;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const poll = await pollDocumentAnalysis(jobId);

        if (poll.status === 'succeeded' && poll.result) {
          setResult(mapLocalResultToAnalysisResult(activeAnalyzer.id, poll.result));
          return;
        }

        if (poll.status === 'failed') {
          setResult({
            status: 'failed',
            modelId: activeAnalyzer.id,
            errorMessage: poll.error || 'Local PaddleOCR document analysis failed.',
          });
          return;
        }

        const waitMs = (poll.retryAfterSeconds ?? 2) * 1000;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      setResult({
        status: 'failed',
        modelId: activeAnalyzer.id,
        errorMessage: 'Polling timed out while waiting for local PaddleOCR engine.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to analyze document.';
      const isUnconfigured = message.toLowerCase().includes('not configured');
      setResult({
        status: isUnconfigured ? 'unconnected' : 'failed',
        modelId: activeAnalyzer.id,
        errorMessage: message,
      });
    }
  };

  const handleClearDoc = () => {
    if (doc?.previewUrl) {
      URL.revokeObjectURL(doc.previewUrl);
    }
    setDoc(null);
    setUploadError(null);
    setResult({ status: 'idle', modelId: activeAnalyzer.id });
  };

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Text weight="semibold" size={400}>
            Analyzer:
          </Text>
          <Dropdown
            value={activeAnalyzer.name}
            selectedOptions={[activeAnalyzer.id]}
            onOptionSelect={(_, data) => {
              if (data.optionValue) {
                navigate(`/analyze/${data.optionValue as AnalyzerId}`);
              }
            }}
            style={{ minWidth: '240px' }}
          >
            {ANALYZERS.map((a) => (
              <Option key={a.id} value={a.id}>
                {a.name}
              </Option>
            ))}
          </Dropdown>
          <Badge appearance="tint" color="informative">
            {activeAnalyzer.category}
          </Badge>
          {activeAnalyzer.requiresVerification && (
            <Badge appearance="outline" color="warning">
              Requires Verification
            </Badge>
          )}
        </div>

        <Button
          appearance="primary"
          icon={<Play20Regular />}
          disabled={!doc || result.status === 'analyzing'}
          onClick={handleRunAnalysis}
        >
          Run Analysis
        </Button>
      </div>

      {uploadError && (
        <MessageBar intent="error">
          <MessageBarBody>{uploadError}</MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.workspace}>
        {/* Left Pane: Upload & Document Preview */}
        <div className={styles.previewPanel}>
          <div className={styles.previewHeader}>
            <Text weight="semibold" size={400}>
              {doc ? doc.name : 'Document Preview'}
            </Text>
            {doc && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Button
                  appearance="subtle"
                  size="small"
                  icon={<ChevronLeft20Regular />}
                  disabled={pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                />
                <Text size={200}>
                  Page {pageNumber}
                  {typeof result.processingMetrics?.page_count === 'number'
                    ? ` of ${result.processingMetrics.page_count}`
                    : ''}
                </Text>
                <Button
                  appearance="subtle"
                  size="small"
                  icon={<ChevronRight20Regular />}
                  disabled={
                    typeof result.processingMetrics?.page_count === 'number' &&
                    pageNumber >= result.processingMetrics.page_count
                  }
                  onClick={() => setPageNumber((p) => p + 1)}
                  aria-label="Next page"
                />
                {doc.isImage && (
                  <>
                    <Button
                      appearance="subtle"
                      size="small"
                      icon={<ZoomOut20Regular />}
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                      aria-label="Zoom out"
                    />
                    <Text size={200}>{Math.round(zoom * 100)}%</Text>
                    <Button
                      appearance="subtle"
                      size="small"
                      icon={<ZoomIn20Regular />}
                      onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                      aria-label="Zoom in"
                    />
                  </>
                )}
                <Button
                  appearance="subtle"
                  size="small"
                  icon={<Delete20Regular />}
                  onClick={handleClearDoc}
                  aria-label="Remove document"
                />
              </div>
            )}
          </div>

          <div className={styles.previewBody}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.tiff,.bmp"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />

            {!doc ? (
              <div
                className={`${styles.dropzone} ${isDragging ? styles.dropzoneActive : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFile(file);
                }}
              >
                <ArrowUpload24Regular primaryFill={tokens.colorBrandForeground1} />
                <Text weight="semibold" size={400}>
                  Drag and drop a document here, or browse
                </Text>
                <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                  Supported formats: PDF (up to 10 pages), PNG, JPEG, WEBP, TIFF, BMP
                </Text>
                <Button appearance="outline" size="small">
                  Browse files
                </Button>
              </div>
            ) : doc.isImage ? (
              <img
                src={doc.previewUrl}
                alt={doc.name}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  transform: `scale(${zoom})`,
                  transformOrigin: 'center center',
                  transition: 'transform 0.15s ease',
                  borderRadius: tokens.borderRadiusMedium,
                  boxShadow: tokens.shadow8,
                }}
              />
            ) : doc.isPdf ? (
              <iframe
                key={`${doc.previewUrl}#page=${pageNumber}`}
                src={`${doc.previewUrl}#page=${pageNumber}`}
                title={doc.name}
                style={{
                  width: '100%',
                  height: '100%',
                  minHeight: '460px',
                  border: 'none',
                  borderRadius: tokens.borderRadiusMedium,
                }}
              />
            ) : (
              <Text>Preview not available for this file type.</Text>
            )}
          </div>
        </div>

        {/* Right Pane: Results */}
        <ResultsPanel result={result} hasDocument={Boolean(doc)} />
      </div>
    </div>
  );
};
