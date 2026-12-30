import { useMemo, useState } from 'react';

export interface Notice {
  success: string;
  error: string;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
}

export function useNotice(): Notice {
  const [state, setState] = useState({ success: '', error: '' });
  const actions = useMemo(
    () => ({
      showSuccess: (success: string) => setState({ success, error: '' }),
      showError: (error: string) => setState({ success: '', error }),
    }),
    [],
  );
  return { ...state, ...actions };
}
