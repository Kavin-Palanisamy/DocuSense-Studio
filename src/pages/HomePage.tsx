import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  makeStyles,
  Tab,
  TabList,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowRight16Regular,
  BookOpen24Regular,
  DocumentSearch24Regular,
  Layer24Regular,
  QuestionCircle24Regular,
  TagMultiple24Regular,
  Video24Regular,
} from '@fluentui/react-icons';
import { ANALYZERS, PREBUILT_CATEGORY_TABS } from '../data/analyzers';
import type { AnalyzerCategory } from '../types/document';

const useStyles = makeStyles({
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '32px 24px 48px',
    display: 'flex',
    flexDirection: 'column',
    gap: '40px',
  },
  hero: {
    display: 'grid',
    gridTemplateColumns: '1.2fr 0.8fr',
    gap: '32px',
    alignItems: 'center',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    padding: '40px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    '@media (max-width: 900px)': {
      gridTemplateColumns: '1fr',
      padding: '28px 20px',
    },
  },
  heroContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  eyebrow: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase300,
  },
  heroTitle: {
    fontSize: '32px',
    lineHeight: '40px',
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    margin: 0,
  },
  heroSubtitle: {
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '24px',
  },
  heroActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '12px',
    marginTop: '8px',
  },
  heroVisual: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    padding: '24px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: '#F3F8FE',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: '16px',
  },
  customGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '20px',
    '@media (max-width: 768px)': {
      gridTemplateColumns: '1fr',
    },
  },
  resourceGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '16px',
    '@media (max-width: 768px)': {
      gridTemplateColumns: '1fr',
    },
  },
  footer: {
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingTop: '20px',
    display: 'flex',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '12px',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
});

