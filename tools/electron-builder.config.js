// This will be replaced by CI/CD pipeline
const CI = process.env.CI === 'true';
const GITHUB_TOKEN = process.env.GH_TOKEN || '';
const isPublishEnabled = CI && GITHUB_TOKEN;

module.exports = {
  appId: 'com.lyricast.app',
  productName: 'LyriCast', // Человекочитаемое имя
  executableName: 'lyricast', // Имя бинарника без спецсимволов
  npmRebuild: true,
  files: [
    'dist/apps/browser/**/*',
    'dist/apps/workers/**/*',
    'dist/apps/electron/**',
    'package.json',
    "!**/*.md",
    "!**/LICENSE",
    "!**/CHANGELOG*",
    "!**/test/**",
    "!**/tests/**",
    "!**/*.map"
  ],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'assets/build/icons/lyriicon.ico',
  },
  linux: {
    target: ['AppImage', 'deb', 'rpm'],
    category: 'AudioVideo',
    icon: 'assets/build/icons/lyriicon.ico',
    // packageName: 'lyricast',       // под виндой не собирается если раскомментировать.  имя DEB/RPM пакета (без @ и /)
    artifactName: 'lyricast_${version}_${arch}.${ext}', // куда писать файлы
  },
  asar: true,
  asarUnpack: [
    '**/*.node',
    '**/node_modules/@grandi/win32-x64/**',
    '**/better-sqlite3/**',
    '**/chokidar/**',
    '**/@nestjs/axios/**',
    '**/axios/**',
  ],
  directories: {
    output: 'dist',
  },
  compression: 'maximum',
  extraResources: [
    {
      from: 'assets/complete-jsons',
      to: 'assets/complete-jsons',
    },
    {
      from: 'assets/build/icons',
      to: 'assets/icons',
    },
    {
      from: 'drizzle',
      to: 'drizzle',
    },
    // todo в проекте используется pnpm для оптимизации работы с пакетами,
    //  и с ним проект в собранном состоянии весит на 150Мб меньше,
    //  но приходится извлекать зависимости таким способом, т.к. electron без них не запускает проект
    {
      from: 'node_modules/call-bind-apply-helpers',
      to: 'node_modules/call-bind-apply-helpers',
    },
    {
      from: 'node_modules/function-bind',
      to: 'node_modules/function-bind',
    },
    {
      from: 'node_modules/es-errors',
      to: 'node_modules/es-errors',
    },
  ],
  publish: isPublishEnabled
    ? [
        {
          provider: 'github',
          owner: 'goodluck496', // Замените на ваш GitHub username или организацию
          repo: 'lyricast',
          private: true,
          releaseType: 'draft',
          publishAutoUpdate: true,
        },
      ]
    : null,

  // Настройки для генерации обновлений
  generateUpdatesFilesForAllChannels: true,
  // Указываем, что нужно генерировать файлы обновлений для Windows
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Lyricast',
    // include: 'installer.nsh',
    artifactName: '${productName}-Setup-${version}.${ext}',
  },
  // Настройки для автоматической загрузки релизов на GitHub
  releaseInfo: {
    releaseName: 'v${version}',
    releaseNotes: 'New version ${version}',
  },

  // todo при package electron вырезает зависимости из package.json который копирует в backend,
  //  GPT говорит что чинится так, но не работает
  // extraMetadata: {
  //   dependencies: {
  //     ...require('./package.json').dependencies
  //   },
  // },
};
