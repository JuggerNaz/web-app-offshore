import { createBrowserClient } from "@supabase/ssr";
import { autoPaginateClient } from "./auto-paginate";

let clientInstance: ReturnType<typeof createBrowserClient> | null = null;
let clientViewerMode = false;

export function setClientViewerMode(isViewer: boolean) {
  clientViewerMode = isViewer;
}

export function isClientViewerMode(): boolean {
  return clientViewerMode;
}

const VIEWER_WRITE_ERROR = {
  message: "View-only access: Viewers cannot create, edit, or delete data.",
  code: "42501",
  details: "Viewer role is read-only",
  hint: "",
};

function wrapBlockedMutationBuilder<T extends object>(builder: T): T {
  if (!builder || typeof builder !== "object") return builder;
  return new Proxy(builder, {
    get(target: any, prop, receiver) {
      if (prop === "then") {
        return (onfulfilled?: any, onrejected?: any) =>
          Promise.resolve({
            data: null,
            error: VIEWER_WRITE_ERROR,
            count: null,
            status: 403,
            statusText: "Forbidden",
          }).then(onfulfilled, onrejected);
      }
      if (prop === "catch") {
        return (onrejected?: any) => Promise.resolve({ data: null, error: VIEWER_WRITE_ERROR }).catch(onrejected);
      }
      if (prop === "finally") {
        return (onfinally?: any) => Promise.resolve({ data: null, error: VIEWER_WRITE_ERROR }).finally(onfinally);
      }
      const value = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: any[]) => {
          const res = value.apply(target, args);
          return res && typeof res === "object" ? wrapBlockedMutationBuilder(res) : res;
        };
      }
      return value;
    },
  });
}

function applyViewerWriteGuard<T extends { from: (...args: any[]) => any; storage?: any }>(client: T): T {
  if (!client || typeof client.from !== "function" || (client as any).__hasViewerGuard) {
    return client;
  }

  const origFrom = client.from.bind(client);
  client.from = function (table: string, ...fromArgs: any[]) {
    const qb = origFrom(table, ...fromArgs);
    if (!qb || typeof qb !== "object") return qb;

    for (const method of ["insert", "update", "upsert", "delete"] as const) {
      if (typeof qb[method] === "function") {
        const origMethod = qb[method].bind(qb);
        qb[method] = function (...args: any[]) {
          const res = origMethod(...args);
          if (clientViewerMode) {
            return wrapBlockedMutationBuilder(res);
          }
          return res;
        };
      }
    }
    return qb;
  };

  if (client.storage && typeof client.storage.from === "function") {
    const origStorageFrom = client.storage.from.bind(client.storage);
    client.storage.from = function (bucket: string, ...bucketArgs: any[]) {
      const sb = origStorageFrom(bucket, ...bucketArgs);
      if (!sb || typeof sb !== "object") return sb;

      for (const method of ["upload", "update", "remove", "move", "copy"] as const) {
        if (typeof sb[method] === "function") {
          const origMethod = sb[method].bind(sb);
          sb[method] = function (...args: any[]) {
            if (clientViewerMode) {
              return Promise.resolve({
                data: null,
                error: new Error(VIEWER_WRITE_ERROR.message),
              });
            }
            return origMethod(...args);
          };
        }
      }
      return sb;
    };
  }

  (client as any).__hasViewerGuard = true;
  return client;
}

export const createClient = () => {
  if (typeof window !== "undefined" && clientInstance) {
    return clientInstance;
  }

  const baseClient = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const client = applyViewerWriteGuard(autoPaginateClient(baseClient));

  // Wrap auth.getSession to prevent unhandled AuthRetryableFetchError
  const originalGetSession = client.auth.getSession.bind(client.auth);
  client.auth.getSession = async (): Promise<any> => {
    try {
      return await originalGetSession();
    } catch (e: any) {
      console.warn("Supabase auth.getSession failed (network/offline error):", e?.message || e);
      return {
        data: { session: null },
        error: e instanceof Error ? e : new Error(String(e))
      };
    }
  };

  // Wrap auth.getUser to be robust against navigator lock timeout errors and network fetch errors
  const originalGetUser = client.auth.getUser.bind(client.auth);
  client.auth.getUser = async (jwt?: string): Promise<any> => {
    try {
      // 1. Try to resolve via session first (instant local storage cache)
      const { data, error: sessionError } = await client.auth.getSession();
      if (data?.session?.user && !sessionError) {
        return { data: { user: data.session.user }, error: null };
      }
    } catch (e) {
      console.warn("Session resolution failed in custom getUser wrapper:", e);
    }

    // 2. Fallback to original getUser, wrapped in safety try/catch
    try {
      return await originalGetUser(jwt);
    } catch (e: any) {
      console.warn("Supabase auth.getUser failed (lock timeout or network error):", e?.message || e);
      // Return structured data to prevent client destructuring crashes (e.g. data: { user: null })
      return {
        data: { user: null },
        error: e instanceof Error ? e : new Error(String(e))
      };
    }
  };

  if (typeof window !== "undefined") {
    clientInstance = client;
  }

  return client;
};

