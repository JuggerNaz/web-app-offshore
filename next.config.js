/* eslint-disable @typescript-eslint/no-require-imports -- Next.js config stays CommonJS */
/** @type {import('next').NextConfig} */
const path = require('path');
const { execSync } = require('child_process');
const pkg = require('./package.json');

function safeGit(cmd) {
  try {
    return execSync(cmd, {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function getBuildMetadata() {
  const vercelEnv = process.env.VERCEL_ENV || '';
  const vercelBranch = process.env.VERCEL_GIT_COMMIT_REF || '';
  const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA || '';

  const currentBranch = vercelBranch || safeGit('git rev-parse --abbrev-ref HEAD') || 'unknown';
  const currentCommit = (vercelSha ? vercelSha.slice(0, 7) : '') || safeGit('git log -1 --format="%h"') || '';
  const currentDate = safeGit('git log -1 --format="%cI"') || new Date().toISOString();

  // Official production patch metadata always tracks `main` (never a feature/dev branch).
  // On Vercel production deploys, shallow clones only have HEAD (which is `main`).
  // Outside Vercel production, compare `main` vs `origin/main` and pick whichever is newer.
  let prodRef = 'HEAD';
  if (vercelEnv !== 'production') {
    const candidates = ['origin/main', 'main'].filter((ref) =>
      Boolean(safeGit(`git rev-parse --verify ${ref}`))
    );
    if (candidates.length === 1) {
      prodRef = candidates[0];
    } else if (candidates.length > 1) {
      prodRef = candidates.reduce((latest, ref) => {
        const latestTs = Number(safeGit(`git log -1 --format="%ct" ${latest}`)) || 0;
        const refTs = Number(safeGit(`git log -1 --format="%ct" ${ref}`)) || 0;
        return refTs > latestTs ? ref : latest;
      }, candidates[0]);
    }
  }

  const prodCommit =
    safeGit(`git log -1 --format="%h" ${prodRef}`) ||
    (vercelEnv === 'production' && vercelSha ? vercelSha.slice(0, 7) : '') ||
    currentCommit;
  const prodDate = safeGit(`git log -1 --format="%cI" ${prodRef}`) || currentDate;

  // Recent production (main) functional updates for the Patch History modal (skipping noisy merge commits)
  let recentPatches = [];
  const rawLog = safeGit(`git log -n 12 --no-merges --format="%h%x1f%cI%x1f%s" ${prodRef}`);
  if (rawLog) {
    recentPatches = rawLog
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [hash, date, ...rest] = line.split('\x1f');
        const message = rest.join('\x1f').trim();
        return {
          hash: (hash || '').trim(),
          date: (date || '').trim(),
          message: message.length > 1000 ? message.slice(0, 997) + '...' : message,
        };
      })
      .filter((item) => item.hash && item.message);
  }

  let appEnv = 'development';
  if (vercelEnv === 'production') {
    appEnv = 'production';
  } else if (vercelEnv === 'preview') {
    appEnv = 'preview';
  } else if (process.env.NODE_ENV === 'production' && currentBranch === 'main') {
    appEnv = 'production';
  }

  return {
    NEXT_PUBLIC_APP_VERSION: pkg.version || '2.4.0',
    NEXT_PUBLIC_APP_ENV: appEnv,
    NEXT_PUBLIC_PROD_PATCH_DATE: prodDate,
    NEXT_PUBLIC_PROD_COMMIT: prodCommit,
    NEXT_PUBLIC_DEV_BRANCH: currentBranch,
    NEXT_PUBLIC_DEV_COMMIT: currentCommit,
    NEXT_PUBLIC_DEV_DATE: currentDate,
    NEXT_PUBLIC_RECENT_PATCHES: JSON.stringify(recentPatches),
  };
}

const nextConfig = {
  env: getBuildMetadata(),
  outputFileTracingRoot: path.join(__dirname),
  productionBrowserSourceMaps: false,
  typescript: {
    // Skip slow single-threaded type checking during `next build` (use `yarn typecheck` separately)
    ignoreBuildErrors: true,
  },
  turbopack: {
    root: __dirname,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'utfs.io',
      },
      {
        protocol: 'https',
        hostname: 'api.slingacademy.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  transpilePackages: ['geist'],
  // Prevent Webpack from bundling heavy server/cloud SDKs into API route bundles
  serverExternalPackages: [
    'oracledb',
    'pg',
    'googleapis',
    'cloudinary',
    '@aws-sdk/client-s3',
    '@aws-sdk/lib-storage',
    '@aws-sdk/s3-request-presigner',
    '@azure/msal-node',
  ],
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      'recharts',
      'date-fns',
      'framer-motion',
      '@radix-ui/react-avatar',
      '@radix-ui/react-checkbox',
      '@radix-ui/react-collapsible',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-label',
      '@radix-ui/react-navigation-menu',
      '@radix-ui/react-popover',
      '@radix-ui/react-radio-group',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-select',
      '@radix-ui/react-separator',
      '@radix-ui/react-slider',
      '@radix-ui/react-switch',
      '@radix-ui/react-tabs',
      '@radix-ui/react-tooltip',
    ],
  },

  async redirects() {
    return [
      {
        source: '/platform',
        destination: '/dashboard/field/platform',
        permanent: true,
      },
      {
        source: '/platform/:path*',
        destination: '/dashboard/field/platform/:path*',
        permanent: true,
      },
      {
        source: '/platforms',
        destination: '/dashboard/field/platform',
        permanent: true,
      },
      {
        source: '/platforms/:path*',
        destination: '/dashboard/field/platform/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/platform',
        destination: '/dashboard/field/platform',
        permanent: true,
      },
      {
        source: '/dashboard/platform/:path*',
        destination: '/dashboard/field/platform/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/platforms',
        destination: '/dashboard/field/platform',
        permanent: true,
      },
      {
        source: '/dashboard/platforms/:path*',
        destination: '/dashboard/field/platform/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/field/platforms',
        destination: '/dashboard/field/platform',
        permanent: true,
      },
      {
        source: '/dashboard/field/platforms/:path*',
        destination: '/dashboard/field/platform/:path*',
        permanent: true,
      },
      {
        source: '/pipeline',
        destination: '/dashboard/field/pipeline',
        permanent: true,
      },
      {
        source: '/pipeline/:path*',
        destination: '/dashboard/field/pipeline/:path*',
        permanent: true,
      },
      {
        source: '/pipelines',
        destination: '/dashboard/field/pipeline',
        permanent: true,
      },
      {
        source: '/pipelines/:path*',
        destination: '/dashboard/field/pipeline/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/pipeline',
        destination: '/dashboard/field/pipeline',
        permanent: true,
      },
      {
        source: '/dashboard/pipeline/:path*',
        destination: '/dashboard/field/pipeline/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/pipelines',
        destination: '/dashboard/field/pipeline',
        permanent: true,
      },
      {
        source: '/dashboard/pipelines/:path*',
        destination: '/dashboard/field/pipeline/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/field/pipelines',
        destination: '/dashboard/field/pipeline',
        permanent: true,
      },
      {
        source: '/dashboard/field/pipelines/:path*',
        destination: '/dashboard/field/pipeline/:path*',
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
