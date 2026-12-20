import { tokens } from '@fluentui/react-components';

export const DESIGN_TOKENS = {
  maxPageWidth: '1360px',
  sidebarExpandedWidth: '248px',
  sidebarCollapsedWidth: '68px',
  cardRadius: tokens.borderRadiusLarge,
  cardPadding: '20px',
  cardSurface: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow2,
  },
  sectionGap: '20px',
} as const;
