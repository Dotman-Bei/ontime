import { useEffect } from 'react';
import { NAME } from '../client/notices.ts';

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} | ${NAME}`;
  }, [title]);
}
