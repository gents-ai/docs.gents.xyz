import type {ReactNode} from 'react';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  Svg: React.ComponentType<React.ComponentProps<'svg'>>;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Quiet',
    Svg: require('@site/static/img/gents-symbol-green.svg').default,
    description: (
      <>
        A restrained system that gets out of the way. Nothing shouts, so the
        work you&apos;re building stays the focus.
      </>
    ),
  },
  {
    title: 'Precise',
    Svg: require('@site/static/img/gents-symbol-green.svg').default,
    description: (
      <>
        Considered type, color, and spacing tokens that hold up across every
        surface of a digital product.
      </>
    ),
  },
  {
    title: 'Unhurried',
    Svg: require('@site/static/img/gents-symbol-green.svg').default,
    description: (
      <>
        A durable foundation designed to age well — built to be extended
        without being rebuilt.
      </>
    ),
  },
];

function Feature({title, Svg, description}: FeatureItem) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center">
        <Svg className={styles.featureSvg} role="img" />
      </div>
      <div className="text--center padding-horiz--md">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
