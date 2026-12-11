import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  makeStyles,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Search24Regular } from '@fluentui/react-icons';
import { ANALYZERS } from '../data/analyzers';

const useStyles = makeStyles({
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '28px 24px 48px',
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
  },
  toolbar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '16px',
  },
});

export const DiscoverPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const filtered = ANALYZERS.filter(
    (a) =>
      a.name.toLowerCase().includes(query.toLowerCase()) ||
      a.description.toLowerCase().includes(query.toLowerCase()) ||
      a.category.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div>
          <Text as="h1" size={700} weight="semibold" block>
            Discover Analyzers
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
            Browse all prebuilt and custom document intelligence models.
          </Text>
        </div>
        <Input
          contentBefore={<Search24Regular />}
          placeholder="Search analyzers..."
          value={query}
          onChange={(_, data) => setQuery(data.value)}
          style={{ minWidth: '260px' }}
        />
      </div>

      <div className={styles.grid}>
        {filtered.map((analyzer) => (
          <Card key={analyzer.id}>
            <CardHeader
              header={
                <Text weight="semibold" size={400}>
                  {analyzer.name}
                </Text>
              }
              description={
                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                  <Badge appearance="tint" color="informative" size="small">
                    {analyzer.category}
                  </Badge>
                  {analyzer.requiresVerification && (
                    <Badge appearance="outline" color="warning" size="small">
                      Requires Verification
                    </Badge>
                  )}
                </div>
              }
            />
            <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
              {analyzer.description}
            </Text>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3, marginTop: '8px' }}>
              Formats: {analyzer.supportedFormats.join(', ')}
            </Text>
            <Button
              appearance="primary"
              size="small"
              style={{ marginTop: '12px', alignSelf: 'flex-start' }}
              onClick={() => navigate(`/analyze/${analyzer.id}`)}
            >
              Open in Workspace
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
};
