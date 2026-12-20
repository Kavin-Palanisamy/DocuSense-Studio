import React from 'react';
import { Badge, makeStyles, Text, tokens } from '@fluentui/react-components';

const useStyles = makeStyles({
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    boxShadow: tokens.shadow2,
  },
  topRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  value: {
    fontSize: '26px',
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: '1.2',
    color: tokens.colorNeutralForeground1,
    letterSpacing: '-0.02em',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    flexWrap: 'wrap',
  },
});

interface SummaryCardProps {
  title: string;
  value: string;
  subtitle: string;
  comparisonPct?: number | null;
  icon?: React.ReactNode;
}

export const SummaryCard: React.FC<SummaryCardProps> = ({
  title,
  value,
  subtitle,
  comparisonPct,
  icon,
}) => {
  const styles = useStyles();

  return (
    <div className={styles.card}>
      <div className={styles.topRow}>
        <Text size={200} weight="semibold" style={{ color: tokens.colorNeutralForeground3, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {title}
        </Text>
        {icon && <span style={{ color: tokens.colorBrandForeground1 }}>{icon}</span>}
      </div>
      <div className={`${styles.value} ds-tabular-nums`}>{value}</div>
      <div className={styles.footer}>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          {subtitle}
        </Text>
        {comparisonPct !== null && comparisonPct !== undefined && (
          <Badge appearance="tint" color={comparisonPct <= 0 ? 'success' : 'warning'} size="small">
            {comparisonPct > 0 ? `+${comparisonPct}% vs prev` : `${comparisonPct}% vs prev`}
          </Badge>
        )}
      </div>
    </div>
  );
};
