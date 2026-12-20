import React from 'react';
import { Badge, makeStyles, Text, tokens } from '@fluentui/react-components';
import type { DynamicInsight } from '../../services/spendingAnalytics';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
});

export const InsightCard: React.FC<{ insight: DynamicInsight }> = ({ insight }) => {
  const styles = useStyles();
  return (
    <div className={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text weight="semibold" size={300}>
          {insight.title}
        </Text>
        <Badge
          appearance="tint"
          color={insight.tone === 'warning' ? 'warning' : insight.tone === 'positive' ? 'success' : 'informative'}
        >
          Insight
        </Badge>
      </div>
      <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
        {insight.description}
      </Text>
    </div>
  );
};
