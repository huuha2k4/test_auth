import { useState } from 'react';
import type { User } from '../api';
import { accountInitials } from '../components';

export function AccountAvatar({ user, className = '' }: { user: User; className?: string }) {
  const [failed, setFailed] = useState<string>();
  const source = user.avatarUrl;
  return <span className={`account-avatar ${className}`} aria-hidden="true">
    {source && failed !== source
      ? <img key={source} src={source} alt="" referrerPolicy="no-referrer" onError={() => setFailed(source)} />
      : accountInitials(user.fullName)}
  </span>;
}
