import React, { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowClockwise24Regular,
  ArrowRight24Regular,
  Camera24Regular,
  CheckmarkCircle20Regular,
  Delete24Regular,
} from '@fluentui/react-icons';
import type { RotationDegrees } from '../../services/imageCapture';

const CAPTURE_GUIDE_TIPS = [
  'Keep the complete bill inside the frame.',
  'Use adequate lighting.',
  'Avoid shadows and reflections.',
  'Keep the camera steady.',
  'Make sure the printed total is readable.',
];

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    padding: '14px 18px',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px',
    flexWrap: 'wrap',
  },
  body: {
    display: 'grid',
    gridTemplateColumns: '1.2fr 0.9fr',
    gap: '18px',
    padding: '18px',
    '@media (max-width: 860px)': {
      gridTemplateColumns: '1fr',
      padding: '14px',
      gap: '14px',
    },
  },
  previewBox: {
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
    minHeight: '260px',
    maxHeight: '520px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '12px',
    overflow: 'hidden',
    '@media (max-width: 768px)': {
      minHeight: '220px',
      maxHeight: '52vh',
    },
  },
  previewImg: {
    maxWidth: '100%',
    maxHeight: '480px',
    objectFit: 'contain',
    borderRadius: '4px',
    '@media (max-width: 768px)': {
      maxHeight: '48vh',
    },
  },
  sidePanel: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: '16px',
  },
  guideBox: {
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  guideList: {
    margin: 0,
    paddingLeft: '18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '5px',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    lineHeight: '1.4',
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  secondaryRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
    '@media (max-width: 400px)': {
      gridTemplateColumns: '1fr',
    },
  },
  touchBtn: {
    minHeight: '48px',
    width: '100%',
  },
});

interface CameraCapturePreviewProps {
  previewUrl: string;
  filename: string;
  fileSizeBytes: number;
  rotation: RotationDegrees;
  rotating: boolean;
  captureSource: 'camera' | 'device';
  onRetake: () => void;
  onRotate: () => void;
  onRemove: () => void;
  onContinue: () => void;
}

export const CameraCapturePreview: React.FC<CameraCapturePreviewProps> = ({
  previewUrl,
  filename,
  fileSizeBytes,
  rotation,
  rotating,
  captureSource,
  onRetake,
  onRotate,
  onRemove,
  onContinue,
}) => {
  const styles = useStyles();
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [previewUrl]);

  const formattedSize =
    fileSizeBytes >= 1024 * 1024
      ? `${(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${(fileSizeBytes / 1024).toFixed(1)} KB`;

  return (
    <section className={styles.card} aria-label="Captured receipt preview">
      <div className={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Text weight="semibold" size={400}>
            Inspect Receipt Before Analysis
          </Text>
          <Badge appearance="tint" color="brand">
            {captureSource === 'camera' ? 'Camera Photo' : 'Device Image'}
          </Badge>
          {rotation !== 0 && (
            <Badge appearance="outline" color="informative">
              Rotated {rotation}°
            </Badge>
          )}
        </div>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          {filename} ({formattedSize})
        </Text>
      </div>

      <div className={styles.body}>
        <div className={styles.previewBox}>
          {rotating ? (
            <Spinner size="medium" label="Applying image rotation..." />
          ) : imageError ? (
            <MessageBar intent="error">
              <MessageBarBody>
                <MessageBarTitle>Image Preview Failed</MessageBarTitle>
                Could not display this image ({filename}). The file may be corrupted or an unsupported format. Please retake or remove it.
              </MessageBarBody>
            </MessageBar>
          ) : (
            <img
              src={previewUrl}
              alt={`Captured receipt preview: ${filename}`}
              className={styles.previewImg}
              onError={() => setImageError(true)}
            />
          )}
        </div>

        <div className={styles.sidePanel}>
          <div className={styles.guideBox}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckmarkCircle20Regular style={{ color: tokens.colorBrandForeground1 }} />
              <Text weight="semibold" size={300}>
                Capture Quality Checklist
              </Text>
            </div>
            <ul className={styles.guideList}>
              {CAPTURE_GUIDE_TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>

          <div className={styles.actions}>
            <Button
              appearance="primary"
              size="large"
              icon={<ArrowRight24Regular />}
              className={styles.touchBtn}
              disabled={rotating || imageError}
              onClick={onContinue}
            >
              Continue to Analysis
            </Button>

            <div className={styles.secondaryRow}>
              <Button
                appearance="outline"
                icon={<Camera24Regular />}
                className={styles.touchBtn}
                disabled={rotating}
                onClick={onRetake}
              >
                {captureSource === 'camera' ? 'Retake Photo' : 'Choose Another'}
              </Button>
              <Button
                appearance="outline"
                icon={<ArrowClockwise24Regular />}
                className={styles.touchBtn}
                disabled={rotating || imageError}
                onClick={onRotate}
              >
                Rotate Image
              </Button>
            </div>

            <Button
              appearance="subtle"
              icon={<Delete24Regular />}
              className={styles.touchBtn}
              disabled={rotating}
              onClick={onRemove}
            >
              Remove Image
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};
