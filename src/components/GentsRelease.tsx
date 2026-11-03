import type {ReactNode} from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import CodeBlock from '@theme/CodeBlock';

type GentsRelease = {tag: string; version: string; url: string};

/** The gents release this site documents (gents-release.json). */
export function useGentsRelease(): GentsRelease {
  const {siteConfig} = useDocusaurusContext();
  return siteConfig.customFields!.gentsRelease as GentsRelease;
}

/** Replace {version} and {tag} with the pinned release's values. */
function useFill() {
  const {tag, version} = useGentsRelease();
  return (text: string) => text.replaceAll('{version}', version).replaceAll('{tag}', tag);
}

/** Link to the pinned release's page on GitHub. */
export function ReleaseLink(): ReactNode {
  const {tag, url} = useGentsRelease();
  return <a href={url}>{tag}</a>;
}

/** A release asset name, linked to its download. */
export function Asset({name}: {name: string}): ReactNode {
  const {tag} = useGentsRelease();
  const file = useFill()(name);
  return (
    <a href={`https://github.com/gents-ai/gents/releases/download/${tag}/${file}`}>
      <code>{file}</code>
    </a>
  );
}

/** A shell code block with the pinned release's file names filled in. */
export function ReleaseCommand({command, language = 'sh'}: {command: string; language?: string}): ReactNode {
  return <CodeBlock language={language}>{useFill()(command)}</CodeBlock>;
}
