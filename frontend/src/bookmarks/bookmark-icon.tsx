import { Globe } from 'lucide-react';
import { useState } from 'react';

// These pages declare their tab icons outside the default /favicon.ico path.
const nodarooIcon = '/nodaroo-free-favicon.webp';
const tabIcons = new Map([
  ['console.neon.tech', '/neon-console-favicon.ico'],
  ['free.nodaroo.com', nodarooIcon],
]);

export function websiteUrl(input: string, allowMissingScheme = false): URL | null {
  const value = input.trim();
  const hostPort = /^(?:localhost|[^/:?#]+\.[^/:?#]+|\[[\da-f:]+\]):\d+(?:[/?#]|$)/i.test(value);
  const knownScheme = /^[a-z][\w+.-]*:/i.test(value) && !hostPort;
  if (!value || /^[/?#]|[\u0000-\u0020\u007f\\]/.test(value) ||
      (knownScheme && !/^https?:\/\/[^/]/i.test(value))) return null;

  try {
    const url = new URL(allowMissingScheme && !knownScheme ? `https://${value}` : value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

const failedSources = new Set<string>();

export function BookmarkIcon({ url, iconUrl }: { url?: URL | null; iconUrl?: string | null }) {
  const custom = iconUrl && websiteUrl(iconUrl)?.href;
  const tabIcon = url && tabIcons.get(url.hostname);
  const siteIcon = url && `${url.origin}/favicon.ico`;
  const googleIcon = url && `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=64`;
  const sources = [...new Set([custom, tabIcon, siteIcon, googleIcon].filter((source): source is string => !!source))];

  return <BookmarkIconImage key={JSON.stringify(sources)} sources={sources} />;
}

function BookmarkIconImage({ sources }: { sources: string[] }) {
  const [, setVersion] = useState(0);
  const source = sources.find((s) => !failedSources.has(s));

  return <span className={source === nodarooIcon ? 'bookmark-icon bookmark-icon-on-dark' : 'bookmark-icon'} aria-hidden="true">
    {source ? <img key={source} src={source} alt="" loading="lazy" referrerPolicy="no-referrer"
      onError={() => {
        failedSources.add(source);
        setVersion((v) => v + 1);
      }} /> : <Globe size={20} />}
  </span>;
}
