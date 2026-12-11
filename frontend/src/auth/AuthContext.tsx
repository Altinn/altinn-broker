import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { apiFetch, redirectToLogin, redirectToLogout } from '../api/client'
import { AUTH_BASE_PATH } from '../api/config'
import { clearSessionItems, readSessionItem, writeSessionItem } from '../helpers/sessionStorageHelper'
import { claimValue, type AuthState, type AuthUser, type MeResponse } from './types'

const STORAGE_PREFIX = 'brokerbox.'
const USER_STORAGE_KEY = `${STORAGE_PREFIX}user`
// localStorage, unlike the session values above, is shared across tabs. The value itself is only a
// signal: another tab re-reads /me before it trusts that the user changed.
const AUTH_SESSION_KEY = `${STORAGE_PREFIX}authSession`

type AuthContextValue = {
  status: AuthState['status']
  user: AuthUser | null
  isAuthenticated: boolean
  login: (returnUrl?: string) => void
  logout: (returnUrl?: string) => void
  refresh: () => Promise<void>
  /** False when the cookie belongs to someone else and a reload is already underway. */
  confirmSession: () => Promise<boolean>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** null = confirmed unauthenticated; 'unavailable' = API/network failure (do not start login). */
async function fetchCurrentUser(): Promise<AuthUser | null | 'unavailable'> {
  try {
    const me = await apiFetch<MeResponse>(`${AUTH_BASE_PATH}/me`, {
      redirectOnUnauthorized: false,
    })
    // Front Door misroute: /broker hits static website → index.html instead of JSON.
    if (typeof me === 'string') {
      return 'unavailable'
    }
    if (!me?.authenticated) {
      return null
    }
    return {
      authenticated: true,
      claims: me.claims ?? [],
      canConfigureStaging: me.canConfigureStaging === true,
    }
  } catch {
    // Network failures and non-401 API errors — treat as unavailable, not logged-out.
    return 'unavailable'
  }
}

function sessionUserId(user: AuthUser): string {
  return claimValue(user, 'urn:altinn:userid') ?? claimValue(user, 'urn:altinn:partyid') ?? ''
}

// Drafts and interrupted uploads belong to the user who made them, and another user may log in on
// the same tab. Runs before any page has read them.
function forgetPreviousUser(user: AuthUser) {
  const userId = sessionUserId(user)
  if (readSessionItem<string>(USER_STORAGE_KEY) !== userId) {
    clearSessionItems(STORAGE_PREFIX)
    writeSessionItem(USER_STORAGE_KEY, userId)
  }
}

function publishAuthSession() {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, String(Date.now()))
  } catch {
    // The other tab hears about the change when it is shown again and re-reads /me.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const stateRef = useRef(state)
  stateRef.current = state

  const confirmInFlight = useRef<Promise<boolean> | null>(null)
  // A storage or focus signal during the request means that answer may already be stale.
  const sessionCheckStale = useRef(false)

  const confirmSession = useCallback(() => {
    if (confirmInFlight.current) {
      sessionCheckStale.current = true
      return confirmInFlight.current
    }

    const run = (async () => {
      const current = stateRef.current
      if (current.status === 'loading') {
        return true
      }

      let user = await fetchCurrentUser()
      // Keep one request in flight. If a newer signal arrived, that result is not accepted.
      while (sessionCheckStale.current) {
        sessionCheckStale.current = false
        user = await fetchCurrentUser()
      }
      if (user === 'unavailable') {
        return true
      }

      const currentId = current.status === 'authenticated' ? sessionUserId(current.user) : null
      const nextId = user ? sessionUserId(user) : null
      if (currentId !== nextId) {
        // Parties, the open file transfer, and everything else on the page belong to the user
        // this tab loaded. The cookie is already someone else's, so keep none of it.
        window.location.reload()
        return false
      }
      return true
    })()

    confirmInFlight.current = run
    void run.finally(() => {
      if (confirmInFlight.current === run) {
        confirmInFlight.current = null
      }
    })
    return run
  }, [])

  const refresh = useCallback(async () => {
    const user = await fetchCurrentUser()
    if (user === 'unavailable') {
      setState({ status: 'api_unreachable' })
      return
    }
    if (user) {
      forgetPreviousUser(user)
    }
    // A hidden tab must not reload on the logged-out moment in the middle of signing in as
    // someone else. It re-reads /me when it is shown. A tab that is already visible reloads now.
    publishAuthSession()
    setState(user ? { status: 'authenticated', user } : { status: 'unauthenticated' })
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') {
        void confirmSession()
      }
    }

    function onPageShow(event: PageTransitionEvent) {
      // Back-forward cache restores the previous user's page with the new cookie already in place.
      if (event.persisted) {
        void confirmSession()
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === AUTH_SESSION_KEY && document.visibilityState === 'visible') {
        void confirmSession()
      }
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('storage', onStorage)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('storage', onStorage)
    }
  }, [confirmSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.status === 'authenticated' ? state.user : null,
      isAuthenticated: state.status === 'authenticated',
      login: (returnUrl) => {
        if (state.status === 'api_unreachable') {
          return
        }
        redirectToLogin(returnUrl)
      },
      logout: (returnUrl) => {
        clearSessionItems(STORAGE_PREFIX)
        redirectToLogout(returnUrl)
      },
      refresh,
      confirmSession,
    }),
    [state, refresh, confirmSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
