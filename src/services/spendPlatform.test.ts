import assert from 'node:assert/strict';
import test from 'node:test';
import { mapDocumentToExpenseCategory } from './categoryMapping.ts';
import {
  extractDetectedTotalFromResult,
  formatCurrency,
  fromMinorUnits,
  toMinorUnits,
} from './currencyFormatter.ts';
import { detectPossibleDuplicate } from './duplicateDetection.ts';
import { InMemoryExpenseRepository } from './expenseRepository.ts';
import {
  removeConfirmedExpense,
  saveConfirmedExpense,
  updateConfirmedExpense,
} from './expenseService.ts';
import {
  computeBudgetStatus,
  computeOverviewMetrics,
  generateDynamicInsights,
  identifyPossibleRecurring,
  identifyUnusuallyLargeExpenses,
} from './spendingAnalytics.ts';
import { DEFAULT_CATEGORIES } from './categoryMapping.ts';
import { DEFAULT_SPEND_SETTINGS, type ExpenseRecord } from '../types/expense.ts';
import type { AnalysisResult } from '../types/document.ts';

test('INR currency formatting and minor-unit math', () => {
  const minor = toMinorUnits(850);
  assert.equal(minor, 85000);
  assert.equal(fromMinorUnits(minor), 850);
  const formatted = formatCurrency(minor, 'INR');
  assert.ok(formatted.includes('850.00'));
  assert.ok(formatted.includes('₹'));
});

test('extractDetectedTotalFromResult maps category totals and never uses subtotal/tax', () => {
  const elecResult: AnalysisResult = {
    status: 'succeeded',
    modelId: 'prebuilt-invoice',
    classification: { documentType: 'electricity_bill', classificationConfidence: 0.9, needsManualReview: false },
    categoryExtraction: {
      extractorCategory: 'electricity_bill',
      fields: { amount_payable: 1470, tax: 70 },
      items: [],
      evidence: {
        amount_payable: {
          value: 1470,
          rawText: 'Rs. 1470.00',
          confidence: 0.96,
          bbox: null,
          sourceRegion: 'financial_summary',
          extractionMethod: 'inline_label_value',
          validationStatus: 'extracted',
          needsManualReview: false,
        },
      },
      validation: { status: 'passed', checks: {}, discrepancies: [] },
    },
  };
  const info = extractDetectedTotalFromResult(elecResult, 'INR');
  assert.equal(info.amount, 1470);
  assert.equal(info.sourceField, 'amount_payable');
  assert.equal(info.isUncertain, false);

  // Missing grand total with subtotal present must NOT use subtotal
  const missingTotalResult: AnalysisResult = {
    status: 'succeeded',
    modelId: 'prebuilt-invoice',
    classification: { documentType: 'general_invoice', classificationConfidence: 0.9, needsManualReview: false },
    categoryExtraction: {
      extractorCategory: 'general_invoice',
      fields: { subtotal: 500, tax: 25, grand_total: null },
      items: [],
      evidence: {},
      validation: { status: 'needs_review', checks: {}, discrepancies: ['Missing total'] },
    },
  };
  const missingInfo = extractDetectedTotalFromResult(missingTotalResult, 'INR');
  assert.equal(missingInfo.amount, null);
  assert.equal(missingInfo.isUncertain, true);
});

test('category mapping maps document types to Spend categories', () => {
  assert.equal(
    mapDocumentToExpenseCategory({
      status: 'succeeded',
      modelId: 'prebuilt-receipt',
      classification: { documentType: 'supermarket_receipt', classificationConfidence: 0.9, needsManualReview: false },
    }),
    'groceries'
  );
  assert.equal(
    mapDocumentToExpenseCategory({
      status: 'succeeded',
      modelId: 'prebuilt-receipt',
      classification: { documentType: 'restaurant_receipt', classificationConfidence: 0.9, needsManualReview: false },
    }),
    'food_restaurants'
  );
  assert.equal(
    mapDocumentToExpenseCategory({
      status: 'succeeded',
      modelId: 'prebuilt-invoice',
      classification: { documentType: 'medical_bill', classificationConfidence: 0.9, needsManualReview: false },
    }),
    'healthcare'
  );
  assert.equal(
    mapDocumentToExpenseCategory({
      status: 'succeeded',
      modelId: 'prebuilt-invoice',
      classification: { documentType: 'electricity_bill', classificationConfidence: 0.9, needsManualReview: false },
    }),
    'utilities'
  );
  // Preserves user category correction for a known merchant
  assert.equal(
    mapDocumentToExpenseCategory(
      {
        status: 'succeeded',
        modelId: 'prebuilt-invoice',
        classification: { documentType: 'general_invoice', classificationConfidence: 0.9, needsManualReview: false },
      },
      'Acme Travel Desk',
      { 'acme travel desk': 'travel' }
    ),
    'travel'
  );
});

