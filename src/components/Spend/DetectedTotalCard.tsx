import React, { useState } from 'react';
import {
  Badge,
  Button,
  Input,
  makeStyles,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Checkmark20Regular, Edit20Regular } from '@fluentui/react-icons';
import { formatCurrency, toMinorUnits } from '../../services/currencyFormatter';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorBrandStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    boxShadow: tokens.shadow4,
  },
  label: {
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    color: tokens.colorNeutralForeground3,
    textTransform: 'uppercase',
  },
  amount: {
    fontSize: '36px',
    fontWeight: 700,
    lineHeight: '1.15',
    letterSpacing: '-0.02em',
    color: tokens.colorNeutralForeground1,
    wordBreak: 'break-word',
    '@media (max-width: 480px)': {
      fontSize: '30px',
    },
  },
  metaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '8px',
  },
});

interface DetectedTotalCardProps {
  amountText: string;
  currency: string;
  ocrConfidence: number | null;
  isUncertain: boolean;
  onAmountChange: (nextAmountText: string) => void;
}

export const DetectedTotalCard: React.FC<DetectedTotalCardProps> = ({
  amountText,
  currency,
  ocrConfidence,
  isUncertain,
  onAmountChange,
}) => {
  const styles = useStyles();
  const [editing, setEditing] = useState(amountText.trim() === '');

  const parsedNum = Number(amountText);
  const validNum = amountText.trim() !== '' && Number.isFinite(parsedNum) && parsedNum > 0;

  return (
    <div className={styles.card}>
      <div className={styles.metaRow}>
        <span className={styles.label}>Detected Total</span>
        <Button
          appearance="subtle"
          size="small"
          icon={editing ? <Checkmark20Regular /> : <Edit20Regular />}
          onClick={() => setEditing((p) => !p)}
        >
          {editing ? 'Done' : 'Edit amount'}
        </Button>
      </div>

      {editing ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Text weight="semibold" size={500}>
            {currency}
          </Text>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={amountText}
            placeholder="Enter total amount"
            aria-label="Total amount"
            onChange={(_, d) => onAmountChange(d.value)}
            style={{ fontSize: '20px', fontWeight: 600, maxWidth: '220px' }}
          />
        </div>
      ) : (
        <div className={styles.amount}>
          {validNum ? formatCurrency(toMinorUnits(parsedNum), currency) : 'Amount Required'}
        </div>
      )}

      <div className={styles.metaRow}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Badge appearance="tint" color={ocrConfidence !== null && ocrConfidence >= 0.85 ? 'success' : 'warning'}>
            OCR Confidence: {ocrConfidence !== null ? `${(ocrConfidence * 100).toFixed(1)}%` : 'N/A'}
          </Badge>
          <Badge appearance={isUncertain || !validNum ? 'outline' : 'tint'} color={isUncertain || !validNum ? 'warning' : 'success'}>
            {isUncertain || !validNum ? 'Needs Confirmation' : 'Verified'}
          </Badge>
        </div>
      </div>
    </div>
  );
};
