const { jest } = require('../../package.json');

module.exports = {
    ...jest,
    rootDir: '../..',
    testRegex: '/test/database/.*\\.(live-spec|spec)\\.ts$',
    testTimeout: 30000,
    moduleNameMapper: {
        '^src/(.*)$': '<rootDir>/src/$1',
    },
};
