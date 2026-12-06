const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')
const fs = require('fs')

const projectRoot = __dirname
const workspaceRoot = path.resolve(projectRoot, '..')

function readPkgVersion(dir) {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
    ).version
  } catch {
    return null
  }
}

/** Prefer mobile-local React 19 — never hoist frontend React 18 into RN. */
function resolveDep(name) {
  const candidates = [
    path.join(projectRoot, 'node_modules', name),
    path.join(workspaceRoot, 'node_modules', name),
    path.join(workspaceRoot, 'node_modules', 'expo', 'node_modules', name),
    path.join(projectRoot, 'node_modules', 'expo', 'node_modules', name),
  ]
  const preferMajor19 = name === 'react' || name === 'react-dom'
  if (preferMajor19) {
    const v19 = candidates.find((candidate) => {
      const v = readPkgVersion(candidate)
      return v && v.startsWith('19.')
    })
    if (v19) return v19
  }
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return candidate
    }
  }
  return path.dirname(
    require.resolve(`${name}/package.json`, {
      paths: [projectRoot, workspaceRoot, path.join(workspaceRoot, 'node_modules', 'expo')],
    })
  )
}

const config = getDefaultConfig(projectRoot)

// The mobile app only imports source outside its root from the shared package.
// Watching the whole monorepo makes Metro traverse unrelated frontend/backend
// trees and can exhaust Windows file handles (EMFILE) during HMR.
config.watchFolders = [path.resolve(workspaceRoot, 'packages/shared')]
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules', 'expo', 'node_modules'),
]

// Do NOT set disableHierarchicalLookup — nested deps (is-arrayish, etc.) break.
// Force React 19 (mobile) over React 18 (frontend) via resolveRequest instead.
const defaultResolveRequest = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === 'react' ||
    moduleName === 'react/jsx-runtime' ||
    moduleName === 'react/jsx-dev-runtime' ||
    moduleName === 'react-dom' ||
    moduleName.startsWith('react-dom/')
  ) {
    const pkg = moduleName === 'react-dom' || moduleName.startsWith('react-dom/')
      ? 'react-dom'
      : 'react'
    const base = resolveDep(pkg)
    try {
      return {
        filePath: require.resolve(moduleName, { paths: [base] }),
        type: 'sourceFile',
      }
    } catch {
      const subpath =
        moduleName === pkg
          ? path.join(base, 'index.js')
          : path.join(base, moduleName.slice(pkg.length + 1) + '.js')
      if (fs.existsSync(subpath)) {
        return { filePath: subpath, type: 'sourceFile' }
      }
    }
  }
  if (moduleName === 'react-native' || moduleName.startsWith('react-native/')) {
    try {
      return {
        filePath: require.resolve(moduleName, { paths: [resolveDep('react-native'), projectRoot] }),
        type: 'sourceFile',
      }
    } catch {
      // fall through
    }
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

const reactPath = resolveDep('react')
const reactMajor = (readPkgVersion(reactPath) || '').split('.')[0]
if (reactMajor !== '19') {
  throw new Error(
    `[metro] Expected React 19 for mobile, got ${readPkgVersion(reactPath)} at ${reactPath}. ` +
      'Install with: npm install react@19.3.0 -w waypop-mobile --install-strategy=nested',
  )
}

config.resolver.extraNodeModules = {
  '@waypop/shared': path.resolve(workspaceRoot, 'packages/shared/src'),
  react: reactPath,
  'react-dom': resolveDep('react-dom'),
  'react-native': resolveDep('react-native'),
  'expo-modules-core': resolveDep('expo-modules-core'),
}

module.exports = config
