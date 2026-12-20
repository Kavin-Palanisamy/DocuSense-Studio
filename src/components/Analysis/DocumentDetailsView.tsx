import React, { useState } from 'react';
import {
  Badge,
  Button,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import { ChevronDown20Regular, ChevronRight20Regular } from '@fluentui/react-icons';
import type {
  CategoryExtractionData,
  CategoryFieldEvidence,
  DocumentClassificationSummary,
} from '../../types/document';

export interface FieldDescriptor {
  key: string;
  label: string;
}

export const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  general_invoice: 'General Invoice',
  medical_bill: 'Medical Bill',
  restaurant_receipt: 'Restaurant Receipt',
  supermarket_receipt: 'Supermarket Receipt',
  electricity_bill: 'Electricity Bill',
  unknown_document: 'Unknown Document',
};

export const CATEGORY_FIELD_SCHEMAS: Record<string, FieldDescriptor[]> = {
  general_invoice: [
    { key: 'invoice_number', label: 'Invoice number' },
    { key: 'invoice_date', label: 'Date' },
    { key: 'vendor', label: 'Vendor' },
    { key: 'customer', label: 'Customer' },
    { key: 'subtotal', label: 'Subtotal' },
    { key: 'tax', label: 'Tax' },
    { key: 'discount', label: 'Discount' },
    { key: 'grand_total', label: 'Grand total' },
  ],
  medical_bill: [
    { key: 'hospital_or_clinic_name', label: 'Hospital' },
    { key: 'patient_name', label: 'Patient' },
    { key: 'bill_number', label: 'Bill number' },
    { key: 'consultation_charges', label: 'Consultation charges' },
    { key: 'medicine_charges', label: 'Medicine charges' },
    { key: 'laboratory_charges', label: 'Laboratory charges' },
    { key: 'other_charges', label: 'Other charges' },
    { key: 'total_amount', label: 'Total' },
  ],
  restaurant_receipt: [
    { key: 'restaurant_name', label: 'Restaurant' },
    { key: 'order_number', label: 'Order number' },
    { key: 'date', label: 'Date' },
    { key: 'tax_gst', label: 'Tax' },
    { key: 'total_amount', label: 'Total' },
  ],
  supermarket_receipt: [
    { key: 'store_name', label: 'Store' },
    { key: 'receipt_number', label: 'Receipt number' },
    { key: 'date', label: 'Date' },
    { key: 'discounts', label: 'Discounts' },
    { key: 'tax', label: 'Tax' },
    { key: 'total_amount', label: 'Total' },
  ],
  electricity_bill: [
    { key: 'electricity_provider', label: 'Provider' },
    { key: 'consumer_number', label: 'Consumer number' },
    { key: 'billing_period', label: 'Billing period' },
    { key: 'previous_reading', label: 'Previous reading' },
    { key: 'current_reading', label: 'Current reading' },
    { key: 'units_consumed', label: 'Units consumed' },
    { key: 'fixed_charges', label: 'Fixed charges' },
    { key: 'energy_charges', label: 'Energy charges' },
    { key: 'tax', label: 'Tax' },
    { key: 'amount_payable', label: 'Amount payable' },
    { key: 'due_date', label: 'Due date' },
  ],
};

export function formatCategoryLabel(category?: string): string {
  if (!category) return 'Unknown Document';
  return CATEGORY_DISPLAY_NAMES[category] ?? category.replace(/_/g, ' ');
}

export function getCategoryFieldDescriptors(category: string, fields: Record<string, unknown>): FieldDescriptor[] {
  if (CATEGORY_FIELD_SCHEMAS[category]) {
    return CATEGORY_FIELD_SCHEMAS[category];
  }
  return Object.keys(fields).map((k) => ({ key: k, label: k.replace(/_/g, ' ') }));
}

export function resolveFieldStatus(
  value: unknown,
  ev?: CategoryFieldEvidence
): 'Verified' | 'Review' | 'Not Detected' {
  const isMissing = value === null || value === undefined || value === '';
  if (isMissing || ev?.validationStatus === 'not_present' || ev?.validationStatus === 'missing_value') {
    return 'Not Detected';
  }
  if (ev?.needsManualReview || (typeof ev?.confidence === 'number' && ev.confidence < 0.85)) {
    return 'Review';
  }
  return 'Verified';
}

function formatBbox(bbox: number[][] | null | undefined): string {
  if (!Array.isArray(bbox) || bbox.length === 0) return 'N/A';
  return bbox.map((pt) => `[${Math.round(pt[0])}, ${Math.round(pt[1])}]`).join(' ');
}

interface DocumentDetailsViewProps {
  classification?: DocumentClassificationSummary;
  categoryExtraction?: CategoryExtractionData;
  content?: string;
}

