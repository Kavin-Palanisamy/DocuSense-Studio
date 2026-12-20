import React, { useState } from 'react';
import {
  Button,
  Dropdown,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Checkmark24Regular, ChevronDown20Regular, ChevronRight20Regular } from '@fluentui/react-icons';
import { detectPossibleDuplicate } from '../../services/duplicateDetection';
import { extractDetectedTotalFromResult, toMinorUnits } from '../../services/currencyFormatter';
import { mapDocumentToExpenseCategory } from '../../services/categoryMapping';
import type { AnalysisResult, UploadedDocument } from '../../types/document';
import type { ExpenseCategory, ExpenseRecord } from '../../types/expense';
import { ResultsPanel } from '../Analysis/ResultsPanel';
import { formatCategoryLabel } from '../Analysis/DocumentDetailsView';
import { DetectedTotalCard } from './DetectedTotalCard';
import { ReceiptPreview } from './ReceiptPreview';

const useStyles = makeStyles({
  grid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1.1fr',
    gap: '20px',
    alignItems: 'start',
    '@media (max-width: 980px)': {
      gridTemplateColumns: '1fr',
    },
  },
  rightCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    '@media (max-width: 980px)': {
      order: -1,
    },
  },
  formCard: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    '@media (max-width: 600px)': {
      padding: '14px',
    },
  },
  confirmBtn: {
    marginTop: '6px',
    minHeight: '48px',
    width: '100%',
  },
  fieldsGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px',
    '@media (max-width: 600px)': {
      gridTemplateColumns: '1fr',
    },
  },
});

