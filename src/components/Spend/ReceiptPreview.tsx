import React, { useEffect, useState } from 'react';
import { makeStyles, MessageBar, MessageBarBody, Text, tokens } from '@fluentui/react-components';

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
    padding: '10px 16px',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  viewport: {
    backgroundColor: tokens.colorNeutralBackground3,
    minHeight: '420px',
    maxHeight: '720px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '12px',
    overflow: 'auto',
    '@media (max-width: 768px)': {
      minHeight: '200px',
      maxHeight: '340px',
    },
  },
});

interface ReceiptPreviewProps {
  previewUrl: string;
  filename: string;
  isPdf: boolean;
}

export const ReceiptPreview: React.FC<ReceiptPreviewProps> = ({ previewUrl, filename, isPdf }) => {
  const styles = useStyles();
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setLoadError(false);
  }, [previewUrl]);

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <Text weight="semibold" size={300}>
          Uploaded Bill Preview
        </Text>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          {filename}
        </Text>
      </div>
      <div className={styles.viewport}>
        {loadError ? (
          <MessageBar intent="error">
            <MessageBarBody>
              Failed to load receipt attachment ({filename}). The file may be missing or unreachable from the server.
            </MessageBarBody>
          </MessageBar>
        ) : isPdf ? (
          <object
            data={previewUrl}
            type="application/pdf"
            aria-label={filename}
            style={{ width: '100%', height: '600px', border: 'none' }}
          >
            <Text size={300}>PDF preview unavailable in this browser. Extraction still runs normally.</Text>
          </object>
        ) : (
          <img
            src={previewUrl}
            alt={filename}
            onError={() => setLoadError(true)}
            style={{ maxWidth: '100%', maxHeight: '660px', objectFit: 'contain', borderRadius: '4px' }}
          />
        )}
      </div>
    </div>
  );
};
