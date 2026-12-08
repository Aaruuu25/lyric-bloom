import { ClerkProvider, useAuth } from '@clerk/clerk-react';
import { createContext, type ReactNode, useContext } from 'react';

interface AuthBridgeValue {
  clerkEnabled: boolean;
  isSignedIn: boolean;
  userId: string | null;
  getToken: () => Promise<string | null>;
}

const AuthBridgeContext = createContext<AuthBridgeValue>({
  clerkEnabled: false,
  isSignedIn: false,
  userId: null,
  getToken: async () => null,
});

export function useAuthBridge(): AuthBridgeValue {
  return useContext(AuthBridgeContext);
}

function ClerkAuthSync({ children }: { children: ReactNode }) {
  const { isSignedIn, userId, getToken } = useAuth();
  return (
    <AuthBridgeContext.Provider
      value={{
        clerkEnabled: true,
        isSignedIn: Boolean(isSignedIn),
        userId: userId ?? null,
        getToken: () => getToken(),
      }}
    >
      {children}
    </AuthBridgeContext.Provider>
  );
}

export function AppAuthProvider({ children }: { children: ReactNode }) {
  const publishableKey = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim();

  if (!publishableKey) {
    return (
      <AuthBridgeContext.Provider
        value={{
          clerkEnabled: false,
          isSignedIn: false,
          userId: null,
          getToken: async () => null,
        }}
      >
        {children}
      </AuthBridgeContext.Provider>
    );
  }

  return (
    <ClerkProvider publishableKey={publishableKey}>
      <ClerkAuthSync>{children}</ClerkAuthSync>
    </ClerkProvider>
  );
}
