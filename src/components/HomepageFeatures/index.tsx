import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type Entry = {title: string; to: string; description: string};

const ENTRIES: Entry[] = [
  {
    title: 'Install',
    to: '/docs/install',
    description: 'The desktop app for macOS and Linux, or the gents CLI for a server.',
  },
  {
    title: 'First run',
    to: '/docs/first-run',
    description: 'Create a node, choose what it may access, and connect a model provider.',
  },
  {
    title: 'Nodes, agents, and sessions',
    to: '/docs/nodes-and-agents',
    description: 'The terms the app uses, and how they fit together.',
  },
  {
    title: 'Reference',
    to: '/docs/reference/cli',
    description: 'Every CLI command and configuration schema, generated from the release.',
  },
];

export default function HomepageFeatures(): ReactNode {
  const mark = useBaseUrl('/img/gents-symbol-green.svg');
  return (
    <section className={styles.features}>
      <div className="container">
        <p className={styles.lede}>
          Gents is a desktop app for running your own AI agents. A node runs in the
          background on your machine and keeps its agents, configuration, sessions,
          and work as documents in a local, replicated database.
        </p>
        <div className="row">
          {ENTRIES.map((entry) => (
            <div key={entry.to} className="col col--3">
              <Link to={entry.to} className={styles.card}>
                <img src={mark} alt="" className={styles.mark} />
                <Heading as="h3">{entry.title}</Heading>
                <p>{entry.description}</p>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
