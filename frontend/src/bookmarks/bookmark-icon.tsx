import { Globe } from 'lucide-react';
import { useState } from 'react';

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

export function BookmarkIcon({ hostname, iconUrl }: { hostname?: string; iconUrl?: string | null }) {
  const [failed, setFailed] = useState<string[]>([]);
  const custom = iconUrl && websiteUrl(iconUrl)?.href;
  const favicon = hostname && `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
  const source = [custom, favicon].find((url): url is string => !!url && !failed.includes(url));

  return <span className="bookmark-icon" aria-hidden="true">
    {source ? <img key={source} src={source} alt="" loading="lazy" referrerPolicy="no-referrer"
      onError={() => setFailed((previous) => [...previous, source])} /> : <Globe size={20} />}
  </span>;
}
