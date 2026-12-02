"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '@/shared/redux/store';
import {
  NavigationPermissions,
  CrudAction,
  mergeNavigationWithDefaults,
  getCrudAtPath,
  CATALOG_PATH_TO_MODULE,
  hasHelpSupportHubAccess,
  hasHelpSupportTabAccess,
  type HubTabSlug,
  type HelpSupportPermissions,
  HELP_SUPPORT_TABS,
  FULL_CRUD,
  FACTORY_SCREEN_KEYS,
  FACTORY_ROUTES,
  FULL_HELP_SUPPORT,
  EMPTY_HELP_SUPPORT,
} from '@/shared/types/permissions';

interface NavigationContextType {
  permissions: NavigationPermissions | null;
  hasPermission: (path: string) => boolean;
  hasSubPermission: (parent: string, child: string) => boolean;
  hasCrudPermission: (path: string, action: CrudAction) => boolean;
  isLoading: boolean;
}

const NavigationContext = createContext<NavigationContextType | undefined>(undefined);
const CACHE_VERSION = '10';

interface NavigationProviderProps {
  children: ReactNode;
}

export const NavigationProvider: React.FC<NavigationProviderProps> = ({ children }) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const authInitialized = useSelector((state: RootState) => state.auth.authInitialized);
  const [permissions, setPermissions] = useState<NavigationPermissions | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!authInitialized) return;

    if (!user?.navigation) {
      setPermissions(mergeNavigationWithDefaults(undefined));
      setIsLoading(false);
      return;
    }

    const merged = mergeNavigationWithDefaults(user.navigation);
    if (user.role === 'super_admin' && user.navigation?.['Revision review'] == null) {
      merged['Revision review'] = { ...FULL_CRUD };
    }
    if (user.role === 'super_admin') {
      for (const key of FACTORY_SCREEN_KEYS) {
        if (user.navigation?.[key] == null) merged[key] = { ...FULL_CRUD };
      }
    }

    // Re-merge when cache version changes so Help & Support flag updates apply
    if (typeof window !== 'undefined') {
      const cachedVersion = localStorage.getItem('navigationPermissionsVersion');
      if (cachedVersion !== CACHE_VERSION) {
        localStorage.removeItem('navigationPermissions');
      }
    }

    setPermissions(merged);

    if (typeof window !== 'undefined') {
      localStorage.setItem('navigationPermissions', JSON.stringify(merged));
      localStorage.setItem('navigationPermissionsVersion', CACHE_VERSION);
      localStorage.setItem('cachedUserId', user.id || user._id || '');
    }

    setIsLoading(false);
  }, [user, authInitialized]);

  const hasCrudPermission = useCallback((path: string, action: CrudAction): boolean => {
    const crud = getCrudAtPath(permissions, path);
    return Boolean(crud[action]);
  }, [permissions]);

  const hasPermission = useCallback((path: string): boolean => {
    if (!permissions) return false;

    if (path === '/dashboards/main' || path === '/dashboard') {
      return hasCrudPermission('Dashboard', 'read');
    }
    if (path === '/users') {
      return hasCrudPermission('Users', 'read');
    }
    if (path === '/versioning/review') {
      return hasCrudPermission('Revision review', 'read');
    }
    if (path === '/checkpoints') {
      return true;
    }
    if (path === '/whm' || path.startsWith('/whm/')) {
      const whmKeys = Object.entries(FACTORY_ROUTES).filter(([route]) => route.startsWith('/whm'));
      if (path === '/whm') {
        return whmKeys.some(([, key]) => hasCrudPermission(key, 'read'));
      }
      const match = whmKeys.find(([route]) => path === route || path.startsWith(`${route}/`));
      if (match) return hasCrudPermission(match[1], 'read');
      return whmKeys.some(([, key]) => hasCrudPermission(key, 'read'));
    }
    const factoryKey = Object.keys(FACTORY_ROUTES).find((route) => path === route || path.startsWith(`${route}/`));
    if (factoryKey) {
      return hasCrudPermission(FACTORY_ROUTES[factoryKey], 'read');
    }
    if (path === '/catalog') {
      return Object.values(permissions.Catalog).some((crud) => crud.read);
    }

    if (path.startsWith('/catalog/')) {
      const segment = path.replace('/catalog/', '').split('/')[0];
      const moduleKey = CATALOG_PATH_TO_MODULE[segment];
      if (moduleKey) {
        return hasCrudPermission(`Catalog.${moduleKey}`, 'read');
      }
    }

    return false;
  }, [permissions, hasCrudPermission]);

  const hasSubPermission = useCallback((parent: string, child: string): boolean => {
    if (parent === '/catalog') {
      return hasCrudPermission(`Catalog.${child}`, 'read');
    }
    return false;
  }, [hasCrudPermission]);

  const contextValue = useMemo(
    () => ({ permissions, hasPermission, hasSubPermission, hasCrudPermission, isLoading }),
    [permissions, hasPermission, hasSubPermission, hasCrudPermission, isLoading]
  );

  return (
    <NavigationContext.Provider value={contextValue}>
      {children}
    </NavigationContext.Provider>
  );
};

export const useNavigation = (): NavigationContextType => {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation must be used within NavigationProvider');
  }
  return context;
};

export { mergeNavigationWithDefaults };

/**
 * Whether Help & Support hub is enabled for this user (any tab allowed).
 */
export function canAccessHelpSupport(
  permissions: { 'Help & Support'?: HelpSupportPermissions | boolean } | null | undefined,
  role?: string
): boolean {
  if (permissions?.['Help & Support'] !== undefined) {
    return hasHelpSupportHubAccess(permissions['Help & Support']);
  }
  const normalized = role?.trim().toLowerCase().replace(/\s+/g, '_');
  if (normalized === 'superadmin') return true;
  return ['user', 'accounts', 'admin', 'super_admin'].includes(normalized || '');
}

/** Whether a specific Help & Support tab is allowed. */
export function canAccessHelpSupportTab(
  permissions: { 'Help & Support'?: HelpSupportPermissions | boolean } | null | undefined,
  tab: HubTabSlug,
  role?: string
): boolean {
  if (permissions?.['Help & Support'] !== undefined) {
    return hasHelpSupportTabAccess(permissions['Help & Support'], tab);
  }
  return canAccessHelpSupport(permissions, role);
}
