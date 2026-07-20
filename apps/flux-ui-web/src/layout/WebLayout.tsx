import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AppTopNav, configureAppUrls, productNavLinks } from '@hermes-flux/ui-prototype';
import './WebLayout.css';

configureAppUrls(
  Object.fromEntries(
    Object.entries({
      chat: import.meta.env.VITE_CHAT_URL,
      studio: import.meta.env.VITE_STUDIO_URL,
      web: import.meta.env.VITE_WEB_URL,
      admin: import.meta.env.VITE_ADMIN_URL,
    }).filter(([, v]) => typeof v === 'string' && v.length > 0),
  ) as Partial<import('@hermes-flux/ui-prototype').AppUrls>,
);

export function WebLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const links = productNavLinks('web').map((link) => ({
    ...link,
    active: link.href.startsWith('http')
      ? Boolean(link.active)
      : link.href === '/'
        ? pathname === '/'
        : pathname === link.href || pathname.startsWith(`${link.href}/`),
  }));
  const [signedIn, setSignedIn] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('flux-web-signin') === 'admin@hermes';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<string | null>(null);
  const flashToast = (message: string): void => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2400);
  };
  const handleSignIn = (): void => {
    // Local sign-in stub: persist a token in localStorage and flip the
    // header state so the button becomes a "sign out" toggle. Real
    // deployments swap this out for OIDC / SSO.
    if (signedIn) {
      try {
        window.localStorage.removeItem('flux-web-signin');
      } catch {
        /* ignore */
      }
      setSignedIn(false);
      flashToast('已退出登录（本地开发）');
      return;
    }
    try {
      window.localStorage.setItem('flux-web-signin', 'admin@hermes');
    } catch {
      /* ignore */
    }
    setSignedIn(true);
    flashToast('已登录 · admin@hermes（本地开发）');
  };
  return (
    <>
      <AppTopNav
        links={links}
        right={
          <>
            <button
              type="button"
              className="btn btn-ghost"
              data-testid="web-signin"
              onClick={handleSignIn}
            >
              {signedIn ? '退出登录' : '登录'}
            </button>
            <Link to="/marketplace" className="btn btn-primary">
              开始使用
            </Link>
          </>
        }
      />
      {children}
      {toast ? (
        <div className="web-toast" data-testid="web-toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
