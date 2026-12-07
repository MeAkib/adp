const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

/**
 * Keep package imports as runtime `require`s; bundle only our workspace libraries (@adp/*, TypeScript source).
 * Nx's default only checks the root node_modules: npm hoisted everything there, pnpm keeps the API's
 * dependencies in apps/api/node_modules, so without this webpack tries to bundle pg, Fastify, Nest ….
 */
const PACKAGE = /^(@[^/]+\/)?[^./:][^:]*$/;
function externals({ request }, callback) {
  if (request && PACKAGE.test(request) && !request.startsWith('@adp/')) {
    return callback(null, `commonjs ${request}`);
  }
  callback();
}

module.exports = {
  externals: [externals],
  output: {
    path: join(__dirname, 'dist'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: ['./src/assets'],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: false,
      sourceMap: true,
      mergeExternals: true,
    }),
  ],
};