export const HomePage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const [selectedTab, setSelectedTab] = useState<AnalyzerCategory>('Content extraction');

  const tabAnalyzers = ANALYZERS.filter((a) => a.category === selectedTab);

  return (
    <div className={styles.container}>
      {/* Hero Section */}
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <span className={styles.eyebrow}>One platform for understanding your content</span>
          <h1 className={styles.heroTitle}>
            DocuSense Document Intelligence &amp; Content Studio
          </h1>
          <Text className={styles.heroSubtitle}>
            Analyze and extract insights from documents, images, and structured forms in one place.
            Use prebuilt capabilities or create custom solutions tailored to your business workflows.
          </Text>
          <div className={styles.heroActions}>
            <Button
              appearance="primary"
              size="large"
              onClick={() => navigate('/analyze/prebuilt-layout')}
            >
              Launch Document Analysis
            </Button>
            <Button
              appearance="outline"
              size="large"
              onClick={() => navigate('/discover')}
            >
              Explore All Analyzers
            </Button>
          </div>
        </div>

        <div className={styles.heroVisual}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <DocumentSearch24Regular primaryFill={tokens.colorBrandForeground1} />
            <Text weight="semibold" size={400}>
              Studio Capabilities
            </Text>
          </div>
          <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
            • Read (OCR) &amp; Layout extraction
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
            • Prebuilt Invoice, Receipt, ID &amp; Tax models
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
            • Interactive document preview &amp; JSON inspection
          </Text>
          <Badge appearance="tint" color="warning" style={{ alignSelf: 'flex-start', marginTop: '4px' }}>
            Azure API connection pending (Phase 3)
          </Badge>
        </div>
      </section>

      {/* Explore Prebuilt Analyzers */}
      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <Text as="h2" size={600} weight="semibold" block>
              Explore prebuilt analyzers
            </Text>
            <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
              Select a category to preview available document intelligence models.
            </Text>
          </div>
          <Button
            appearance="subtle"
            icon={<ArrowRight16Regular />}
            iconPosition="after"
            onClick={() => navigate('/discover')}
          >
            Explore all prebuilt analyzers
          </Button>
        </div>

        <TabList
          selectedValue={selectedTab}
          onTabSelect={(_, data) => setSelectedTab(data.value as AnalyzerCategory)}
          style={{ overflowX: 'auto' }}
        >
          {PREBUILT_CATEGORY_TABS.map((cat) => (
            <Tab key={cat} value={cat}>
              {cat}
            </Tab>
          ))}
        </TabList>

        <div className={styles.cardGrid}>
          {tabAnalyzers.length > 0 ? (
            tabAnalyzers.map((analyzer) => (
              <Card key={analyzer.id}>
                <CardHeader
                  header={
                    <Text weight="semibold" size={400}>
                      {analyzer.name}
                    </Text>
                  }
                  description={
                    <Badge appearance="tint" color="informative" size="small">
                      {analyzer.category}
                    </Badge>
                  }
                />
                <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
                  {analyzer.description}
                </Text>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                  {analyzer.capabilities.map((cap) => (
                    <Badge key={cap} appearance="outline" size="small">
                      {cap}
                    </Badge>
                  ))}
                </div>
                <Button
                  appearance="primary"
                  size="small"
                  style={{ marginTop: '12px', alignSelf: 'flex-start' }}
                  onClick={() => navigate(`/analyze/${analyzer.id}`)}
                >
                  Try analyzer
                </Button>
              </Card>
            ))
          ) : (
            <Card>
              <CardHeader
                header={<Text weight="semibold">{selectedTab}</Text>}
                description={<Badge appearance="tint">Requires Verification</Badge>}
              />
              <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
                This analyzer category requires an active Azure Content Understanding resource to inspect and run.
              </Text>
            </Card>
          )}
        </div>
      </section>

      {/* Explore Custom Analyzers */}
      <section className={styles.section}>
        <Text as="h2" size={600} weight="semibold">
          Explore custom analyzers
        </Text>
        <div className={styles.customGrid}>
          <Card>
            <CardHeader
              image={<Layer24Regular primaryFill={tokens.colorBrandForeground1} />}
              header={<Text weight="semibold" size={400}>Custom schema</Text>}
            />
            <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
              Define your own extraction schema for domain-specific forms, contracts, and tables.
            </Text>
            <Button
              appearance="outline"
              style={{ marginTop: '12px', alignSelf: 'flex-start' }}
              onClick={() => navigate('/analyze/custom-extraction')}
            >
              Create custom analyzer
            </Button>
          </Card>

          <Card>
            <CardHeader
              image={<TagMultiple24Regular primaryFill={tokens.colorBrandForeground1} />}
              header={<Text weight="semibold" size={400}>Classification</Text>}
            />
            <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
              Automatically classify incoming documents and split multi-document PDFs by type.
            </Text>
            <Button
              appearance="outline"
              style={{ marginTop: '12px', alignSelf: 'flex-start' }}
              onClick={() => navigate('/analyze/custom-classification')}
            >
              Create classification analyzer
            </Button>
          </Card>
        </div>
      </section>

      {/* Learning Resources */}
      <section className={styles.section}>
        <Text as="h2" size={600} weight="semibold">
          Learning resources
        </Text>
        <div className={styles.resourceGrid}>
          <Card>
            <CardHeader
              image={<BookOpen24Regular />}
              header={<Text weight="semibold">Documentation</Text>}
            />
            <Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>
              Review Azure Document Intelligence v4.0 REST APIs and SDK guides.
            </Text>
          </Card>
          <Card>
            <CardHeader
              image={<QuestionCircle24Regular />}
              header={<Text weight="semibold">Integration Plan</Text>}
            />
            <Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>
              See AZURE_INTEGRATION_PLAN.md for Phase 3 backend proxy setup.
            </Text>
          </Card>
          <Card>
            <CardHeader
              image={<Video24Regular />}
              header={<Text weight="semibold">Overview</Text>}
            />
            <Text size={200} style={{ color: tokens.colorNeutralForeground2 }}>
              Explore prebuilt vs. custom extraction workflows in the studio.
            </Text>
          </Card>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>DocuSense Studio — Independent UI Recreation</span>
        <span>Not an official Microsoft product</span>
      </footer>
    </div>
  );
};