test('repository CRUD: save, edit, delete, and duplicate detection', async () => {
  const repo = new InMemoryExpenseRepository();
  const saved = await saveConfirmedExpense(
    {
      merchant: 'SYNTHETIC Cafe',
      expenseDate: '2026-12-10',
      categoryId: 'food_restaurants',
      amountMinor: 34600,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      imageHash: 'abc123hash',
    },
    repo
  );
  assert.equal((await repo.getAllExpenses()).length, 1);

  const dupByHash = detectPossibleDuplicate(
    { imageHash: 'abc123hash', merchant: 'Other', expenseDate: '2026-12-11', amountMinor: 100 },
    await repo.getAllExpenses()
  );
  assert.equal(dupByHash.isDuplicate, true);
  assert.equal(dupByHash.duplicateType, 'exact_file_hash');

  const dupByFields = detectPossibleDuplicate(
    { imageHash: null, merchant: 'synthetic cafe', expenseDate: '2026-12-10', amountMinor: 34600 },
    await repo.getAllExpenses()
  );
  assert.equal(dupByFields.isDuplicate, true);
  assert.equal(dupByFields.duplicateType, 'repeated_purchase');

  // Manual amount correction
  await updateConfirmedExpense({ ...saved, amountMinor: 40000, verificationStatus: 'manual' }, repo);
  assert.equal((await repo.getExpenseById(saved.id))?.amountMinor, 40000);

  await removeConfirmedExpense(saved.id, repo);
  assert.equal((await repo.getAllExpenses()).length, 0);
});

test('empty dashboard, monthly spending, budget status, recurring, and dynamic insights', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  const emptyMetrics = computeOverviewMetrics([], DEFAULT_CATEGORIES, 'month', now);
  assert.equal(emptyMetrics.totalSpentMinor, 0);
  assert.equal(emptyMetrics.transactionCount, 0);
  assert.equal(emptyMetrics.topCategory, null);
  assert.equal(generateDynamicInsights([], DEFAULT_CATEGORIES, DEFAULT_SPEND_SETTINGS, now).length, 0);

  const expenses: ExpenseRecord[] = [
    {
      id: '1',
      merchant: 'City Power',
      expenseDate: '2026-12-05',
      categoryId: 'utilities',
      amountMinor: 150000,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      createdAt: '2026-12-05T10:00:00Z',
      updatedAt: '2026-12-05T10:00:00Z',
    },
    {
      id: '2',
      merchant: 'City Power',
      expenseDate: '2026-11-05',
      categoryId: 'utilities',
      amountMinor: 148000,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      createdAt: '2026-11-05T10:00:00Z',
      updatedAt: '2026-11-05T10:00:00Z',
    },
    {
      id: '3',
      merchant: 'City Power',
      expenseDate: '2026-10-05',
      categoryId: 'utilities',
      amountMinor: 151000,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      createdAt: '2026-10-05T10:00:00Z',
      updatedAt: '2026-10-05T10:00:00Z',
    },
    {
      id: '4',
      merchant: 'FreshMart',
      expenseDate: '2026-12-12',
      categoryId: 'groceries',
      amountMinor: 70000,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      createdAt: '2026-12-12T10:00:00Z',
      updatedAt: '2026-12-12T10:00:00Z',
    },
  ];

  const metrics = computeOverviewMetrics(expenses, DEFAULT_CATEGORIES, 'month', now);
  assert.equal(metrics.totalSpentMinor, 220000);
  assert.equal(metrics.transactionCount, 2);
  assert.equal(metrics.topCategory?.id, 'utilities');

  const budget = computeBudgetStatus(
    expenses,
    { ...DEFAULT_SPEND_SETTINGS, monthlyBudgetMinor: 250000, alertThresholds: [75, 90, 100], dismissedBudgetAlertKey: '2026-12:75' },
    now
  );
  assert.equal(budget.percentConsumed, 88);
  assert.equal(budget.highestTriggeredThreshold, 75);
  assert.equal(budget.isAlertDismissed, true);
  assert.equal(budget.alertLevel, 'warning');

  // 3 observations at monthly intervals -> detected as monthly recurring
  const recurring = identifyPossibleRecurring(expenses);
  assert.equal(recurring.length, 1);
  assert.equal(recurring[0].cadence, 'monthly');
  assert.equal(recurring[0].label, 'Possible recurring expense detected.');

  // Unusually large expense relative to user's own history
  const outliers = identifyUnusuallyLargeExpenses([
    ...expenses,
    {
      id: '5',
      merchant: 'SYNTHETIC Electronics',
      expenseDate: '2026-12-14',
      categoryId: 'shopping',
      amountMinor: 450000,
      currency: 'INR',
      verificationStatus: 'verified',
      needsManualReview: false,
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
    },
  ]);
  assert.equal(outliers.length, 1);
  assert.equal(outliers[0].expense.merchant, 'SYNTHETIC Electronics');

  const insights = generateDynamicInsights(
    expenses,
    DEFAULT_CATEGORIES,
    { ...DEFAULT_SPEND_SETTINGS, monthlyBudgetMinor: 250000, alertThresholds: [75, 90, 100] },
    now
  );
  assert.ok(insights.length >= 3);
});
