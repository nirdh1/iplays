// Same rule as vite.config.ts bundleVersion(): live-<first 7 of the commit>.
import { execSync } from 'node:child_process';
export default function bundleVersion() {
  if (process.env.VITE_BUNDLE_VERSION) return process.env.VITE_BUNDLE_VERSION;
  let sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '';
  if (!sha) { try { sha = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* none */ } }
  return sha ? `live-${sha.slice(0, 7)}` : 'dev';
}
