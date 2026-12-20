import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Button, makeStyles, MessageBar, MessageBarBody, Spinner, Text, tokens } from '@fluentui/react-components';
import {
  ArrowUpload24Regular,
  Camera24Regular,
  Delete20Regular,
  DocumentPdf24Regular,
  FolderOpen24Regular,
} from '@fluentui/react-icons';
import {
  ACCEPTED_RECEIPT_EXTS,
  detectCameraCaptureHintSupport,
  validateReceiptFile,
} from '../../services/imageCapture';
import type { UploadedDocument } from '../../types/document';

const DEVICE_ACCEPT = [
  ...ACCEPTED_RECEIPT_EXTS,
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/tiff',
  'application/pdf',
].join(',');

const useStyles = makeStyles({
  mobileActionsCard: {
    display: 'none',
    '@media (max-width: 768px)': {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      backgroundColor: tokens.colorNeutralBackground1,
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      borderRadius: tokens.borderRadiusLarge,
      padding: '18px 16px',
    },
  },
  mobilePrimaryBtn: {
    minHeight: '52px',
    width: '100%',
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  mobileSecondaryBtn: {
    minHeight: '52px',
    width: '100%',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  desktopDropzone: {
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    padding: '40px 24px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    gap: '12px',
    cursor: 'pointer',
    transition: 'border-color 0.15s ease, background-color 0.15s ease',
    '@media (max-width: 768px)': {
      display: 'none',
    },
  },
  dropzoneActive: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  desktopBtnRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '10px',
    flexWrap: 'wrap',
    marginTop: '4px',
  },
  loadedBar: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '14px 18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  loadedActions: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
    '@media (max-width: 768px)': {
      width: '100%',
    },
  },
  loadedActionBtn: {
    '@media (max-width: 768px)': {
      minHeight: '44px',
      flex: 1,
    },
  },
});

export interface ReceiptUploadHandle {
  openCameraPicker: () => void;
  openDevicePicker: () => void;
}

interface ReceiptUploadProps {
  doc: UploadedDocument | null;
  analyzing: boolean;
  hideLoadedBar?: boolean;
  onFileSelected: (doc: UploadedDocument, source: 'camera' | 'device') => void;
  onRemove: () => void;
}

