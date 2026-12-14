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
    description: 'Desktop app for macOS and Linux, headless CLI archive, or container image.',
  },
  {
    title: 'First run',
    to: '/docs/first-run',
    description: 'Initialize a Node, set host tool ceilings, and connect a model provider.',
  },
  {
    title: 'Architecture & Components',
    to: '/docs/components/architecture',
    description: 'Layered Rust core, DefraDB ACP, Inference, WASM Packs, Automation, and Clients.',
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
          Gents is a local-first runtime and desktop app for AI Agents. A Node runs on
          your host and stores all Agents, configuration, Sessions, and Requests as
          Documents in an embedded DefraDB database.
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