function normalizeDateToIso(rawDate: unknown): string {
  if (typeof rawDate === 'string' && rawDate.trim()) {
    const cleaned = rawDate.replace(/\s+/g, '');
    const mDmy = cleaned.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (mDmy) {
      return `${mDmy[3]}-${mDmy[2].padStart(2, '0')}-${mDmy[1].padStart(2, '0')}`;
    }
    const parsed = new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return new Date().toISOString().slice(0, 10);
}

interface ExpenseReviewProps {
  doc: UploadedDocument;
  result: AnalysisResult;
  imageHash: string | null;
  categories: ExpenseCategory[];
  existingExpenses: ExpenseRecord[];
  defaultCurrency: string;
  merchantCategoryOverrides?: Record<string, string>;
  onConfirmSave: (record: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export const ExpenseReview: React.FC<ExpenseReviewProps> = ({
  doc,
  result,
  imageHash,
  categories,
  existingExpenses,
  defaultCurrency,
  merchantCategoryOverrides,
  onConfirmSave,
}) => {
  const styles = useStyles();
  const totalInfo = extractDetectedTotalFromResult(result, defaultCurrency);
  const catFields = result.categoryExtraction?.fields ?? {};

  const initialMerchant = String(
    catFields.vendor ??
      catFields.hospital_or_clinic_name ??
      catFields.restaurant_name ??
      catFields.store_name ??
      catFields.electricity_provider ??
      catFields.business_name ??
      result.fields?.find((f) => f.key === 'business_name')?.value ??
      ''
  ).trim();

  const initialInvoiceNo = String(
    catFields.invoice_number ??
      catFields.bill_number ??
      catFields.order_number ??
      catFields.receipt_number ??
      catFields.consumer_number ??
      ''
  ).trim();

  const initialDate = normalizeDateToIso(
    catFields.invoice_date ?? catFields.date ?? catFields.bill_date
  );

  const [amountText, setAmountText] = useState<string>(
    totalInfo.amount !== null ? totalInfo.amount.toFixed(2) : ''
  );
  const [merchant, setMerchant] = useState<string>(initialMerchant === 'Unavailable' ? '' : initialMerchant);
  const [expenseDate, setExpenseDate] = useState<string>(initialDate);
  const [categoryId, setCategoryId] = useState<string>(
    mapDocumentToExpenseCategory(result, initialMerchant, merchantCategoryOverrides)
  );
  const [invoiceNumber, setInvoiceNumber] = useState<string>(initialInvoiceNo);
  const [showOcrDetails, setShowOcrDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const parsedNum = Number(amountText);
  const amountMinor = amountText.trim() !== '' && Number.isFinite(parsedNum) && parsedNum > 0 ? toMinorUnits(parsedNum) : 0;

  const duplicateCheck = detectPossibleDuplicate(
    {
      imageHash,
      merchant: merchant || 'Unknown Merchant',
      expenseDate,
      amountMinor,
    },
    existingExpenses
  );

  const handleConfirm = async () => {
    setSaveError(null);
    if (amountMinor <= 0) {
      setSaveError('Please enter or confirm a valid total amount greater than 0 before saving.');
      return;
    }
    if (!merchant.trim()) {
      setSaveError('Please enter a merchant or business name.');
      return;
    }
    setSaving(true);
    try {
      const userCorrectedAmount = totalInfo.amountMinor === null || totalInfo.amountMinor !== amountMinor;
      await onConfirmSave({
        merchant: merchant.trim(),
        expenseDate,
        categoryId,
        amountMinor,
        currency: totalInfo.currency,
        invoiceNumber: invoiceNumber.trim() || null,
        documentType: result.classification?.documentType ?? 'unknown_document',
        classificationConfidence: result.classification?.classificationConfidence,
        ocrConfidence: totalInfo.confidence,
        verificationStatus:
          totalInfo.isUncertain && !userCorrectedAmount
            ? 'needs_review'
            : userCorrectedAmount
            ? 'manual'
            : 'verified',
        needsManualReview: totalInfo.isUncertain && !userCorrectedAmount,
        financialValidationStatus: result.financialValidation?.status,
        discrepancies: totalInfo.validationIssues,
        imageHash,
        extractedDetails: result,
        imageBlob: doc.file,
        imageMimeType: doc.type,
        originalFilename: doc.name,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className={styles.grid}>
        <ReceiptPreview previewUrl={doc.previewUrl} filename={doc.name} isPdf={doc.isPdf} />

        <div className={styles.rightCol}>
          <DetectedTotalCard
            amountText={amountText}
            currency={totalInfo.currency}
            ocrConfidence={totalInfo.confidence}
            isUncertain={totalInfo.isUncertain}
            onAmountChange={setAmountText}
          />

          {totalInfo.validationIssues.length > 0 && (
            <MessageBar intent="warning">
              <MessageBarBody>
                <MessageBarTitle>Financial Validation Discrepancy</MessageBarTitle>
                {totalInfo.validationIssues.join(' ')} Please verify the total amount before saving.
              </MessageBarBody>
            </MessageBar>
          )}

          {totalInfo.amount === null && (
            <MessageBar intent="warning">
              <MessageBarBody>
                <MessageBarTitle>Total Amount Not Detected</MessageBarTitle>
                OCR could not reliably detect the final payable total. Please enter the amount manually.
              </MessageBarBody>
            </MessageBar>
          )}

          {duplicateCheck.isDuplicate && (
            <MessageBar intent="warning">
              <MessageBarBody>
                <MessageBarTitle>
                  {duplicateCheck.duplicateType === 'exact_file_hash'
                    ? 'Accidental Duplicate Upload Warning'
                    : 'Possible Repeated Purchase'}
                </MessageBarTitle>
                {duplicateCheck.reason} You can still save if you wish to continue.
              </MessageBarBody>
            </MessageBar>
          )}

          {saveError && (
            <MessageBar intent="error">
              <MessageBarBody>{saveError}</MessageBarBody>
            </MessageBar>
          )}

          <div className={styles.formCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text weight="semibold" size={400}>
                Confirm Expense Details
              </Text>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                Detected: {formatCategoryLabel(result.classification?.documentType)}
              </Text>
            </div>

            <div className={styles.fieldsGrid}>
              <Field label="Merchant / Business Name" required>
                <Input value={merchant} onChange={(_, d) => setMerchant(d.value)} />
              </Field>
              <Field label="Purchase Date" required>
                <Input type="date" value={expenseDate} onChange={(_, d) => setExpenseDate(d.value)} />
              </Field>
              <Field label="Expense Category" required>
                <Dropdown
                  value={categories.find((c) => c.id === categoryId)?.name ?? 'Other'}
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
              <Field label="Invoice / Receipt Number">
                <Input
                  value={invoiceNumber}
                  placeholder="Optional"
                  onChange={(_, d) => setInvoiceNumber(d.value)}
                />
              </Field>
            </div>

            <Button
              appearance="primary"
              size="large"
              icon={<Checkmark24Regular />}
              disabled={saving}
              onClick={handleConfirm}
              className={styles.confirmBtn}
            >
              {saving ? 'Saving Expense...' : 'Confirm & Add Expense'}
            </Button>
          </div>
        </div>
      </div>

      <div>
        <Button
          appearance="subtle"
          icon={showOcrDetails ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
          onClick={() => setShowOcrDetails((p) => !p)}
        >
          {showOcrDetails ? 'Hide Full OCR & Document Details' : 'View Full OCR, Evidence & Category Details'}
        </Button>
        {showOcrDetails && (
          <div style={{ marginTop: '10px' }}>
            <ResultsPanel result={result} hasDocument />
          </div>
        )}
      </div>
    </div>
  );
};
