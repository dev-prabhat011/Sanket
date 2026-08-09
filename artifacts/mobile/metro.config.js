const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
// Two levels up: artifacts/mobile -> artifacts -> workspace root
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the entire monorepo so Metro can see packages installed
// in the workspace-root pnpm store (node_modules/.pnpm/...).
config.watchFolders = [workspaceRoot];

// Tell the resolver where to look for node_modules, including
// the workspace root where pnpm hoists shared packages.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Follow pnpm symlinks so Metro can traverse into the pnpm store.
config.resolver.unstable_enableSymlinks = true;

module.exports = config;
