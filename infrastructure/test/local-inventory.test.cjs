const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const inventory = readFileSync(join(__dirname, '../postgres/local-inventory.sql'), 'utf8');
const owner = 'fixture_admin=CTc/fixture_admin';
const publicConnect = '=c/fixture_admin';
const acl = (...items) => `ARRAY[${items.map(item => `'${item}'`).join(', ')}]::aclitem[]`;

// Shadow only the catalog input. The production classification query runs unchanged.
function catalog(database, replacement, column = 'datacl') {
    const fields = ['datname', 'datdba', 'datistemplate', 'datacl'].map(name =>
        name === column ? `CASE WHEN datname = '${database}' THEN ${replacement} ELSE ${name} END AS ${name}` : name);
    return `pg_database AS (SELECT ${fields.join(', ')} FROM pg_catalog.pg_database),`;
}

const cases = [
    ['unmodified PostgreSQL 16 catalog', '', 'fresh'],
    ['reordered entries', catalog('template0', acl(owner, publicConnect)), 'fresh'],
    ['explicit Local ACL', catalog('doshka_local', acl(owner))],
    ['explicit postgres ACL', catalog('postgres', acl(owner))],
    ['missing template ACL', catalog('template1', 'NULL')],
    ['missing owner privilege', catalog('template0', acl('fixture_admin=Cc/fixture_admin', publicConnect))],
    ['missing PUBLIC CONNECT', catalog('template1', acl(owner))],
    ['additional grantee', catalog('template0', acl(owner, publicConnect, 'pg_monitor=c/fixture_admin'))],
    ['unexpected grantor', catalog('template1', acl(owner, '=c/pg_monitor'))],
    ['PUBLIC CREATE', catalog('template0', acl(owner, '=Cc/fixture_admin'))],
    ['PUBLIC TEMPORARY', catalog('template1', acl(owner, '=Tc/fixture_admin'))],
    ['grant option', catalog('template0', acl('fixture_admin=C*Tc/fixture_admin', publicConnect))],
    ['unexpected owner', catalog('template1', "'pg_monitor'::regrole::oid", 'datdba')],
];

test('PostgreSQL 16 classifies fresh and altered database ACLs', {
    skip: process.env.DOSHKA_ACL_FIXTURE !== '1' && 'requires the isolated doshka-acl-test PostgreSQL 16 fixture',
}, () => {
    const script = cases.map(([, input]) => [
        input ? inventory.replace(/^WITH /, `WITH ${input} `) : inventory,
        '\\echo :catalog_state',
    ].join('\n')).join('\n');
    const result = execFileSync('docker', [
        '--context', 'desktop-linux', 'exec', '-i', 'doshka-acl-test',
        'psql', '-X', '-w', '-qAt', '-h', '127.0.0.1', '-U', 'fixture_admin', '-d', 'doshka_local',
        '-v', 'ON_ERROR_STOP=1', '-v', 'local_admin=fixture_admin', '-v', 'local_address=127.0.0.1',
    ], { input: `BEGIN READ ONLY;\n${script}\nROLLBACK;\n`, encoding: 'utf8', timeout: 30000 });
    const states = result.trim().split('\n');
    assert.equal(states.length, cases.length);
    cases.forEach(([description, , expected = 'unknown'], index) => {
        assert.equal(states[index], expected, description);
    });
});
