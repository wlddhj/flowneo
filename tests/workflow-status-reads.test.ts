import { it, expect } from 'vitest'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fixture } from './flow-fixture.ts'
import { put, read } from '../src/lib/workflow-store.ts'

// 在独立 CLI 进程内只计设计范围下的读取，允许在两轮观察之间改变文件。
it('一轮只读取一次相同范围，第二轮仍独立检测外部变化', () => {
  const f = fixture()
  for (let i = 0; i < 100; i++) put(f.cwd, 'src/' + i + '.ts', 'x')
  f.run()
  f.step('pause')
  const before = f.current()
  put(
    f.cwd,
    'meter.cjs',
    `
 const fs=require('node:fs'),path=require('node:path')
 const original=fs.readFileSync
 let count=0
 fs.readFileSync=function(file,...args){
  const data=original.call(this,file,...args)
  if(typeof file==='string'&&file.startsWith(path.join(process.cwd(),'src')+path.sep)){
   count++
   if(count===100&&process.env.FLOWNEO_TEST_DRIFT==='yes')fs.writeFileSync(file,'new')
  }
  return data
 }
 require('node:module').syncBuiltinESMExports()
 process.on('exit',()=>fs.writeFileSync('reads',String(count)))
 `,
  )
  const run = (drift: string) =>
    spawnSync(
      process.execPath,
      ['-r', './meter.cjs', resolve('dist/cli.js'), 'task', 'status', 'demo', '--session', 's1', '--read-only'],
      { cwd: f.cwd, encoding: 'utf8', env: { ...process.env, FLOWNEO_TEST_DRIFT: drift } },
    )
  const startup = spawnSync(process.execPath, ['-r', './meter.cjs', resolve('dist/hooks/session-start.js')], {
    cwd: f.cwd,
    input: JSON.stringify({ session_id: 's1' }),
    encoding: 'utf8',
  })
  expect(startup.stdout).toContain('--read-only')
  expect(read(f.cwd, 'reads')).toBe('0')
  const plain = run('no')
  expect(plain.status).toBe(0)
  expect(read(f.cwd, 'reads')).toBe('200')
  expect(JSON.parse(plain.stdout)).toMatchObject({ readOnly: true, refreshRequired: false })
  const altered = run('yes')
  expect(altered.status).not.toBe(0)
  expect(altered.stdout + altered.stderr).toContain('STALE_REQUEST')
  expect(f.current()).toEqual(before)
})
