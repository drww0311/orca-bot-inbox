import { assert, test } from 'orca/testing'
import { orcaUserData, storedGroups, toStoredGroup } from './groups'

const record = (fields: Record<string, unknown>) =>
  JSON.stringify({
    id: 'g1',
    name: 'Dev Group',
    hostId: 'local',
    folderWorkspaceId: 'w1',
    members: [
      { botId: 'b1', sessionId: 's1' },
      { botId: 'b2', sessionId: 's2' }
    ],
    ...fields
  })

test("reads a group's members and every session its room and threads hold, current or former", () => {
  assert.deepEqual(
    toStoredGroup(
      record({
        formerSessionIds: ['s0'],
        threads: [{ members: [{ botId: 'b1', sessionId: 't1' }], formerSessionIds: ['t0'] }]
      })
    ),
    {
      id: 'g1',
      name: 'Dev Group',
      memberIds: ['b1', 'b2'],
      workspaceId: 'w1',
      sessionIds: ['s1', 's2', 's0', 't1', 't0']
    }
  )
})

test('leaves out a group another computer hosts, a record it cannot read, and a group read twice', async () => {
  assert.equal(toStoredGroup(record({ hostId: 'runtime:other' })), null)
  assert.equal(toStoredGroup(record({ hostId: null }))?.id, 'g1')
  assert.equal(toStoredGroup('{not json'), null)
  assert.equal(toStoredGroup(JSON.stringify({ id: 'g1' })), null)
  assert.deepEqual(
    (await storedGroups(async () => [record({}), '{not json', record({ name: 'Again' })])).map((group) => group.name),
    ['Dev Group']
  )
})

test('a read that fails is thrown, so the worker can keep the groups it had', async () => {
  await assert.rejects(
    storedGroups(async () => {
      throw new Error('database is locked')
    }),
    /locked/
  )
})

test("finds Orca's data folder on each platform, or where Orca says it is", () => {
  assert.equal(orcaUserData('darwin', {}, '/Users/me'), '/Users/me/Library/Application Support/Orca')
  assert.equal(orcaUserData('linux', {}, '/home/me'), '/home/me/.config/Orca')
  assert.equal(orcaUserData('linux', { ORCA_USER_DATA_PATH: '/data/orca' }, '/home/me'), '/data/orca')
})