export const ReceiptUpload = React.forwardRef<ReceiptUploadHandle, ReceiptUploadProps>(
  ({ doc, analyzing, hideLoadedBar = false, onFileSelected, onRemove }, ref) => {
    const styles = useStyles();
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const deviceInputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [captureCancelledNote, setCaptureCancelledNote] = useState<string | null>(null);

    const cameraHintSupported = useMemo(() => detectCameraCaptureHintSupport(), []);

    useEffect(() => {
      const camEl = cameraInputRef.current;
      const devEl = deviceInputRef.current;
      const onCamCancel = () => handleCancel('camera');
      const onDevCancel = () => handleCancel('device');
      camEl?.addEventListener('cancel', onCamCancel);
      devEl?.addEventListener('cancel', onDevCancel);
      return () => {
        camEl?.removeEventListener('cancel', onCamCancel);
        devEl?.removeEventListener('cancel', onDevCancel);
      };
    }, []);

    useImperativeHandle(ref, () => ({
      openCameraPicker: () => {
        setValidationError(null);
        setCaptureCancelledNote(null);
        cameraInputRef.current?.click();
      },
      openDevicePicker: () => {
        setValidationError(null);
        setCaptureCancelledNote(null);
        deviceInputRef.current?.click();
      },
    }));

    const handleFile = (file: File, source: 'camera' | 'device') => {
      setValidationError(null);
      setCaptureCancelledNote(null);

      const validation = validateReceiptFile(file);
      if (!validation.valid) {
        setValidationError(validation.error || 'Invalid receipt file.');
        return;
      }

      onFileSelected(
        {
          file,
          name: file.name || (source === 'camera' ? 'captured-receipt.jpg' : 'receipt'),
          size: file.size,
          type: validation.normalizedMimeType,
          previewUrl: URL.createObjectURL(file),
          isPdf: validation.isPdf,
          isImage: validation.isImage,
        },
        source
      );
    };

    const handleCancel = (source: 'camera' | 'device') => {
      setValidationError(null);
      setCaptureCancelledNote(
        source === 'camera'
          ? 'Camera capture cancelled. No changes were made.'
          : 'File selection cancelled.'
      );
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Dedicated camera capture input (rear camera on mobile) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Take photo of bill or receipt"
          data-testid="camera-capture-input"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f, 'camera');
            else handleCancel('camera');
            e.target.value = '';
          }}
        />

        {/* Dedicated device gallery & PDF picker */}
        <input
          ref={deviceInputRef}
          type="file"
          accept={DEVICE_ACCEPT}
          aria-label="Upload receipt or PDF from device"
          data-testid="device-upload-input"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f, 'device');
            else handleCancel('device');
            e.target.value = '';
          }}
        />

        {validationError && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{validationError}</MessageBarBody>
          </MessageBar>
        )}

        {captureCancelledNote && !validationError && (
          <MessageBar intent="info">
            <MessageBarBody>{captureCancelledNote}</MessageBarBody>
          </MessageBar>
        )}

        {!doc ? (
          <>
            {/* Mobile-first two-action capture panel */}
            <div className={styles.mobileActionsCard} data-testid="mobile-upload-actions">
              <div>
                <Text weight="semibold" size={400} block>
                  Capture or Upload Receipt
                </Text>
                <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                  Take a clear photo of your bill or pick an image or PDF from your device.
                </Text>
              </div>

              <Button
                appearance="primary"
                size="large"
                icon={<Camera24Regular />}
                className={styles.mobilePrimaryBtn}
                onClick={() => {
                  setValidationError(null);
                  setCaptureCancelledNote(null);
                  cameraInputRef.current?.click();
                }}
              >
                Take Photo
              </Button>

              <Button
                appearance="outline"
                size="large"
                icon={<FolderOpen24Regular />}
                className={styles.mobileSecondaryBtn}
                onClick={() => {
                  setValidationError(null);
                  setCaptureCancelledNote(null);
                  deviceInputRef.current?.click();
                }}
              >
                Upload from Device
              </Button>

              <Text size={200} style={{ color: tokens.colorNeutralForeground3, textAlign: 'center' }}>
                Supports JPG, PNG, WEBP, TIFF, BMP, and PDF (up to 20 MB)
              </Text>
              {!cameraHintSupported && (
                <Text size={200} style={{ color: tokens.colorNeutralForeground3, textAlign: 'center' }}>
                  Direct camera hint unavailable in this browser — Take Photo will open your file picker.
                </Text>
              )}
            </div>

            {/* Desktop drag-and-drop dropzone */}
            <div
              role="button"
              tabIndex={0}
              className={`${styles.desktopDropzone} ${dragging ? styles.dropzoneActive : ''}`}
              style={{
                border: `2px dashed ${dragging ? tokens.colorBrandStroke1 : tokens.colorNeutralStroke1}`,
              }}
              onClick={() => deviceInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') deviceInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFile(f, 'device');
              }}
            >
              <ArrowUpload24Regular style={{ fontSize: '36px', color: tokens.colorBrandForeground1 }} />
              <Text weight="semibold" size={500}>
                Drop a bill or receipt here to scan
              </Text>
              <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
                Supports JPG, PNG, WEBP, TIFF, BMP, and PDF (up to 20 MB)
              </Text>
              <div className={styles.desktopBtnRow}>
                <Button
                  appearance="primary"
                  type="button"
                  icon={<FolderOpen24Regular />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setValidationError(null);
                    setCaptureCancelledNote(null);
                    deviceInputRef.current?.click();
                  }}
                >
                  Upload from Device
                </Button>
                <Button
                  appearance="outline"
                  type="button"
                  icon={<Camera24Regular />}
                  onClick={(e) => {
                    e.stopPropagation();
                    setValidationError(null);
                    setCaptureCancelledNote(null);
                    cameraInputRef.current?.click();
                  }}
                >
                  Take Photo
                </Button>
              </div>
            </div>
          </>
        ) : !hideLoadedBar ? (
          <div className={styles.loadedBar}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              {doc.isPdf ? <DocumentPdf24Regular /> : <ArrowUpload24Regular />}
              <div style={{ minWidth: 0 }}>
                <Text weight="semibold" size={300} block style={{ wordBreak: 'break-word' }}>
                  {doc.name}
                </Text>
                <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                  {(doc.size / 1024).toFixed(1)} KB • {doc.isPdf ? 'PDF Document' : 'Receipt Image'}
                </Text>
              </div>
            </div>
            {analyzing ? (
              <Spinner size="small" label="Extracting receipt details with PaddleOCR..." />
            ) : (
              <div className={styles.loadedActions}>
                <Button
                  appearance="outline"
                  size="small"
                  className={styles.loadedActionBtn}
                  onClick={() => deviceInputRef.current?.click()}
                >
                  Replace File
                </Button>
                <Button
                  appearance="subtle"
                  size="small"
                  icon={<Delete20Regular />}
                  className={styles.loadedActionBtn}
                  onClick={onRemove}
                >
                  Remove
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    );
  }
);

ReceiptUpload.displayName = 'ReceiptUpload';
