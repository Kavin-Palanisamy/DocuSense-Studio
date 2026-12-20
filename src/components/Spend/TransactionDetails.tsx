import React, { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  Option,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Delete20Regular, Dismiss20Regular, Edit20Regular, Save20Regular } from '@fluentui/react-icons';
import { getCategoryName } from '../../services/categoryMapping';
import { formatCurrency, fromMinorUnits, toMinorUnits } from '../../services/currencyFormatter';
import type { ExpenseCategory, ExpenseRecord } from '../../types/expense';
import { DocumentDetailsView } from '../Analysis/DocumentDetailsView';
import { ReceiptPreview } from './ReceiptPreview';

interface TransactionDetailsProps {
  expense: ExpenseRecord;
  categories: ExpenseCategory[];
  onClose: () => void;
  onUpdate: (updated: ExpenseRecord) => Promise<ExpenseRecord>;
  onDelete: (id: string) => Promise<void>;
}

export const TransactionDetails: React.FC<TransactionDetailsProps> = ({
  expense,
  categories,
  onClose,
  onUpdate,
  onDelete,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [merchant, setMerchant] = useState(expense.merchant);
  const [expenseDate, setExpenseDate] = useState(expense.expenseDate);
  const [categoryId, setCategoryId] = useState(expense.categoryId);
  const [amountText, setAmountText] = useState(fromMinorUnits(expense.amountMinor).toFixed(2));

  useEffect(() => {
    setMerchant(expense.merchant);
    setExpenseDate(expense.expenseDate);
    setCategoryId(expense.categoryId);
    setAmountText(fromMinorUnits(expense.amountMinor).toFixed(2));
    setEditing(false);
    if (expense.imageBlob) {
      const url = URL.createObjectURL(expense.imageBlob);
      setBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    if (expense.receiptUrl) {
      setBlobUrl(expense.receiptUrl);
      return undefined;
    }
    setBlobUrl(null);
    return undefined;
  }, [expense]);

  const handleSaveEdit = async () => {
    const parsed = Number(amountText);
    if (!merchant.trim() || !Number.isFinite(parsed) || parsed <= 0) return;
    await onUpdate({
      ...expense,
      merchant: merchant.trim(),
      expenseDate,
      categoryId,
      amountMinor: toMinorUnits(parsed),
    });
    setEditing(false);
  };

  const isPdf = Boolean(
    expense.imageMimeType?.includes('pdf') || expense.originalFilename?.toLowerCase().endsWith('.pdf')
  );

  return (
    <div
      style={{
        backgroundColor: tokens.colorNeutralBackground1,
        border: `1px solid ${tokens.colorNeutralStroke2}`,
        borderRadius: tokens.borderRadiusLarge,
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <Text size={500} weight="semibold" block>
            {expense.merchant}
          </Text>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
            {expense.expenseDate} • {getCategoryName(expense.categoryId, categories)}
          </Text>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button appearance="outline" size="small" icon={<Edit20Regular />} onClick={() => setEditing((p) => !p)}>
            {editing ? 'Cancel' : 'Edit'}
          </Button>
          <Button appearance="subtle" size="small" icon={<Delete20Regular />} onClick={() => setConfirmDeleteOpen(true)}>
            Delete
          </Button>
          <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} onClick={onClose} aria-label="Close details" />
        </div>
      </div>

      {editing ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <Field label="Merchant">
            <Input value={merchant} onChange={(_, d) => setMerchant(d.value)} />
          </Field>
          <Field label="Date">
            <Input type="date" value={expenseDate} onChange={(_, d) => setExpenseDate(d.value)} />
          </Field>
          <Field label="Category">
            <Dropdown
              value={getCategoryName(categoryId, categories)}
              selectedOptions={[categoryId]}
              onOptionSelect={(_, d) => {
                if (d.optionValue) setCategoryId(d.optionValue);
              }}
            >
              {categories.map((c) => (
                <Option key={c.id} value={c.id}>
                  {c.name}
                </Option>
              ))}
            </Dropdown>
          </Field>
          <Field label={`Amount (${expense.currency})`}>
            <Input type="number" step="0.01" value={amountText} onChange={(_, d) => setAmountText(d.value)} />
          </Field>
          <div style={{ gridColumn: '1 / -1' }}>
            <Button appearance="primary" icon={<Save20Regular />} onClick={handleSaveEdit}>
              Save Changes
            </Button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          <Text size={700} weight="bold">
            {formatCurrency(expense.amountMinor, expense.currency)}
          </Text>
          <Badge appearance="tint" color={expense.verificationStatus === 'verified' ? 'success' : 'warning'}>
            {expense.verificationStatus}
          </Badge>
          {expense.invoiceNumber && (
            <Badge appearance="outline" color="informative">
              Ref: {expense.invoiceNumber}
            </Badge>
          )}
          {typeof expense.ocrConfidence === 'number' && (
            <Badge appearance="tint" color="informative">
              OCR Conf: {(expense.ocrConfidence * 100).toFixed(1)}%
            </Badge>
          )}
        </div>
      )}

      {blobUrl && (
        <ReceiptPreview
          previewUrl={blobUrl}
          filename={expense.originalFilename ?? 'receipt'}
          isPdf={isPdf}
        />
      )}

      {expense.extractedDetails && (
        <DocumentDetailsView
          classification={expense.extractedDetails.classification}
          categoryExtraction={expense.extractedDetails.categoryExtraction}
          content={expense.extractedDetails.content}
        />
      )}

      <Dialog open={confirmDeleteOpen} onOpenChange={(_, d) => setConfirmDeleteOpen(d.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Delete Expense?</DialogTitle>
            <DialogContent>
              Are you sure you want to delete the expense for <strong>{expense.merchant}</strong> (
              {formatCurrency(expense.amountMinor, expense.currency)})? This removes it from local storage.
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setConfirmDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                onClick={async () => {
                  setConfirmDeleteOpen(false);
                  await onDelete(expense.id);
                  onClose();
                }}
              >
                Delete Expense
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
};
