import React, { useState } from 'react';
import {
  Badge,
  Button,
  Dropdown,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Option,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Add20Regular, Edit20Regular, Save20Regular } from '@fluentui/react-icons';
import { useSpend } from '../context/SpendContext';
import { DEFAULT_CATEGORIES } from '../services/categoryMapping';
import { formatCurrency } from '../services/currencyFormatter';
import { computeCategoryBreakdown } from '../services/spendingAnalytics';
import type { ExpenseCategory } from '../types/expense';

const COLOR_OPTIONS = ['#107C10', '#D83B01', '#C50F1F', '#8764B8', '#0078D4', '#038387', '#CA5010', '#605E5C'];

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
});

export const CategoriesPage: React.FC = () => {
  const styles = useStyles();
  const { expenses, categories, settings, updateCategories, editExpense } = useSpend();

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(COLOR_OPTIONS[4]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [reassignTxnId, setReassignTxnId] = useState('');
  const [reassignCatId, setReassignCatId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const breakdown = computeCategoryBreakdown(expenses, categories);
  const byId = new Map(breakdown.map((b) => [b.categoryId, b]));

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (categories.some((c) => c.id === id)) {
      setFeedback('A category with a similar name already exists.');
      return;
    }
    const next: ExpenseCategory[] = [
      ...categories,
      { id, name: trimmed, color: newColor, icon: 'Tag', isDefault: false },
    ];
    await updateCategories(next);
    setNewName('');
    setFeedback(`Created custom category "${trimmed}".`);
  };

  const handleSaveEdit = async (cat: ExpenseCategory) => {
    if (!editName.trim()) return;
    const next = categories.map((c) =>
      c.id === cat.id ? { ...c, name: editName.trim(), color: editColor || c.color } : c
    );
    await updateCategories(next);
    setEditingId(null);
    setFeedback(`Updated category "${editName.trim()}".`);
  };

  const handleReassign = async () => {
    const txn = expenses.find((e) => e.id === reassignTxnId);
    if (!txn || !reassignCatId) return;
    await editExpense({ ...txn, categoryId: reassignCatId });
    setReassignTxnId('');
    setReassignCatId('');
    setFeedback(`Reassigned "${txn.merchant}" to ${categories.find((c) => c.id === reassignCatId)?.name ?? 'category'}.`);
  };

  return (
    <div className={styles.page}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <Text size={600} weight="semibold" block>
            Categories
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            Manage default and custom expense categories and view category spending
          </Text>
        </div>
        <Button
          appearance="subtle"
          onClick={async () => {
            await updateCategories(DEFAULT_CATEGORIES);
            setFeedback('Restored default categories.');
          }}
        >
          Reset to Defaults
        </Button>
      </div>

      {feedback && (
        <MessageBar intent="success">
          <MessageBarBody>{feedback}</MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          Create Custom Category
        </Text>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Category Name">
            <Input
              placeholder="e.g. Subscriptions"
              value={newName}
              onChange={(_, d) => setNewName(d.value)}
            />
          </Field>
          <Field label="Color">
            <div style={{ display: 'flex', gap: '6px', padding: '6px 0' }}>
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Select color ${c}`}
                  onClick={() => setNewColor(c)}
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: newColor === c ? '2px solid #000' : '2px solid transparent',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </Field>
          <Button appearance="primary" icon={<Add20Regular />} onClick={handleCreate}>
            Add Category
          </Button>
        </div>
      </div>

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          All Categories ({categories.length})
        </Text>
        <Table aria-label="Categories table">
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Category</TableHeaderCell>
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell>Transactions</TableHeaderCell>
              <TableHeaderCell>Total Spent</TableHeaderCell>
              <TableHeaderCell>Action</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((cat) => {
              const stat = byId.get(cat.id);
              const isEditing = editingId === cat.id;
              return (
                <TableRow key={cat.id}>
                  <TableCell>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <Input value={editName} onChange={(_, d) => setEditName(d.value)} />
                        <input
                          type="color"
                          aria-label="Category color"
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value)}
                        />
                      </div>
                    ) : (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            width: '12px',
                            height: '12px',
                            borderRadius: '50%',
                            backgroundColor: cat.color,
                            display: 'inline-block',
                          }}
                        />
                        <Text weight="semibold">{cat.name}</Text>
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge appearance="tint" color={cat.isDefault ? 'informative' : 'brand'}>
                      {cat.isDefault ? 'Default' : 'Custom'}
                    </Badge>
                  </TableCell>
                  <TableCell>{stat?.count ?? 0}</TableCell>
                  <TableCell>{formatCurrency(stat?.amountMinor ?? 0, settings.preferredCurrency)}</TableCell>
                  <TableCell>
                    {isEditing ? (
                      <Button size="small" appearance="primary" icon={<Save20Regular />} onClick={() => handleSaveEdit(cat)}>
                        Save
                      </Button>
                    ) : (
                      <Button
                        size="small"
                        appearance="subtle"
                        icon={<Edit20Regular />}
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditName(cat.name);
                          setEditColor(cat.color);
                        }}
                      >
                        Rename / Color
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {expenses.length > 0 && (
        <div className={styles.card}>
          <Text weight="semibold" size={400}>
            Reassign Transaction Category
          </Text>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label="Transaction">
              <Dropdown
                placeholder="Select transaction"
                value={expenses.find((e) => e.id === reassignTxnId)?.merchant ?? ''}
                selectedOptions={reassignTxnId ? [reassignTxnId] : []}
                onOptionSelect={(_, d) => setReassignTxnId(d.optionValue ?? '')}
                style={{ minWidth: '220px' }}
              >
                {expenses.map((e) => (
                  <Option key={e.id} value={e.id} text={`${e.merchant} (${e.expenseDate})`}>
                    {e.merchant} ({e.expenseDate})
                  </Option>
                ))}
              </Dropdown>
            </Field>
            <Field label="Target Category">
              <Dropdown
                placeholder="Select category"
                value={categories.find((c) => c.id === reassignCatId)?.name ?? ''}
                selectedOptions={reassignCatId ? [reassignCatId] : []}
                onOptionSelect={(_, d) => setReassignCatId(d.optionValue ?? '')}
              >
                {categories.map((c) => (
                  <Option key={c.id} value={c.id}>
                    {c.name}
                  </Option>
                ))}
              </Dropdown>
            </Field>
            <Button appearance="outline" onClick={handleReassign} disabled={!reassignTxnId || !reassignCatId}>
              Reassign
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
