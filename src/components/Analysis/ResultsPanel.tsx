import React, { useState } from 'react';
import {
  Badge,
  Button,
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Tab,
  TabList,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  Checkmark20Regular,
  Copy20Regular,
  ChevronDown20Regular,
  ChevronRight20Regular,
} from '@fluentui/react-icons';
import type { AnalysisResult } from '../../types/document';
import { DocumentDetailsView, formatCategoryLabel } from './DocumentDetailsView';

const useStyles = makeStyles({
  panel: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 16px',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  body: {
    flex: 1,
    padding: '16px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  jsonBox: {
    backgroundColor: '#1E1E1E',
    color: '#D4D4D4',
    padding: '14px',
    borderRadius: tokens.borderRadiusMedium,
    fontFamily: 'Consolas, Monaco, monospace',
    fontSize: '12px',
    lineHeight: '1.5',
    overflowX: 'auto',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    padding: '40px 20px',
    gap: '8px',
    color: tokens.colorNeutralForeground3,
  },
});

interface ResultsPanelProps {
  result: AnalysisResult;
  hasDocument: boolean;
}

export const ResultsPanel: React.FC<ResultsPanelProps> = ({ result, hasDocument }) => {
  const styles = useStyles();
  const [activeTab, setActiveTab] = useState<'content' | 'details' | 'fields' | 'tables' | 'json'>('content');
  const [copied, setCopied] = useState(false);
  const [jsonExpanded, setJsonExpanded] = useState(true);

  const jsonPayload = result.rawJson ?? {
    status: result.status,
    modelId: result.modelId,
    azureConnection: 'not_connected',
    message:
      'Azure Document Intelligence API is not connected in Phase 2. Connect your Azure endpoint and key in Phase 3 to receive live analyzeResult payloads.',
  };

  const formattedJson = JSON.stringify(jsonPayload, null, 2);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(formattedJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <Text weight="semibold" size={400}>
          Analysis Results
        </Text>
        <Badge
          appearance="tint"
          color={
            result.status === 'succeeded'
              ? 'success'
              : result.status === 'failed'
              ? 'danger'
              : result.status === 'unconnected'
              ? 'warning'
              : 'informative'
          }
        >
          {result.status === 'idle'
            ? 'Ready'
            : result.status === 'analyzing'
            ? 'Processing...'
            : result.status === 'unconnected'
            ? 'Azure Not Connected'
            : result.status}
        </Badge>
      </div>

      <TabList
        selectedValue={activeTab}
        onTabSelect={(_, data) => setActiveTab(data.value as typeof activeTab)}
        style={{ borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, padding: '0 12px' }}
      >
        <Tab value="content">Content</Tab>
        <Tab value="details">Document Details</Tab>
        <Tab value="fields">Fields</Tab>
        <Tab value="tables">Tables</Tab>
        <Tab value="json">JSON</Tab>
      </TabList>

      {result.status === 'succeeded' && result.classification && (
        <div
          style={{
            padding: '10px 16px',
            borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
            backgroundColor: tokens.colorNeutralBackground2,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                Detected Category:
              </Text>
              <Badge appearance="filled" color={result.classification.documentType === 'unknown_document' ? 'warning' : 'brand'}>
                {formatCategoryLabel(result.classification.documentType)}
              </Badge>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                Classifier Confidence:
              </Text>
              <Badge appearance="tint" color={result.classification.classificationConfidence >= 0.45 ? 'success' : 'warning'}>
                {(result.classification.classificationConfidence * 100).toFixed(1)}%
              </Badge>
            </div>
          </div>
          {result.classification.needsManualReview && (
            <MessageBar intent="warning">
              <MessageBarBody>
                <MessageBarTitle>Manual Review Recommended</MessageBarTitle>
                {result.classification.uncertaintyReason
                  ? `Classification uncertain: ${result.classification.uncertaintyReason}.`
                  : 'Document classification confidence is below threshold.'}
              </MessageBarBody>
            </MessageBar>
          )}
        </div>
      )}

      <div className={styles.body}>
        {result.status === 'analyzing' && (
          <div className={styles.emptyState}>
            <Spinner size="medium" label="Processing document with local PaddleOCR (sequential page analysis)..." />
          </div>
        )}

        {result.status === 'failed' && (
          <MessageBar intent="error">
            <MessageBarBody>
              <MessageBarTitle>Analysis Failed</MessageBarTitle>
              {result.errorMessage || 'An error occurred while analyzing the document.'}
            </MessageBarBody>
          </MessageBar>
        )}

        {result.status === 'unconnected' && (
          <MessageBar intent="warning">
            <MessageBarBody>
              <MessageBarTitle>Azure Document Intelligence Not Connected</MessageBarTitle>
              No fake OCR data is generated. Your document is stored locally in the browser. Connect
              the Azure Document Intelligence API in Phase 3 (see <code>AZURE_INTEGRATION_PLAN.md</code>)
              to run live extraction for <strong>{result.modelId}</strong>.
            </MessageBarBody>
          </MessageBar>
        )}

        {result.status === 'idle' && (
          <div className={styles.emptyState}>
            <Text weight="semibold" size={400}>
              {hasDocument ? 'Document ready for analysis' : 'No document uploaded'}
            </Text>
            <Text size={300}>
              {hasDocument
                ? 'Click "Run Analysis" in the toolbar to inspect the workflow.'
                : 'Upload an image or PDF on the left to preview it and run analysis.'}
            </Text>
          </div>
        )}

        {activeTab === 'content' && result.status !== 'idle' && result.status !== 'analyzing' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {result.financialValidation && (
              <MessageBar intent={result.financialValidation.status === 'passed' ? 'success' : 'warning'}>
                <MessageBarBody>
                  <MessageBarTitle>
                    Financial Validation ({result.financialValidation.status ?? 'needs_review'})
                  </MessageBarTitle>
                  Line Sum: {result.financialValidation.sumOfLineTotals ?? 'N/A'} | Subtotal:{' '}
                  {result.financialValidation.subtotal ?? 'N/A'} | Grand Total:{' '}
                  {result.financialValidation.grandTotal ?? 'N/A'}
                  {result.financialValidation.differenceTotalMinusLineSum !== null &&
                  result.financialValidation.differenceTotalMinusLineSum !== undefined
                    ? ` | Diff: ${result.financialValidation.differenceTotalMinusLineSum}`
                    : ''}
                  {result.financialValidation.discrepancies &&
                  result.financialValidation.discrepancies.length > 0
                    ? ` — ${result.financialValidation.discrepancies.join(' ')}`
                    : ''}
                </MessageBarBody>
              </MessageBar>
            )}
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0, fontSize: '13px' }}>
              {result.content ??
                'Extracted text will appear here once processing completes.'}
            </pre>
          </div>
        )}

        {activeTab === 'details' && result.status !== 'idle' && result.status !== 'analyzing' && (
          <DocumentDetailsView
            classification={result.classification}
            categoryExtraction={result.categoryExtraction}
            content={result.content}
          />
        )}

        {activeTab === 'fields' && result.status !== 'idle' && result.status !== 'analyzing' && (
          <Table aria-label="Extracted fields">
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Field Key</TableHeaderCell>
                <TableHeaderCell>Value</TableHeaderCell>
                <TableHeaderCell>Confidence</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.fields && result.fields.length > 0 ? (
                result.fields.map((f) => (
                  <TableRow key={f.key}>
                    <TableCell>{f.key}</TableCell>
                    <TableCell>{f.value}</TableCell>
                    <TableCell>
                      <Badge appearance="tint" color={f.confidence >= 0.85 ? 'success' : 'warning'}>
                        {f.confidence > 0 ? `${(f.confidence * 100).toFixed(1)}%` : 'N/A'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {f.needsReview ? (
                        <Badge appearance="outline" color="warning">Review</Badge>
                      ) : (
                        <Badge appearance="tint" color="success">Verified</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4}>
                    <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                      No extracted fields available.
                    </Text>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}

        {activeTab === 'tables' && result.status !== 'idle' && result.status !== 'analyzing' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {result.tables && result.tables.length > 0 ? (
              result.tables.map((t) => {
                const rows = Array.from({ length: t.rowCount }, (_, r) =>
                  Array.from({ length: t.columnCount }, (_, c) => {
                    const cell = t.cells.find((x) => x.rowIndex === r && x.columnIndex === c);
                    return cell?.content ?? '';
                  })
                );
                return (
                  <div key={t.tableIndex}>
                    <Text weight="semibold" size={300} block style={{ marginBottom: '6px' }}>
                      Table {t.tableIndex + 1} ({t.rowCount}×{t.columnCount})
                    </Text>
                    <Table aria-label={`Extracted table ${t.tableIndex + 1}`}>
                      <TableBody>
                        {rows.map((row, rIdx) => (
                          <TableRow key={rIdx}>
                            {row.map((cellText, cIdx) => (
                              <TableCell key={cIdx}>{cellText}</TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                );
              })
            ) : (
              <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
                No tables detected in this document.
              </Text>
            )}
          </div>
        )}

        {activeTab === 'json' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Button
                appearance="subtle"
                size="small"
                icon={jsonExpanded ? <ChevronDown20Regular /> : <ChevronRight20Regular />}
                onClick={() => setJsonExpanded((prev) => !prev)}
              >
                {jsonExpanded ? 'Collapse JSON' : 'Expand JSON'}
              </Button>
              <Button
                appearance="outline"
                size="small"
                icon={copied ? <Checkmark20Regular /> : <Copy20Regular />}
                onClick={handleCopyJson}
              >
                {copied ? 'Copied' : 'Copy JSON'}
              </Button>
            </div>
            {jsonExpanded && <pre className={styles.jsonBox}>{formattedJson}</pre>}
          </div>
        )}
      </div>
    </div>
  );
};
