import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface PageTitle {
  title: string;
  back?: { to: string; label: string };
}

const Ctx = createContext<{ value: PageTitle; set: (v: PageTitle) => void }>({ value: { title: '' }, set: () => {} });

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [value, set] = useState<PageTitle>({ title: '' });
  return <Ctx.Provider value={{ value, set }}>{children}</Ctx.Provider>;
}

export function usePageTitle() {
  return useContext(Ctx).value;
}

/** Sets the header title (and browser tab title) for the current page. */
export function useSetPageTitle(title: string, back?: PageTitle['back']) {
  const { set } = useContext(Ctx);
  const backTo = back?.to;
  const backLabel = back?.label;
  useEffect(() => {
    set({ title, back: backTo ? { to: backTo, label: backLabel ?? 'Back' } : undefined });
    document.title = title ? `${title} · Campaign Activation` : 'Campaign Activation';
  }, [set, title, backTo, backLabel]);
}