export const DocumentDetailsView: React.FC<DocumentDetailsViewProps> = ({
  classification,
  categoryExtraction,
  content,
}) => {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const docType = categoryExtraction?.extractorCategory ?? classification?.documentType ?? 'unknown_document';

  if (docType === 'unknown_document' || !categoryExtraction) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Unknown Document — Manual Review Recommended</MessageBarTitle>
            This document could not be confidently classified into a supported billing category
            {classification?.uncertaintyReason ? ` (${classification.uncertaintyReason})` : ''}.
            Review the raw OCR content below before using extracted values.
          </MessageBarBody>
        </MessageBar>
        <div>
          <Text weight="semibold" size={300} block style={{ marginBottom: '6px' }}>
            Available OCR Content
          </Text>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0, fontSize: '13px' }}>
            {content ?? 'No OCR content available.'}
          </pre>
        </div>
      </div>
    );
  }

  const descriptors = getCategoryFieldDescriptors(docType, categoryExtraction.fields);
  const itemsLabel =
    docType === 'restaurant_receipt'
      ? 'Food items'
      : docType === 'supermarket_receipt'
      ? 'Products'
      : 'Items';
  const descColLabel =
    docType === 'restaurant_receipt'
      ? 'Food item description'
      : docType === 'supermarket_receipt'
      ? 'Product description'
      : 'Description';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <MessageBar intent={categoryExtraction.validation.status === 'passed' ? 'success' : 'warning'}>
        <MessageBarBody>
          <MessageBarTitle>
            {formatCategoryLabel(docType)} Validation ({categoryExtraction.validation.status})
          </MessageBarTitle>
          {categoryExtraction.validation.discrepancies.length > 0
            ? categoryExtraction.validation.discrepancies.join(' ')
            : 'Category-specific validation checks passed.'}
        </MessageBarBody>
      </MessageBar>

      <Table aria-label="Category-specific extracted fields with evidence">
        <TableHeader>
          <TableRow>
            <TableHeaderCell style={{ width: '36px' }} />
            <TableHeaderCell>Field</TableHeaderCell>
            <TableHeaderCell>Extracted Value</TableHeaderCell>
            <TableHeaderCell>OCR Confidence</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {descriptors.map(({ key, label }) => {
            const val = categoryExtraction.fields[key];
            const ev = categoryExtraction.evidence[key];
            const status = resolveFieldStatus(val, ev);
            const isExpanded = Boolean(expandedKeys[key]);
            const conf = ev?.confidence;

            return (
              <React.Fragment key={key}>
                <TableRow>
                  <TableCell>
                    <Button
                      appearance="subtle"
                      size="small"
                      aria-label={`Toggle evidence for ${label}`}
                      icon={isExpanded ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
                      onClick={() => toggleExpand(key)}
                    />
                  </TableCell>
                  <TableCell>
                    <Text weight="semibold" size={300}>
                      {label}
                    </Text>
                  </TableCell>
                  <TableCell>
                    {val !== null && val !== undefined && val !== '' ? (
                      String(val)
                    ) : (
                      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                        Not detected
                      </Text>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      appearance="tint"
                      color={typeof conf === 'number' && conf >= 0.85 ? 'success' : 'warning'}
                    >
                      {typeof conf === 'number' ? `${(conf * 100).toFixed(1)}%` : 'N/A'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      appearance={status === 'Review' ? 'outline' : 'tint'}
                      color={
                        status === 'Verified'
                          ? 'success'
                          : status === 'Review'
                          ? 'warning'
                          : 'subtle'
                      }
                    >
                      {status}
                    </Badge>
                  </TableCell>
                </TableRow>
                {isExpanded && (
                  <TableRow>
                    <TableCell colSpan={5} style={{ backgroundColor: tokens.colorNeutralBackground2 }}>
                      <div style={{ padding: '6px 12px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                        <div>
                          <strong>Original OCR Text:</strong> {ev?.rawText ?? 'Not detected'}
                        </div>
                        <div>
                          <strong>Source Region:</strong> {ev?.sourceRegion ?? 'N/A'} |{' '}
                          <strong>Method:</strong> {ev?.extractionMethod ?? 'N/A'}
                        </div>
                        <div>
                          <strong>Bounding Box:</strong> <code>{formatBbox(ev?.bbox)}</code>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>

      {categoryExtraction.items.length > 0 && (
        <div>
          <Text weight="semibold" size={300} block style={{ marginBottom: '6px' }}>
            {itemsLabel} ({categoryExtraction.items.length})
          </Text>
          <Table aria-label={`${itemsLabel} table`}>
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Page</TableHeaderCell>
                <TableHeaderCell>{descColLabel}</TableHeaderCell>
                <TableHeaderCell>Quantity</TableHeaderCell>
                <TableHeaderCell>Unit price</TableHeaderCell>
                <TableHeaderCell>Line total</TableHeaderCell>
                <TableHeaderCell>Math</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categoryExtraction.items.map((item, idx) => (
                <TableRow key={`${item.page_number ?? 1}-${item.row ?? idx}`}>
                  <TableCell>{item.page_number ?? 1}</TableCell>
                  <TableCell>{item.description ?? 'Not detected'}</TableCell>
                  <TableCell>{item.quantity ?? 'Not detected'}</TableCell>
                  <TableCell>{item.unit_price ?? 'Not detected'}</TableCell>
                  <TableCell>{item.line_total ?? 'Not detected'}</TableCell>
                  <TableCell>
                    <Badge appearance="tint" color={item.math_valid ? 'success' : 'warning'}>
                      {item.math_valid ? 'Valid' : 'Check'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};
